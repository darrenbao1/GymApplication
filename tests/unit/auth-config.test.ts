import { test } from "node:test";
import assert from "node:assert/strict";
import { authCookiePrefix, readAuthConfig } from "../../src/lib/auth-config";

const valid = {
  DATABASE_URL: "postgresql://user:pass@localhost:5432/socialgym",
  BETTER_AUTH_URL: "http://localhost:3000",
  BETTER_AUTH_SECRET: "test-only-secret-with-at-least-32-characters",
};

test("local dev and prod on different ports do not share cookie names", () => {
  assert.equal(
    authCookiePrefix("http://localhost:3000"),
    authCookiePrefix("http://localhost:3000"),
  );
  assert.notEqual(
    authCookiePrefix("http://localhost:3000"),
    authCookiePrefix("http://localhost:3001"),
  );
  assert.match(
    authCookiePrefix("https://gymapp.darnfel.fyi"),
    /^socialgym-[a-f0-9]{12}$/,
  );
});

test("missing runtime configuration fails without revealing secrets", () => {
  for (const key of Object.keys(valid)) {
    assert.throws(
      () => readAuthConfig({ ...valid, [key]: "" }),
      new RegExp(key),
    );
  }
  assert.throws(
    () => readAuthConfig({ ...valid, BETTER_AUTH_SECRET: "short" }),
    /32/,
  );
});

test("OAuth stays disabled until both Google credentials are supplied", () => {
  assert.equal(readAuthConfig(valid).google, undefined);
  assert.throws(
    () => readAuthConfig({ ...valid, GOOGLE_CLIENT_ID: "id" }),
    /both/,
  );
  assert.throws(
    () => readAuthConfig({ ...valid, GOOGLE_CLIENT_SECRET: "secret" }),
    /both/,
  );
  assert.deepEqual(
    readAuthConfig({
      ...valid,
      GOOGLE_CLIENT_ID: "id",
      GOOGLE_CLIENT_SECRET: "secret",
    }).google,
    { clientId: "id", clientSecret: "secret" },
  );
});

test("auth origin must be an HTTP(S) origin, not a callback path", () => {
  assert.equal(readAuthConfig(valid).baseURL, "http://localhost:3000");
  for (const url of [
    "not-a-url",
    "file:///tmp/app",
    "https://example.com/callback",
    "https://example.com?x=1",
    "https://user:pass@example.com",
  ]) {
    assert.throws(
      () => readAuthConfig({ ...valid, BETTER_AUTH_URL: url }),
      /BETTER_AUTH_URL/,
    );
  }
});
