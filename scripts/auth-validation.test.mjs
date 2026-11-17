import assert from "node:assert/strict";
import test from "node:test";
import { oauthStartSchema, oauthCallbackSchema, getOAuthErrorMessage } from "../src/lib/auth-validation.ts";

test("OAuth start accepts no user-controlled redirect parameters", () => {
  assert.equal(oauthStartSchema.safeParse({}).success, true);
  for (const next of ["https://attacker.example", "//attacker.example", "/dashboard"]) {
    assert.equal(oauthStartSchema.safeParse({ next }).success, false);
  }
});

test("callback accepts a bounded authorization code and rejects injected return paths", () => {
  assert.equal(oauthCallbackSchema.safeParse({ code: "example-code" }).success, true);
  assert.equal(oauthCallbackSchema.safeParse({ code: "" }).success, false);
  assert.equal(oauthCallbackSchema.safeParse({ code: "x".repeat(4097) }).success, false);
  assert.equal(
    oauthCallbackSchema.safeParse({ code: "example-code", next: "https://attacker.example" }).success,
    false,
  );
});

test("provider denial fields are accepted without displaying their raw content", () => {
  assert.equal(
    oauthCallbackSchema.safeParse({
      error: "access_denied",
      error_code: "example",
      error_description: "Private detail",
    }).success,
    true,
  );
  assert.equal(getOAuthErrorMessage("oauth_denied"), "Google sign-in was cancelled or denied. Please try again.");
  assert.equal(getOAuthErrorMessage("Private detail"), "Sign-in could not be completed. Please try again.");
});

test("error messages cannot resolve inherited properties or render untrusted HTML", () => {
  for (const value of ["constructor", "__proto__", "<script>alert(1)</script>"]) {
    assert.equal(getOAuthErrorMessage(value), "Sign-in could not be completed. Please try again.");
  }
  assert.equal(getOAuthErrorMessage(null), null);
});
