import assert from "node:assert/strict";
import { test } from "node:test";
import { containerSuite } from "../helpers/container-suite.mjs";

containerSuite("Authentication", (env) => {
  test("rejects anonymous and forged sessions", async () => {
    const { base, api, sessionCookieName } = env;
    const session = await fetch(`${base}/api/auth/get-session`);
    assert.equal(session.status, 200);
    assert.equal(
      await session.json(),
      null,
      "Anonymous request has no session",
    );
    const forged = await fetch(`${base}/api/auth/get-session`, {
      headers: {
        Cookie: `${sessionCookieName()}=forged-token.forged-signature`,
      },
    });
    assert.equal(
      await forged.json(),
      null,
      "Forged cookie cannot authenticate",
    );
    await api("", undefined, 401);
    await api(
      `${sessionCookieName()}=forged-token.forged-signature`,
      undefined,
      401,
    );
    await api("", { action: "save-profile", profile: {} }, 401);
  });
  test("redirects protected pages to sign-in", async () => {
    const { base } = env;
    for (const page of ["plan", "workout", "history", "profile"]) {
      const protectedPage = await fetch(`${base}/${page}`, {
        redirect: "manual",
      });
      assert.ok(
        [302, 303, 307, 308].includes(protectedPage.status),
        `${page} must redirect anonymous users`,
      );
      assert.match(protectedPage.headers.get("location"), /\/sign-in/);
    }
  });
  test("disables password signup and rejects untrusted auth origins", async () => {
    const { base, origin } = env;
    const signup = await fetch(`${base}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({
        name: "Not allowed",
        email: "nobody@example.com",
        password: "not-enabled-password",
      }),
    });
    assert.equal(signup.status, 400);
    assert.equal((await signup.json()).code, "EMAIL_PASSWORD_SIGN_UP_DISABLED");
    const untrustedAuth = await fetch(`${base}/api/auth/sign-up/email`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://untrusted.example",
      },
      body: JSON.stringify({
        name: "Not allowed",
        email: "nobody@example.com",
        password: "not-enabled-password",
      }),
    });
    assert.equal(
      untrustedAuth.status,
      403,
      "Better Auth rejects untrusted origins",
    );
  });
});
