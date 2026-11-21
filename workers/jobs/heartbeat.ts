import { selectValuationDate } from "../../src/lib/bonds/calendar.ts";

interface HeartbeatDestination {
  url: URL;
  fromUtc: string;
}

function heartbeatDestination(value?: string, fromUtc?: string): HeartbeatDestination | null {
  if (!value && !fromUtc) return null;
  if (!value || !fromUtc || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(fromUtc)) {
    throw new Error("Daily job heartbeat requires a URL and an HH:mm UTC start");
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Invalid daily job heartbeat URL");
  }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
    throw new Error("Invalid daily job heartbeat URL");
  }
  return { url, fromUtc };
}

export async function sendCompletionHeartbeat(
  settings: { JOBS_HEARTBEAT_URL?: string; JOBS_HEARTBEAT_FROM_UTC?: string },
  valuationDate: string,
  scheduledTime: number,
  now: number,
  request: typeof fetch,
): Promise<"disabled" | "misconfigured" | "outside_window" | "sent" | "failed"> {
  let destination: HeartbeatDestination | null;
  try {
    destination = heartbeatDestination(settings.JOBS_HEARTBEAT_URL, settings.JOBS_HEARTBEAT_FROM_UTC);
  } catch {
    return "misconfigured";
  }
  if (!destination) return "disabled";
  const windowStart = Date.parse(`${valuationDate}T${destination.fromUtc}:00Z`);
  if (scheduledTime < windowStart || now < windowStart || selectValuationDate(new Date(now)) !== valuationDate) {
    return "outside_window";
  }
  try {
    const response = await request(destination.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ valuationDate }),
      redirect: "manual",
      credentials: "omit",
      signal: AbortSignal.timeout(5000),
    });
    await response.body?.cancel().catch(() => undefined);
    return response.ok ? "sent" : "failed";
  } catch {
    // Fetch errors can contain the secret ping URL.
    return "failed";
  }
}
