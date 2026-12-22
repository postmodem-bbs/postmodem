// SPDX-License-Identifier: AGPL-3.0-or-later
// Smilies (#139): the picker under the message box, the full list and the admin page. Specs run
// in parallel on one board, so each test adds made-up codes and deletes them again.
import { expect, type Page, test } from "@playwright/test";
import { expectNoAxeViolations, guardCsp, open, signIn, waitForRefresh } from "./helpers.ts";

guardCsp();
test.use({ locale: "en-US" });

const ADMIN_PASSWORD = process.env.PM_ADMIN_PASSWORD;
const NEW_TOPIC = "/posting.php?mode=newtopic&f=6";
const madeUp = (prefix: string) => `${prefix}${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
const GIF = Buffer.from("R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==", "base64");

const picker = (page: Page) => page.getByRole("toolbar", { name: "Smilies" });

test("a smiley is written at the cursor, with the spaces it needs", async ({ page }) => {
  await signIn(page, "retro_fan", "postmodem-demo");
  await page.goto(NEW_TOPIC);
  const body = page.getByRole("textbox", { name: "Message" });
  await expect(picker(page)).toBeVisible();
  await body.fill("Helloworld");
  await body.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(5, 5));
  await picker(page).getByRole("button", { name: "Wink", exact: true }).click();
  await expect(body).toHaveValue("Hello ;-) world");
  await expect(body).toBeFocused();
  // Selected text stays.
  await body.selectText();
  await picker(page).getByRole("button", { name: "Laughing" }).click();
  await expect(body).toHaveValue("Hello ;-) world :lol: ");
});

test("the picker is one Tab stop with arrow keys, and More brings the rest", async ({ page }) => {
  await signIn(page, "retro_fan", "postmodem-demo");
  await open(page, NEW_TOPIC);
  const buttons = picker(page).getByRole("button");
  await expect(buttons).toHaveCount(21);
  await page.getByRole("textbox", { name: "Message" }).focus();
  await page.keyboard.press("Tab");
  await expect(buttons.first()).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(buttons.nth(1)).toBeFocused();
  await page.keyboard.press("End");
  await expect(picker(page).getByRole("button", { name: "More smilies" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(picker(page).getByRole("button", { name: "More smilies" })).toHaveCount(0);
  await expect(picker(page).getByRole("button", { name: "Arrow", exact: true })).toBeVisible();
  await expect(buttons.nth(20)).toBeFocused();
  await expectNoAxeViolations(page);
});

test("a private message has them too", async ({ page }) => {
  await signIn(page, "retro_fan", "postmodem-demo");
  await page.goto("/privmsg.php?mode=post");
  await picker(page).getByRole("button", { name: "Smile", exact: true }).click();
  await expect(page.locator("#source")).toHaveValue(":-) ");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 667 } });
  test("the smilies are one row, and the page doesn't scroll sideways", async ({ page }) => {
    await signIn(page, "retro_fan", "postmodem-demo");
    await page.goto(NEW_TOPIC);
    await expect(picker(page)).toBeVisible();
    const tops = await picker(page)
      .getByRole("button")
      .evaluateAll((all) => all.map((b) => b.getBoundingClientRect().top));
    expect(new Set(tops).size).toBe(1);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
    ).toBe(0);
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the form lists the codes, and phpBB2's address leads to all of them", async ({ page }) => {
    await signIn(page, "retro_fan", "postmodem-demo");
    await page.goto(NEW_TOPIC);
    const list = page.getByRole("list", { name: "Smilies" });
    await expect(list.getByText(":lol:")).toBeVisible();
    await expect(list.getByRole("link", { name: "More smilies" })).toHaveAttribute("href", "/smilies");
    await page.goto("/posting.php?mode=smilies");
    await expect(page).toHaveURL(/\/smilies$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Smilies");
    await expect(page.locator("tbody tr").filter({ hasText: ":arrow:" })).toBeVisible();
  });
});

test("members who aren't admins can't open the admin page or the export", async ({ page }) => {
  await signIn(page, "retro_fan", "postmodem-demo");
  expect((await page.goto("/admin/smilies"))?.status()).toBe(403);
  expect((await page.request.get("/admin/smilies/export")).status()).toBe(403);
});

test.describe("as the administrator", () => {
  test.skip(!ADMIN_PASSWORD, "needs PM_ADMIN_PASSWORD (CI sets the demo Admin's password)");

  const row = (page: Page, code: string) =>
    page.locator(".smiley-admin li").filter({ has: page.getByText(code, { exact: true }) });
  const remove = async (page: Page, code: string) => {
    await page.goto("/admin/smilies");
    await page.getByRole("button", { name: `Delete: ${code}`, exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("Saved.");
  };

  test("a new smiley reaches posts already shown, and leaves them again", async ({ page }) => {
    test.slow(); // two settings refreshes
    const code = `:${madeUp("zip")}:`;
    await signIn(page, "Admin", ADMIN_PASSWORD!);
    await page.goto(NEW_TOPIC);
    await page.getByLabel("Topic title").fill(`Smiley ${code}`);
    await page.getByLabel("Message").fill(`Look ${code} here`);
    await page.getByRole("button", { name: "Post", exact: true }).click();
    const post = page.locator("article.post").first().locator(".post-body");
    await expect(post).toContainText(`Look ${code} here`);
    const topic = page.url();

    await page.goto("/admin/smilies");
    const create = page.locator("form[action='?/create']");
    await create.getByLabel("Code").fill(code);
    await create.getByLabel("Description").fill("Zipped lips");
    await create.getByLabel("Image").setInputFiles({ name: "a.gif", mimeType: "image/gif", buffer: GIF });
    await create.getByRole("button", { name: "Create" }).click();
    await expect(page.getByRole("status")).toHaveText("Saved.");
    await waitForRefresh(page);
    await page.goto(topic);
    const image = post.getByRole("img", { name: "Zipped lips" });
    await expect(image).toBeVisible();
    expect(await image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);

    await remove(page, code);
    await waitForRefresh(page);
    await page.goto(topic);
    await expect(post).toContainText(`Look ${code} here`);
  });

  test.describe("without JavaScript", () => {
    test.use({ javaScriptEnabled: false });

    test("smilies are refused, changed, moved, imported and exported", async ({ page }) => {
      const name = madeUp("pak");
      const code = `:${name}:`;
      await signIn(page, "Admin", ADMIN_PASSWORD!);
      await page.goto("/admin");
      await page.getByRole("link", { name: "Smilies", exact: true }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Smilies");

      const create = page.locator("form[action='?/create']");
      await create.getByLabel("Code").fill(":lol:");
      await create.getByLabel("Description").fill("Twice");
      await create.getByLabel("Image").setInputFiles({ name: "a.gif", mimeType: "image/gif", buffer: GIF });
      await create.getByRole("button", { name: "Create" }).click();
      await expect(create.getByRole("alert")).toHaveText("Another smiley has this code.");
      await expect(create.getByLabel("Description")).toHaveValue("Twice");
      await create.getByLabel("Image").setInputFiles({
        name: "a.gif",
        mimeType: "image/gif",
        buffer: Buffer.from("<svg onload='alert(1)'/>"),
      });
      await create.getByRole("button", { name: "Create" }).click();
      await expect(create.getByRole("alert")).toContainText("must be a PNG, GIF, JPEG or WebP");

      const pack = page.locator("form[action='?/import']");
      await pack.getByLabel("ZIP file").setInputFiles([
        {
          name: "p.pak",
          mimeType: "text/plain",
          buffer: Buffer.from(`A.gif=+:From a pack=+:${code}=+::lol:\nnone.gif=+:=+::${name}x:\n`),
        },
        { name: "a.gif", mimeType: "image/gif", buffer: GIF },
      ]);
      await pack.getByRole("button", { name: "Import" }).click();
      await expect(page.getByRole("status")).toContainText(
        "Added: 1. Replaced: 0. Already on the list and kept: 1.",
      );
      await expect(page.getByRole("status")).toContainText("none.gif");

      const entry = row(page, code);
      await expect(entry).toContainText("From a pack");
      await entry.getByText("Edit", { exact: true }).click();
      await entry.getByLabel("Description").fill("Edited");
      await entry.getByRole("button", { name: "Save" }).click();
      await expect(page.getByRole("status")).toHaveText("Saved.");
      await expect(entry).toContainText("Edited");
      await page.getByRole("button", { name: `Move up: ${code}`, exact: true }).click();
      await expect(page.getByRole("status")).toHaveText("Saved.");

      const zip = await page.request.get("/admin/smilies/export");
      expect(zip.headers()["content-disposition"]).toContain("smilies.zip");
      expect((await zip.body()).subarray(0, 2).toString()).toBe("PK");

      // Nothing goes without the tick.
      await page.getByRole("button", { name: "Delete all smilies" }).click();
      await expect(page.getByRole("alert")).toHaveText("Tick the box to delete every smiley.");
      await remove(page, code);
      await expect(entry).toHaveCount(0);
    });
  });

  test("the page has no accessibility violations", async ({ page }) => {
    await signIn(page, "Admin", ADMIN_PASSWORD!);
    await page.goto("/admin/smilies");
    await page.locator(".smiley-admin details summary").first().click();
    await page.setViewportSize({ width: 375, height: 667 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
    ).toBe(0);
    await expectNoAxeViolations(page);
  });
});
