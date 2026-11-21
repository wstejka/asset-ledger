import { z } from "zod";
import { isCalendarDate, shiftCalendarMonth } from "./calendar.ts";

const month = z.string().refine((value) => isCalendarDate(`${value}-01`));
const date = z.string().refine(isCalendarDate);
const instant = z.iso.datetime({ offset: true });
export const cpiVersionSchema = z.string().regex(/^inflation-sha256-[a-f0-9]{64}$/);

const observation = z.looseObject({
  id: z.string(),
  dataMonth: month,
  publicationDate: date,
  index: z.string().regex(/^(?:0|[1-9]\d*)\.\d{1,6}$/),
  series: z.literal("CPI_ALL_ITEMS_YOY_BASE_100"),
  sourceId: z.string(),
  url: z.url(),
  locator: z.string().min(11),
  retrievedAt: instant,
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  evidence: z.looseObject({ kind: z.enum(["table-yoy", "narrative-yoy"]) }),
});

const contentSchema = z.strictObject({
  observations: z.array(observation).min(1),
  rateFixings: z.array(
    z.strictObject({
      periodStartMonth: month,
      observationId: z.string(),
      basis: z.literal("standard-monthly-release-in-preceding-calendar-month"),
    }),
  ),
});

export const cpiStatusSchema = z.object({
  lastSourceCheckAt: instant.nullable(),
  latestRun: z
    .object({
      valuationDate: date,
      status: z.enum(["running", "completed", "failed"]),
      finishedAt: instant.nullable(),
    })
    .nullable(),
});

export type CpiStatus = z.infer<typeof cpiStatusSchema>;

const approvedSchema = cpiStatusSchema.extend({ datasetVersion: cpiVersionSchema, content: z.string() });

export async function cpiContentVersion(content: string): Promise<string> {
  const hash = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(content)));
  return "inflation-sha256-" + Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function parseApprovedCpi(value: unknown) {
  const { datasetVersion, content, ...status } = approvedSchema.parse(value);
  if ((await cpiContentVersion(content)) !== datasetVersion) throw new Error("CPI version does not match its content");

  // Keep the original key order and fields for the immutable publication records.
  const raw: unknown = JSON.parse(content);
  const payload = contentSchema.parse(raw);
  if (payload.observations.length !== payload.rateFixings.length) throw new Error("Incomplete CPI fixing map");

  let expectedMonth = "2015-09";
  for (const [index, item] of payload.observations.entries()) {
    const fixing = payload.rateFixings[index];
    if (
      "synthetic" in item ||
      item.dataMonth !== expectedMonth ||
      item.publicationDate.slice(0, 7) !== shiftCalendarMonth(item.dataMonth, 1) ||
      item.id !== `gus-cpi-${item.dataMonth}-published-${item.publicationDate}` ||
      !/[1-9]/.test(item.index) ||
      fixing.observationId !== item.id ||
      fixing.periodStartMonth !== shiftCalendarMonth(item.dataMonth, 2)
    )
      throw new Error("Invalid CPI history or fixing");
    expectedMonth = shiftCalendarMonth(expectedMonth, 1);
  }

  return { dataset: { ...(raw as typeof payload), datasetVersion }, status };
}

export type ApprovedCpi = Awaited<ReturnType<typeof parseApprovedCpi>>["dataset"];
