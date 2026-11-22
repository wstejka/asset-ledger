import { deploymentTargets } from "../../../src/lib/deployment-config.ts";
import { recoverCatalogIssue, type CatalogEnvironment } from "../../../workers/catalog/import.ts";
import { extractLetterPages, sha256, verifyPositionedLetter } from "../../../workers/catalog/letters.ts";

const month = "2016-08";
const issue = "ROS0822";
const officialLetter = "https://www.obligacjeskarbowe.pl/media_files/581f165f-9947-412b-8fb5-35a4cb1a8365.pdf";
const officialHash = "272cf4e45e71f5ec94a6c3837699fa228ac956a9d423c2d8b310270da55ec7d6";

interface PreviewFixtureEnvironment extends CatalogEnvironment {
  CATALOG_PREVIEW_FIXTURE_AT?: string;
}

/** Keep the reviewed formula positions and replace the identity in memory for the isolated test. */
export async function verifyPreviewFixture(bytes: Uint8Array<ArrayBuffer>) {
  if ((await sha256(bytes)) !== officialHash) throw new Error("Unexpected ROS reference PDF");
  const pages = await extractLetterPages(bytes);
  const signedMonth = pages[0].slice(0, 6).find(({ str }) => str === "października");
  const signedYear = pages[0].slice(0, 6).find(({ str }) => str === "2026 r.");
  if (!signedMonth || !signedYear) throw new Error("ROS reference header changed");
  signedMonth.str = "lipca";
  signedYear.str = "2016 r.";
  for (const item of pages.flat()) {
    item.str = item.str
      .replace("109/2026", "109/2016")
      .replace("30 listopada 2032", "31 sierpnia 2022")
      .replace("30 listopada 2026", "31 sierpnia 2016")
      .replace("ROS1132", issue);
  }

  const result = await verifyPositionedLetter(pages, { issue, saleMonth: month });
  if (result.status !== "verified") throw new Error("Controlled ROS letter failed: " + result.reason);
  const synthetic = { ...result, descriptiveName: "SYNTHETIC S-07 PREVIEW — " + result.descriptiveName };
  return {
    ...synthetic,
    letterSha256: await sha256(new TextEncoder().encode(JSON.stringify(synthetic))),
  };
}

export default {
  async scheduled(event: { scheduledTime: number }, env: PreviewFixtureEnvironment) {
    const scheduledMinute = new Date(Math.floor(event.scheduledTime / 60_000) * 60_000).toISOString();
    if (
      env.APP_ENV !== "preview" ||
      env.EXPECTED_SUPABASE_PROJECT_REF !== deploymentTargets.preview.projectRef ||
      URL.parse(env.SUPABASE_URL ?? "")?.href !== `https://${deploymentTargets.preview.projectRef}.supabase.co/` ||
      env.CATALOG_ENABLED !== "true" ||
      scheduledMinute !== env.CATALOG_PREVIEW_FIXTURE_AT
    ) {
      throw new Error("Catalog fixture requires the fixed preview project and its exact approved UTC minute");
    }

    const recover = () => recoverCatalogIssue(month, officialLetter, env, true, { verify: verifyPreviewFixture });
    const first = await recover();
    if (first.saved?.result !== "published" && first.saved?.result !== "unchanged") {
      throw new Error("Preview fixture could not be published");
    }
    const repeated = await recover();
    if (repeated.saved?.result !== "unchanged") throw new Error("Preview fixture replay did not preserve the issue");

    // eslint-disable-next-line no-console -- Evidence for the isolated rehearsal contains run IDs and an issue code.
    console.log("Synthetic S-07 preview fixture", { issue, first: first.saved, replay: repeated.saved });
  },
};
