import { URL } from "node:url";
import { Buffer } from "node:buffer";
import { setTimeout } from "node:timers/promises";
import { combineChunks, createChunks, stringFromBase64URL, stringToBase64URL } from "@supabase/ssr";
import { testTarget, testUsers, check } from "./security-test-support.mjs";

const origin = process.env.BASE_URL ?? "http://localhost:4321";
if (new URL(origin).origin !== "http://localhost:4321") throw new Error("Session test requires canonical local origin");
const target = testTarget();
const cookieKey = "sb-127-auth-token";

function browser() {
  const jar = new Map();
  return {
    jar,
    async request(path, form) {
      const response = await fetch(origin + path, {
        method: form ? "POST" : "GET",
        redirect: "manual",
        headers: { Cookie: [...jar].map(([key, value]) => `${key}=${value}`).join("; "), Origin: origin },
        body: form ? new URLSearchParams(form) : undefined,
      });
      for (const cookie of response.headers.getSetCookie()) {
        const [pair, ...attributes] = cookie.split(";");
        const separator = pair.indexOf("=");
        const key = pair.slice(0, separator);
        if (attributes.some((value) => /max-age=0/i.test(value))) jar.delete(key);
        else jar.set(key, pair.slice(separator + 1));
      }
      return response;
    },
    async session() {
      const raw = await combineChunks(cookieKey, (name) => jar.get(name));
      if (!raw?.startsWith("base64-")) throw new Error("Expected Supabase SSR session cookie");
      return JSON.parse(stringFromBase64URL(raw.slice(7)));
    },
    replaceSession(session) {
      jar.clear();
      for (const chunk of createChunks(cookieKey, "base64-" + stringToBase64URL(JSON.stringify(session)))) {
        jar.set(chunk.name, chunk.value);
      }
    },
  };
}

function claims(token) {
  return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
}

function privateResponse(response) {
  const cache = response.headers.get("cache-control") ?? "";
  check(cache.includes("private") && cache.includes("no-store"), "session response cannot be publicly cached");
  check(
    response.headers.get("pragma") === "no-cache" && response.headers.get("expires") === "0",
    "refresh cache headers are propagated",
  );
}

await testUsers(target, 2, async (users) => {
  const browsers = [browser(), browser()];
  const initial = [];
  for (const [index, user] of users.entries()) {
    const response = await browsers[index].request("/api/auth/signin", { email: user.email, password: user.password });
    check(response.status === 302 && response.headers.get("location") === "/", "synthetic local browser signs in");
    initial.push(await browsers[index].session());
    const verified = await fetch(target.url + "/auth/v1/user", {
      headers: { apikey: target.key, Authorization: `Bearer ${initial[index].access_token}` },
    });
    check(verified.status === 200, "Auth API accepts the original JWT before expiry");
  }
  const expiry = Math.max(...initial.map((session) => claims(session.access_token).exp));
  const waitMs = expiry * 1000 - Date.now() + 2000;
  if (waitMs > 125000) throw new Error("Use npm run test:session:local to temporarily issue short-lived local tokens");
  console.log(`Waiting ${Math.max(0, Math.ceil(waitMs / 1000))} seconds for real access-token expiry.`);
  // Short bounded waits let the agent report progress during a real expiry test.
  let remaining = waitMs;
  while (remaining > 0) {
    const duration = Math.min(remaining, 15000);
    await setTimeout(duration);
    remaining -= duration;
  }
  for (const session of initial) {
    let status;
    // Auth can allow clock skew beyond the JWT's exp. Wait for actual rejection,
    // rather than treating the client-side expiry timestamp as proof.
    for (let attempt = 0; attempt < 7; attempt++) {
      const response = await fetch(target.url + "/auth/v1/user", {
        headers: { apikey: target.key, Authorization: `Bearer ${session.access_token}` },
      });
      status = response.status;
      if (status === 401 || status === 403) break;
      if (status !== 200) throw new Error(`Unexpected Auth expiry-check status ${status}`);
      console.log("Waiting for Auth JWT clock-skew tolerance to elapse.");
      await setTimeout(10000);
    }
    check(
      (status === 401 || status === 403) && claims(session.access_token).exp * 1000 < Date.now(),
      "Auth API rejects the genuinely expired original JWT",
    );
  }
  const responses = await Promise.all(browsers.map((b) => b.request("/dashboard")));
  for (const [index, response] of responses.entries()) {
    const html = await response.text();
    check(
      response.status === 200 && html.includes(users[index].email) && !html.includes(users[1 - index].email),
      "concurrent refresh preserves each user's identity",
    );
    privateResponse(response);
    const cookies = response.headers.getSetCookie().filter((value) => value.startsWith(cookieKey));
    check(
      cookies.length > 0 && cookies.every((value) => /httponly/i.test(value) && /samesite=lax/i.test(value)),
      "refresh writes HttpOnly SameSite=Lax cookies",
    );
    const refreshed = await browsers[index].session();
    check(refreshed.refresh_token !== initial[index].refresh_token, "refresh token rotates during renewal");
    const jwt = claims(refreshed.access_token);
    check(
      refreshed.access_token !== initial[index].access_token && jwt.exp > expiry && jwt.sub === users[index].id,
      "SSR replaces the expired access token with a new token for the same user",
    );
    const verified = await fetch(target.url + "/auth/v1/user", {
      headers: { apikey: target.key, Authorization: `Bearer ${refreshed.access_token}` },
    });
    const identity = await verified.json();
    check(
      verified.status === 200 && identity.id === users[index].id,
      "Auth API independently validates the refreshed token",
    );
  }
  const broken = browser();
  broken.replaceSession({ ...initial[0], refresh_token: "invalid-test-refresh-token" });
  const denied = await broken.request("/dashboard");
  check(
    denied.status === 302 && denied.headers.get("location") === "/auth/signin",
    "expired token with invalid refresh token fails closed",
  );
  privateResponse(denied);
  check(
    ![...broken.jar.keys()].some((name) => name.startsWith(cookieKey)),
    "failed refresh clears stale session cookies",
  );
});
console.log("Expired-token refresh checks passed; synthetic users removed.");
