import { extractTextItems, getDocumentProxy, type StructuredTextItem } from "unpdf";
import { addCalendarYears, isCalendarDate } from "../../src/lib/bonds/calendar.ts";

const groups = {
  EDO: { termYears: 10, ruleGroupId: "edo-annual-capitalized-10", periods: "dziesięciu" },
  ROS: { termYears: 6, ruleGroupId: "ros-annual-capitalized-6", periods: "sześciu" },
  ROD: { termYears: 12, ruleGroupId: "rod-annual-capitalized-12", periods: "dwunastu" },
} as const;
type BondType = keyof typeof groups;

// Reviewed layouts per family, in order: November 2026, December 2026 and January 2027.
// Same terms and ordered formula glyphs. Each PDF layout retains its exact signature.
const templates: Record<BondType, { terms: string; annexes: string[] }> = {
  EDO: {
    terms: "ca617b52135e1bad358f235c46316edf16ef27a65eb6d3e2a73062e09c47e84a",
    annexes: [
      "6dd275aecc01ed8104335dd48d44cf1b8d1a059ea73f0db8ba844648943ee13b",
      "8bb3232292c297713f2d44b1349a11c58f037d855ce5e82e9065f93c6830adc8",
      "84a1b5d0e877965cd5142aff542e240da0e5a83ee1126918bfe1967396b6fa0e",
    ],
  },
  ROS: {
    terms: "370b16d186c4eaaff725ea6a7358cbaa073bf9ee2419e171a53d8ad3324d22e7",
    annexes: [
      "bb81fe58ea9d08b5e67304a8bbee5a3b76b4e0eae1a2900e33fd2ed8bd63cb15",
      "31f56bfc6bc8a31c0743f34fc70f37dfa236993e91eee1e366bb9b1c00e1b5ea",
      "df87006164a6929dfab2022189bb6b05a33ccd3164e77c19e8289c0364092fad",
    ],
  },
  ROD: {
    terms: "8b52651bd0df75ceb09c1e21776a327e8ada86165072405a1756e8ce5759ab97",
    annexes: [
      "efcc50295dc34efcda24442296d440cd7d071654ba0a653825842166d2073757",
      "6311d5c7495962ce1306ee9a0d2aad7766588c73c8ee15edb05ca9eaf94a6602",
      "fce06e52387e493533166e787a5be7dc98af611dca0ad0d04aa18fea2360d535",
    ],
  },
};

const months = [
  "stycznia",
  "lutego",
  "marca",
  "kwietnia",
  "maja",
  "czerwca",
  "lipca",
  "sierpnia",
  "września",
  "października",
  "listopada",
  "grudnia",
];
const clean = (value: string) => value.normalize("NFC").replace(/\s+/gu, " ").trim();
const compact = (value: string) => value.normalize("NFC").replace(/\s+/gu, "");
const readText = (items: StructuredTextItem[]) =>
  clean(items.map((item) => item.str + (item.hasEOL ? " " : "")).join(""));
const decimal = "(0|[1-9][0-9]{0,3})(?:,([0-9]{1,6}))?";
const rates = new RegExp(
  "stopa procentowa wynosi " + decimal + "% w skali roku[.] .+? stałą marżę w wysokości " + decimal + "%[.]",
  "u",
);

export const MAX_LETTER_BYTES = 2_000_000;

export interface LetterExpectation {
  issue?: string;
  saleMonth: string;
}

interface VerifiedLetter {
  status: "verified";
  issue: string;
  bondType: BondType;
  descriptiveName: string;
  ruleGroupId: (typeof groups)[BondType]["ruleGroupId"];
  termYears: (typeof groups)[BondType]["termYears"];
  saleStart: string;
  saleEnd: string;
  firstYearRate: string;
  margin: string;
  letterNumber: string;
  letterDate: string;
}

export interface LetterReview {
  status: "review";
  reason: "unreadable_letter" | "unexpected_identity" | "unexpected_sale_window" | "unsupported_terms";
}

export type LetterVerification = (VerifiedLetter & { letterSha256: string }) | LetterReview;

