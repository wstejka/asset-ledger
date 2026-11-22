import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { supervise, localProcessEnvironment } from "./local-process-supervisor.mjs";

// A failed runtime bootstrap never supplies a handle and leaves a descendant alive.
test("startup timeout kills the complete process group before a runtime handle exists", async () => {
  let descendant;
  const source = `
    const {spawn} = require('node:child_process');
    const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)']);
    process.send({pid: child.pid});
    setInterval(() => {}, 1000);
  `;
  const started = Date.now();
  await assert.rejects(
    supervise(process.execPath, ["-e", source], {
      timeoutMs: 1000,
      env: localProcessEnvironment(),
      onMessage: (message) => {
        descendant = message.pid;
      },
    }),
    /complete lifecycle deadline/,
  );
  assert.ok(Date.now() - started < 5000);
  assert.ok(descendant, "controlled bootstrap reached its pre-handle failure");
  await delay(100);
  if (process.platform === "linux") {
    // Container PID 1 can leave a terminated orphan in the process table.
    const stat = await readFile(`/proc/${descendant}/stat`, "utf8").catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (stat !== null) {
      assert.match(stat.slice(stat.lastIndexOf(")") + 2), /^[ZX] /, "descendant has stopped running");
    }
    return;
  }
  assert.throws(() => process.kill(descendant, 0), { code: "ESRCH" });
});
