import { setTimeout, clearTimeout } from "node:timers";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

// The process group exists before any runtime handle. Every descendant must inherit it.
export async function supervise(
  command,
  args,
  {
    timeoutMs,
    cwd,
    env,
    input,
    inheritOutput = false,
    onStdout,
    onMessage = () => {
      /* IPC reporting is optional. */
    },
  },
) {
  const stdout = onStdout ? "pipe" : inheritOutput ? "inherit" : "ignore";
  const stderr = inheritOutput ? "inherit" : "ignore";
  const child = spawn(command, args, { detached: true, cwd, env, stdio: ["ignore", stdout, stderr, "ipc"] });
  if (onStdout) {
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", onStdout);
  }
  const killGroup = (signal) => {
    if (!child.pid) return;
    try {
      process.kill(-child.pid, signal);
    } catch (error) {
      if (error.code !== "ESRCH") throw error;
    }
  };
  let timer;
  let rejectInterrupted;
  const interrupted = () => rejectInterrupted?.(new Error("Local runtime was interrupted"));
  process.on("SIGINT", interrupted);
  process.on("SIGTERM", interrupted);
  try {
    await new Promise((resolve, reject) => {
      rejectInterrupted = reject;
      child.on("message", onMessage);
      child.once("error", () => reject(new Error("Child process failed to start")));
      child.once(onStdout ? "close" : "exit", (code) => {
        if (code === 0) resolve();
        else reject(new Error("Child process exited unsuccessfully"));
      });
      timer = setTimeout(() => {
        // Reject into the single cleanup path. Sending TERM here and again in
        // finally races group teardown on macOS and can produce kill EPERM.
        reject(new Error("Local runtime exceeded its complete lifecycle deadline"));
      }, timeoutMs);
      child.once("spawn", () => {
        if (input) child.send(input);
      });
    });
  } finally {
    clearTimeout(timer);
    killGroup("SIGTERM");
    await delay(200);
    killGroup("SIGKILL");
    if (child.connected) child.disconnect();
    process.off("SIGINT", interrupted);
    process.off("SIGTERM", interrupted);
  }
}

export function localProcessEnvironment() {
  // Deliberately do not inherit Supabase, Cloudflare, or shell credentials.
  return Object.fromEntries(
    ["PATH", "HOME", "TMPDIR", "NODE_EXTRA_CA_CERTS", "NODE_USE_SYSTEM_CA"].flatMap((name) =>
      process.env[name] ? [[name, process.env[name]]] : [],
    ),
  );
}