export async function sha256(bytes: Uint8Array<ArrayBuffer>) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function isoDate(year: string, month: string, day: string) {
  const monthIndex = months.indexOf(month);
  const value = [year, String(monthIndex + 1).padStart(2, "0"), day.padStart(2, "0")].join("-");
  return monthIndex >= 0 && isCalendarDate(value) ? value : "";
}

function normalizeRate(whole: string, fraction = "") {
  const significant = fraction.replace(/0+$/u, "");
  return significant ? whole + "." + significant : whole;
}

function readAnnexes(pages: StructuredTextItem[][], letterNumber: string) {
  const annexPage = pages.findIndex((page) => page.some((item) => clean(item.str) === "Załączniki"));
  if (annexPage < 0) return null;

  const allAnnexPages = pages.slice(annexPage);
  const first = allAnnexPages[0];
  const firstAppendix = first.findIndex((item) => clean(item.str) === "Załącznik");
  if (
    firstAppendix < 0 ||
    readText(first.slice(0, firstAppendix)) !==
      "Załączniki do listu emisyjnego Nr " + letterNumber + " Ministra Finansów i Gospodarki"
  )
    return null;

  return [first.slice(firstAppendix), ...allAnnexPages.slice(1)];
}

/**
 * The three templates are derived from the official letters in F-01. Keep the
 * relative glyph coordinates and font metrics. Several PDF formula operators
 * are encoded as private-use glyphs, and the extraction order is different
 * from visual order. New templates require their own source review.
 */
function annexSignature(pages: StructuredTextItem[][]) {
  return JSON.stringify(
    pages.map((page) => {
      const items = page.filter((item) => compact(item.str));
      const first = items.at(0);
      if (!first) return [];
      return items.map((item) => [
        compact(item.str),
        Math.round((item.x - first.x) * 4),
        Math.round((item.y - first.y) * 4),
        Math.round(item.width * 4),
        Math.round(item.height * 4),
        item.fontFamily,
        item.dir,
      ]);
    }),
  );
}

function readTerms(body: string) {
  const match = /Odsetki od obligacji są naliczane: .+?(?= [0-9]+[.] Dzień ustalenia praw do świadczeń)/u.exec(body);
  if (!match) return null;
  const values = rates.exec(match[0]);
  if (!values) return null;
  const staticTerms = match[0]
    .replace(/(stopa procentowa wynosi )[0-9]+(?:,[0-9]+)?%/u, "$1#%")
    .replace(/(stałą marżę w wysokości )[0-9]+(?:,[0-9]+)?%/u, "$1#%");
  return {
    staticTerms,
    firstYearRate: normalizeRate(values[1], values[2]),
    margin: normalizeRate(values[3], values[4]),
  };
}

