import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";

const project = resolve(import.meta.dirname, "..");
const { hooks } = JSON.parse(readFileSync(join(project, ".codex/hooks.json"), "utf8"));
const bad = "const unused = 1;\n";
const stop = { hook_event_name: "Stop", stop_hook_active: false };
let temp, root;

function git(...args) {
  execFileSync("git", args, { cwd: root });
}

function installTools(dir) {
  const bin = join(dir, "node_modules/.bin");
  mkdirSync(bin, { recursive: true });
  for (const name of ["eslint", "vitest"]) {
    symlinkSync(join(project, "node_modules/.bin", name), join(bin, name));
  }
  symlinkSync(join(project, "node_modules/vitest"), join(dir, "node_modules/vitest"));
  // Avoid starting the full Astro compiler for every fixture.
  writeFileSync(
    join(bin, "astro"),
    `#!/bin/sh
if [ "$1" = sync ]; then
  mkdir -p .astro && echo "// generated" >> .astro/types.d.ts
  exit $?
fi
test "$1" = check && test ! -f type-error || { echo "type error" >&2; exit 1; }
`,
    { mode: 0o755 },
  );
}

beforeEach(() => {
  temp = mkdtempSync(join(tmpdir(), "codex hooks "));
  root = join(temp, "repo");
  mkdirSync(join(root, "scripts"), { recursive: true });
  copyFileSync(join(import.meta.dirname, "codex-check.mjs"), join(root, "scripts/codex-check.mjs"));
  writeFileSync(join(root, ".gitignore"), "node_modules/\n");
  writeFileSync(
    join(root, "eslint.config.mjs"),
    'export default [{files:["**/*.{astro,ts,tsx,mjs}"],rules:{"no-unused-vars":"error"}}];',
  );
  writeFileSync(join(root, "vitest.config.mjs"), 'export default {test:{include:["unit.test.mjs"]}};');
  writeFileSync(join(root, "unit.test.mjs"), 'import {test} from "vitest"; test("ok", () => {});');
  for (const file of readdirSync(import.meta.dirname).filter((file) => file.endsWith(".test.mjs"))) {
    writeFileSync(join(root, "scripts", file), "");
  }
  writeFileSync(join(root, "clean.ts"), "export const value = 1;");
  git("init", "-q");
  git("add", ".");
  git("-c", "user.name=Test", "-c", "user.email=test@example.org", "commit", "-qm", "fixture");
});

afterEach(() => rmSync(temp, { recursive: true, force: true }));

function invoke(event, cwd = root, session = "session") {
  const input = typeof event === "string" ? event : JSON.stringify({ cwd, session_id: session, ...event });
  const { command } = hooks[event.hook_event_name ?? "PostToolUse"][0].hooks[0];
  return spawnSync("sh", ["-c", command], {
    input,
    cwd,
    encoding: "utf8",
    env: { ...process.env, CODEX_PROJECT_DIR: join(temp, "missing") },
  });
}

function edit(...headers) {
  return {
    hook_event_name: "PostToolUse",
    tool_name: "apply_patch",
    tool_input: { command: ["*** Begin Patch", ...headers, "*** End Patch"].join("\n") },
  };
}

function passes(result) {
  expect(result.status, result.stderr).toBe(0);
  expect(result.stderr).toBe("");
  expect(JSON.parse(result.stdout)).toEqual({});
}

function blocks(result, ...messages) {
  expect(result.status, result.stderr).toBe(2);
  expect(result.stdout).toBe("");
  for (const message of messages) expect(result.stderr).toContain(message);
}

test("only lint files from the patch, including additions, multiple files and moves relative to cwd", () => {
  expect("apply_patch").toMatch(new RegExp(hooks.PostToolUse[0].matcher));
  installTools(root);
  writeFileSync(join(root, "astro.config.mjs"), "");
  const cwd = join(root, "scripts");
  writeFileSync(join(cwd, "bad file.astro"), bad);
  const clean = "*** Update File: ../clean.ts";
  passes(invoke(edit(clean), cwd));
  blocks(invoke(edit(clean, "*** Add File: bad file.astro"), cwd), "bad file.astro", "no-unused-vars");
  blocks(invoke(edit("*** Update File: old.ts", "*** Move to: bad file.astro"), cwd), "bad file.astro");
  expect(readFileSync(join(root, ".astro/types.d.ts"), "utf8")).toBe("// generated\n");
});

test("no tools needed for absent paths, non-patches, unrelated repos or an unchanged checkout", () => {
  const other = join(temp, "other");
  git("init", "-q", other);
  writeFileSync(join(other, "broken.ts"), bad);
  writeFileSync(join(root, "README.md"), bad);
  for (const payload of [
    "",
    "not json",
    "{}",
    edit(),
    { ...edit(), tool_input: {} },
    { ...edit("*** Add File: clean.ts"), tool_name: "Bash" },
  ]) {
    passes(invoke(payload));
  }
  passes(
    invoke(
      edit("*** Update File: README.md", "*** Add File: missing.ts", "*** Update File: " + join(other, "broken.ts")),
    ),
  );
  passes(invoke(stop));
});

test("Stop collects staged and untracked failures together and lets the retry finish", () => {
  installTools(root);
  writeFileSync(join(root, "clean.ts"), bad);
  git("add", "clean.ts");
  writeFileSync(join(root, "shell.tsx"), bad);
  writeFileSync(join(root, "type-error"), "");
  writeFileSync(
    join(root, "unit.test.mjs"),
    'import {test, expect} from "vitest"; test("broken assertion", () => expect(1).toBe(2));',
  );
  writeFileSync(
    join(root, "scripts/auth-validation.test.mjs"),
    'import {test} from "node:test"; import assert from "node:assert"; test("legacy", () => assert.fail("legacy assertion"));',
  );
  blocks(invoke(stop), "clean.ts", "shell.tsx", "no-unused-vars", "type error", "broken assertion", "legacy assertion");
  passes(invoke({ ...stop, stop_hook_active: true }));
});

test("run both configured commands from a linked worktree, then sweep it only for the editing session", () => {
  const sibling = join(temp, "linked");
  git("worktree", "add", "-q", "--detach", sibling);
  installTools(sibling);
  writeFileSync(join(root, "broken.ts"), bad);
  writeFileSync(join(sibling, "clean.ts"), "export const value = 2;");
  passes(invoke(edit("*** Update File: ../clean.ts"), join(sibling, "scripts")));
  passes(invoke(stop, join(sibling, "scripts")));
  rmSync(join(root, "broken.ts"));
  writeFileSync(join(sibling, "clean.ts"), bad);
  blocks(invoke(edit("*** Update File: " + join(sibling, "clean.ts"))), "no-unused-vars");
  passes(invoke(stop, root, "unrelated"));
  blocks(invoke(stop), "clean.ts", "no-unused-vars");
  passes(invoke(stop));
});

test("missing tools produce feedback instead of a silent pass", () => {
  blocks(invoke(edit("*** Update File: clean.ts")), "eslint", "ENOENT");
  writeFileSync(join(root, "clean.ts"), "export const value = 2;");
  blocks(invoke(stop), "astro", "vitest", "ENOENT");
});
