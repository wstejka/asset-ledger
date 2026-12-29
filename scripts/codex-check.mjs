#!/usr/bin/env node
import { execFile, execFileSync } from "node:child_process";
import { appendFileSync, existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, unlinkSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { promisify, stripVTControlCharacters } from "node:util";

const run = promisify(execFile);
const source = /\.(?:[cm]?[jt]s|[jt]sx|astro)$/;
const affectsChecks = (path) => source.test(path) || /\.(?:jsonc?|css)$/.test(path);
const env = {
  ...process.env,
  NO_COLOR: "1",
  FORCE_COLOR: "0",
  ASTRO_TELEMETRY_DISABLED: "1",
  WRANGLER_WRITE_LOGS: "false",
  WRANGLER_SEND_METRICS: "false",
};

// Keep workerd and Supabase integration runners out of the local unit checks.
const nodeTests = [
  "auth-validation",
  "deployment-config",
  "local-process-supervisor",
  "portfolio-jobs-monitor",
  "portfolio-ui",
  "preview-release",
  "purchase-api",
  "reference-data",
  "release-migrations",
  "release-preview",
  "release-production",
].map((name) => "scripts/" + name + ".test.mjs");

function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8" });
}

function isFile(path) {
  return lstatSync(path, { throwIfNoEntry: false })?.isFile();
}

async function check(cwd, tool, ...args) {
  const bin = tool === "node" ? process.execPath : join(cwd, "node_modules/.bin", tool);
  try {
    await run(bin, args, { cwd, env });
  } catch (error) {
    const output = [error.stdout, error.stderr].filter(Boolean).join("\n").trim();
    return tool + " (" + cwd + ")\n" + stripVTControlCharacters(output || error.message);
  }
}

async function lint(root, files, typecheck) {
  if (!files.length) return;
  // On a fresh checkout, typed ESLint needs the generated astro:* declarations.
  if (!existsSync(join(root, ".astro/types.d.ts")) && existsSync(join(root, "astro.config.mjs"))) {
    if (typecheck) await typecheck;
    else {
      const failure = await check(root, "astro", "sync");
      if (failure) return failure;
    }
  }
  return check(root, "eslint", "--quiet", "--", ...files);
}

function sweep(root) {
  const changed = [
    ...git(root, "diff", "--name-only", "-z", "HEAD", "--").split("\0"),
    ...git(root, "ls-files", "-o", "--exclude-standard", "-z").split("\0"),
  ];
  if (!changed.some(affectsChecks)) return [];

  const files = changed.filter((path) => source.test(path) && isFile(join(root, path)));
  const typecheck = check(root, "astro", "check", "--minimumSeverity", "error"); // Includes astro sync.
  return [
    lint(root, files, typecheck),
    check(root, "vitest", "run"),
    check(root, "node", "--test", "--test-reporter=dot", ...nodeTests),
    typecheck,
  ];
}

function patchFiles(cwd, patch, roots) {
  const edits = new Map();
  for (const [, path] of patch.matchAll(/^\*\*\* (?:Update File|Add File|Move to): (.+)$/gm)) {
    const file = resolve(cwd, path);
    if (!affectsChecks(file) || !isFile(file)) continue;
    const real = realpathSync(file);
    if (!roots.some((dir) => real.startsWith(dir + sep))) continue;
    const dir = git(dirname(real), "rev-parse", "--show-toplevel").trimEnd();
    if (!roots.includes(dir)) continue;
    if (!edits.has(dir)) edits.set(dir, new Set());
    if (source.test(real)) edits.get(dir).add(relative(dir, real));
  }
  return edits;
}

function checks(event) {
  const name = event?.hook_event_name;
  const stop = name === "Stop" || (!name && typeof event?.stop_hook_active === "boolean");
  const patch = event?.tool_input?.command;
  const edit = (!name || name === "PostToolUse") && event?.tool_name === "apply_patch" && typeof patch === "string";
  if (!stop && !edit) return [];
  if (stop && event.stop_hook_active) return [];

  const roots = git(import.meta.dirname, "worktree", "list", "--porcelain", "-z")
    .split("\0")
    .filter((line) => line.startsWith("worktree "))
    .map((line) => line.slice(9));
  const cwd = typeof event.cwd === "string" && event.cwd ? event.cwd : process.cwd();
  const root = git(cwd, "rev-parse", "--show-toplevel").trimEnd();
  if (!roots.includes(root)) return [];

  // Remember only sibling worktrees touched by this session, never sweep unrelated work.
  const cache = join(root, "node_modules/.cache/codex-hooks", encodeURIComponent(event.session_id) + ".paths");
  if (stop) {
    const touched = new Set([root]);
    if (event.session_id && existsSync(cache)) {
      for (const path of readFileSync(cache, "utf8").split("\0")) {
        if (roots.includes(path) && existsSync(path)) touched.add(path);
      }
      unlinkSync(cache);
    }
    return [...touched].flatMap(sweep);
  }

  return [...patchFiles(cwd, patch, roots)].map(([dir, files]) => {
    if (dir !== root && event.session_id) {
      mkdirSync(dirname(cache), { recursive: true });
      appendFileSync(cache, dir + "\0");
    }
    return lint(dir, [...files]);
  });
}

let event;
try {
  event = JSON.parse(readFileSync(0, "utf8"));
} catch {
  // An empty or malformed payload has no edit to check.
}

try {
  const failures = (await Promise.all(checks(event))).filter(Boolean);
  if (failures.length) {
    console.error(failures.join("\n\n"));
    process.exitCode = 2;
  } else {
    console.log("{}");
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