// The fixture tests mutate one part of a letter after real workerd extraction.
export async function verifyPositionedLetter(
  pages: StructuredTextItem[][],
  expected: LetterExpectation,
): Promise<VerifiedLetter | LetterReview> {
  const body = pages.map(readText).join(" ");
  const identity =
    /^LIST EMISYJNY nr ([1-9][0-9]*\/[0-9]{4}) Ministra Finansów i Gospodarki z dnia ([0-9]{1,2}) (\p{Ll}+) ([0-9]{4}) r[.]/u.exec(
      body,
    );
  const bond =
    /emituje ([^,]+), o terminach wykupu od dnia ([0-9]{1,2})(?: (\p{Ll}+) ([0-9]{4}) r[.])? do dnia ([0-9]{1,2}) (\p{Ll}+) ([0-9]{4}) r[.] i o (\p{Ll}+) rocznych okresach odsetkowych, o nazwie skróconej ((EDO|ROS|ROD)(?:0[1-9]|1[0-2])[0-9]{2}), zwane dalej/u.exec(
      body,
    );
  if (
    !identity ||
    !bond ||
    (expected.issue !== undefined && bond[9] !== expected.issue) ||
    !body.includes("2. Nominał jednej obligacji wynosi 100 zł (sto złotych).")
  ) {
    return { status: "review", reason: "unexpected_identity" };
  }

  const bondType = bond[10] as BondType;
  const group = groups[bondType];
  const maturityStart = isoDate(bond.at(4) ?? bond[7], bond.at(3) ?? bond[6], bond[2]);
  const maturityEnd = isoDate(bond[7], bond[6], bond[5]);
  const letterDate = isoDate(identity[4], identity[3], identity[2]);
  const sale =
    /(?:^| )4[.] Obligacje są oferowane (?:przez agenta emisji )?do sprzedaży w dniach od ([0-9]{1,2})(?: (\p{Ll}+) ([0-9]{4}) r[.])? do ([0-9]{1,2}) (\p{Ll}+) ([0-9]{4}) r[.]:/gu;
  const saleClauses = Array.from(body.matchAll(sale));
  if (saleClauses.length !== 1) return { status: "review", reason: "unexpected_sale_window" };
  const saleMatch = saleClauses[0];
  const [, firstDay, , , lastDay, month, year] = saleMatch;
  const saleStart = isoDate(saleMatch.at(3) ?? year, saleMatch.at(2) ?? month, firstDay);
  const saleEnd = isoDate(year, month, lastDay);
  const expectedDate = `${expected.saleMonth}-01`;
  if (
    !letterDate ||
    !identity[1].endsWith("/" + identity[4]) ||
    !saleStart ||
    !saleEnd ||
    letterDate > saleStart ||
    saleEnd < saleStart ||
    !isCalendarDate(expectedDate) ||
    saleStart.slice(0, 7) > expected.saleMonth ||
    saleEnd.slice(0, 7) < expected.saleMonth ||
    !maturityStart ||
    !maturityEnd ||
    !bond[9].endsWith(maturityStart.slice(5, 7) + maturityStart.slice(2, 4))
  ) {
    return { status: "review", reason: "unexpected_sale_window" };
  }
  for (let saleYear = Number(saleStart.slice(0, 4)); saleYear <= Number(year); saleYear++) {
    const leapDay = `${String(saleYear).padStart(4, "0")}-02-29`;
    if (leapDay >= saleStart && leapDay <= saleEnd && isCalendarDate(leapDay)) {
      return { status: "review", reason: "unexpected_sale_window" };
    }
  }
  if (
    maturityStart !== addCalendarYears(saleStart, group.termYears) ||
    maturityEnd !== addCalendarYears(saleEnd, group.termYears)
  ) {
    return { status: "review", reason: "unexpected_sale_window" };
  }

  const terms = readTerms(body);
  const annexes = readAnnexes(pages, identity[1]);
  if (!terms || !annexes || group.periods !== bond[8]) return { status: "review", reason: "unsupported_terms" };
  const encoder = new TextEncoder();
  const template = templates[bondType];
  if (
    (await sha256(encoder.encode(terms.staticTerms))) !== template.terms ||
    !template.annexes.includes(await sha256(encoder.encode(annexSignature(annexes))))
  ) {
    return { status: "review", reason: "unsupported_terms" };
  }
  return {
    status: "verified",
    issue: bond[9],
    bondType,
    descriptiveName: bond[1],
    termYears: group.termYears,
    ruleGroupId: group.ruleGroupId,
    saleStart,
    saleEnd,
    letterNumber: identity[1],
    letterDate,
    firstYearRate: terms.firstYearRate,
    margin: terms.margin,
  };
}

export async function extractLetterPages(bytes: Uint8Array<ArrayBuffer>) {
  if (bytes.length > MAX_LETTER_BYTES || new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") {
    throw new Error("Unsupported issue letter PDF");
  }
  const pdf = await getDocumentProxy(bytes.slice(), {
    stopAtErrors: true,
    useWasm: false,
  });
  try {
    if (pdf.numPages < 1 || pdf.numPages > 16) throw new Error("Unsupported issue letter page count");
    const { items } = await extractTextItems(pdf);
    return items;
  } finally {
    await pdf.loadingTask.destroy();
  }
}

export async function verifyLetter(
  bytes: Uint8Array<ArrayBuffer>,
  expected: LetterExpectation,
): Promise<LetterVerification> {
  try {
    const result = await verifyPositionedLetter(await extractLetterPages(bytes), expected);
    if (result.status === "review") return result;
    return { ...result, letterSha256: await sha256(bytes) };
  } catch {
    return { status: "review", reason: "unreadable_letter" };
  }
}
