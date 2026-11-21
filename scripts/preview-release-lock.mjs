import assert from "node:assert/strict";
import { fileURLToPath, URL } from "node:url";
import { createReleaseDatabase } from "./release-migrations.mjs";

const table = "asset_ledger_preview_ops.release_lock";
const uuidPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const shaPattern = /^[a-f0-9]{40}$/;
const bootstrapPath = fileURLToPath(new URL("../supabase/operations/preview-release-lock.sql", import.meta.url));

export function assertReleaseId(id) {
  assert.ok(uuidPattern.test(id ?? ""), "Expected a lowercase UUID for the release owner.");
}

export function previewReleaseLock(database) {
  return {
    async acquire(holder, sha) {
      assertReleaseId(holder);
      assert.ok(shaPattern.test(sha ?? ""), "Expected a full SHA for the release lock.");
      const rows = await database.query(`
        insert into ${table} (slot, holder, sha) values (true, '${holder}', '${sha}')
        on conflict (slot) do nothing returning holder::text as holder`);
      if (rows.length === 0) return false;
      assert.ok(rows.length === 1 && rows[0].holder === holder, "Unexpected preview lock acquisition result.");
      return true;
    },
    async release(holder) {
      assertReleaseId(holder);
      const rows = await database.query(`
        delete from ${table} where slot and holder = '${holder}' returning holder::text as holder`);
      assert.ok(rows.length === 1 && rows[0].holder === holder, "The preview lock was not held by the supplied owner.");
    },
    async status() {
      const [current] = await database.query(`select holder::text, sha, acquired_at from ${table} where slot`);
      return current ? { holder: current.holder, sha: current.sha, acquiredAt: current.acquired_at } : null;
    },
  };
}

async function main([operation, holder, sha, ...extra]) {
  const database = createReleaseDatabase("preview", process.env.PREVIEW_SUPABASE_DB_URL);
  const lock = previewReleaseLock(database);
  assert.equal(extra.length, 0, "Unexpected preview lock arguments.");
  switch (operation) {
    case "bootstrap":
      assert.equal(holder, undefined, "Usage: lock:preview-release -- bootstrap");
      await database.bootstrapPreviewLock(bootstrapPath);
      console.log(JSON.stringify(await lock.status()));
      break;
    case "status":
      assert.equal(holder, undefined, "Usage: lock:preview-release -- status");
      console.log(JSON.stringify(await lock.status()));
      break;
    case "acquire":
      assert.ok(await lock.acquire(holder, sha), "Preview is already locked.");
      console.log(JSON.stringify(await lock.status()));
      break;
    case "release":
      assert.equal(sha, undefined, "Usage: lock:preview-release -- release <holder-uuid>");
      await lock.release(holder);
      console.log("Preview lock released.");
      break;
    default:
      throw new Error("Choose bootstrap, status, acquire <holder-uuid> <sha>, or release <holder-uuid>.");
  }
}

if (import.meta.main) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
