// Smoke test: proves the built app, the Cloudflare adapter and the Supabase auth flow still work together.
// Zero dependencies on purpose. Run against a live server: BASE_URL=http://localhost:4321 node scripts/smoke.mjs
import { URL } from "node:url";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:4321";
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(BASE_URL).hostname)) {
  throw new Error("This smoke creates test users and must only target a loopback server.");
}
const SUPABASE_API_URL = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
const email = `smoke-${Date.now()}@example.com`;
const password = "Smoke-Test-Passw0rd!";
const jar = new Map();

function cookieHeader() {
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

function storeCookies(response) {
  for (const raw of response.headers.getSetCookie()) {
    const [pair, ...attrs] = raw.split(";");
    const [name, ...rest] = pair.split("=");
    const expired = attrs.some((a) => /max-age=0/i.test(a.trim()));
    if (expired) jar.delete(name.trim());
    else jar.set(name.trim(), rest.join("="));
  }
}

async function request(path, { method = "GET", form } = {}) {
  const response = await fetch(BASE_URL + path, {
    method,
    redirect: "manual",
    headers: {
      Cookie: cookieHeader(),
      Origin: BASE_URL,
      ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    body: form ? new URLSearchParams(form).toString() : undefined,
  });
  storeCookies(response);
  return {
    status: response.status,
    location: response.headers.get("location") ?? "",
    privateResponse: response.headers.get("Cache-Control")?.includes("no-store") ?? false,
    httpOnlyCookie: response.headers.getSetCookie().some((value) => /;\s*httponly/i.test(value)),
  };
}

const steps = [
  ["home renders", () => request("/"), { status: 200 }],
  ["dashboard redirects anonymous user", () => request("/dashboard"), { status: 302, location: "/auth/signin" }],
  [
    "signup creates account",
    () => request("/api/auth/signup", { method: "POST", form: { email, password } }),
    { status: 302, location: "/auth/confirm-email" },
  ],
  [
    "signin rejects wrong password",
    () => request("/api/auth/signin", { method: "POST", form: { email, password: "wrong" } }),
    { status: 302, location: "/auth/signin?error=" },
  ],
  [
    "signin accepts correct password",
    () => request("/api/auth/signin", { method: "POST", form: { email, password } }),
    { status: 302, location: "/" },
  ],
  ["dashboard renders for signed-in user", () => request("/dashboard"), { status: 200 }],
  ["signout clears session", () => request("/api/auth/signout", { method: "POST" }), { status: 302, location: "/" }],
  ["dashboard redirects after signout", () => request("/dashboard"), { status: 302, location: "/auth/signin" }],
  [
    "callback without code recovers safely",
    () => request("/auth/callback"),
    { status: 303, location: "/auth/signin?error=oauth_invalid_callback" },
  ],
  [
    "denied OAuth recovers safely",
    () => request("/auth/callback?error=access_denied"),
    { status: 303, location: "/auth/signin?error=oauth_denied" },
  ],
  [
    "callback with an unverifiable code recovers safely",
    () => request("/auth/callback?code=invalid-local-test-code"),
    { status: 303, location: "/auth/signin?error=oauth_exchange_failed" },
  ],
  [
    "callback rejects injected next URL",
    () => request("/auth/callback?code=test&next=https://attacker.example"),
    { status: 303, location: "/auth/signin?error=oauth_invalid_callback" },
  ],
  [
    "OAuth start rejects injected next URL",
    () => request("/api/auth/google?next=https://attacker.example"),
    { status: 400 },
  ],
  [
    "OAuth start sets an HttpOnly PKCE cookie",
    () => request("/api/auth/google"),
    { status: 303, location: `${SUPABASE_API_URL}/auth/v1/authorize`, httpOnlyCookie: true },
  ],
];

let failed = 0;
for (const [name, run, expected] of steps) {
  const actual = await run();
  const ok =
    actual.status === expected.status &&
    actual.privateResponse &&
    (expected.location === undefined || actual.location.startsWith(expected.location)) &&
    (expected.httpOnlyCookie === undefined || actual.httpOnlyCookie === expected.httpOnlyCookie);
  const redirectPath = actual.location ? new URL(actual.location, BASE_URL).pathname : "";
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  -> ${actual.status} ${redirectPath}`);
  if (!ok) {
    failed++;
    console.log(`      expected ${expected.status} ${expected.location ?? ""}`);
  }
}

console.log(failed ? `\n${failed} step(s) failed` : "\nAll smoke steps passed");
process.exit(failed ? 1 : 0);
