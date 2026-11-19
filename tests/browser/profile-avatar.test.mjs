import { chromium, expect } from "@playwright/test";
import { test } from "node:test";
import { containerSuite } from "../helpers/container-suite.mjs";

containerSuite("Profile picture", (env) => {
  test("uses the signed-in user's Google photo and falls back to initials", async () => {
    const user = env.seedUser("Sample lifter");
    const photo = "https://lh3.googleusercontent.com/test-profile-photo";
    const browser = await chromium.launch({
      channel:
        process.env.PLAYWRIGHT_CHANNEL ||
        (process.platform === "win32" ? "msedge" : undefined),
    });
    try {
      const context = await browser.newContext({ serviceWorkers: "block" });
      const separator = user.cookie.indexOf("=");
      await context.addCookies([
        {
          name: user.cookie.slice(0, separator),
          value: user.cookie.slice(separator + 1),
          url: env.base,
          httpOnly: true,
        },
      ]);
      const page = await context.newPage();
      const avatar = page.locator(".profile-page .avatar");

      await page.goto(`${env.base}/profile`);
      await expect(avatar).toHaveText("SA");

      env.sql(`UPDATE "user" SET "image"='${photo}' WHERE "id"='${user.id}'`);
      await page.route(photo, (route) =>
        route.fulfill({
          contentType: "image/svg+xml",
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44"><rect width="44" height="44" fill="blue"/></svg>',
        }),
      );
      await page.reload();
      const image = avatar.locator("img");
      await expect(image).toHaveAttribute("src", photo);
      await expect(image).toHaveJSProperty("naturalWidth", 44);

      await page.unroute(photo);
      await page.route(photo, (route) => route.abort());
      await page.reload();
      await expect(avatar).toHaveText("SA");
      await expect(image).toHaveCount(0);
    } finally {
      await browser.close();
    }
  });
});
