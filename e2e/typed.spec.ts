// SPDX-License-Identifier: AGPL-3.0-or-later
// What a reader types before the page's script has loaded is still there once it starts
// (lib/typed.ts). The scripts are held back here as a slow connection would.
import { expect, type Page, test } from "@playwright/test";
import { signIn } from "./helpers.ts";

const DEMO_PASSWORD = "postmodem-demo";

/**
 * Signs in and opens a page whose scripts wait for the returned function, which also waits for
 * them to start. Signing in runs without scripts: WebKit would keep them in its memory cache and
 * start the next page without asking for them.
 */
async function openWithoutScripts(page: Page, url: string) {
  let release = () => {};
  let held: Promise<void> | undefined;
  await page.route("**/_app/**/*.js", async (route) => {
    if (!held) return route.abort();
    await held;
    await route.continue();
  });
  await signIn(page, "retro_fan", DEMO_PASSWORD);
  held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.goto(url, { waitUntil: "commit" });
  await expect(page.locator("footer.site-footer")).toBeVisible();
  return async () => {
    expect(await page.evaluate(() => history.state?.["sveltekit:metadata"])).toBeUndefined();
    release();
    await page.waitForFunction(() => history.state?.["sveltekit:metadata"] !== undefined);
  };
}

test("a post typed before the script starts is kept, with the cursor", async ({ page }) => {
  const start = await openWithoutScripts(page, "/posting.php?mode=newtopic&f=4");
  const body = page.getByLabel("Message");
  await page.getByLabel("Topic title").fill("Typed early");
  await body.fill("Hello world");
  await body.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(5, 5));
  await start();
  // The toolbar is there only with the script.
  await expect(page.getByRole("toolbar")).toBeVisible();
  await expect(body).toHaveValue("Hello world");
  await expect(page.getByLabel("Topic title")).toHaveValue("Typed early");
  await page.keyboard.type(",");
  await expect(body).toHaveValue("Hello, world");
});

test("boxes, choices and lists changed before the script starts are kept", async ({ page }) => {
  // Nothing is saved, so other specs see the account as it was.
  const start = await openWithoutScripts(page, "/account");
  const hidden = page.getByRole("checkbox", { name: /Hide my online status/ });
  const before = await hidden.isChecked();
  const form = page.locator("form[action='?/regional']");
  await hidden.setChecked(!before);
  await form.getByLabel("Time zone").selectOption("Asia/Tokyo");
  await form.locator("input[name=dateFormat][value=iso]").check();
  await page.getByLabel("Signature").fill("Typed early");
  await start();
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))));
  expect(await hidden.isChecked()).toBe(!before);
  await expect(form.getByLabel("Time zone")).toHaveValue("Asia/Tokyo");
  await expect(form.locator("input[name=dateFormat][value=iso]")).toBeChecked();
  await expect(page.getByLabel("Signature")).toHaveValue("Typed early");
});
