// SPDX-License-Identifier: AGPL-3.0-or-later
// The word censor (#138). Specs run in parallel on one board, so each test adds a made-up word
// of its own and deletes it again: no other spec's text can match it.
import { expect, type Page, test } from "@playwright/test";
import { expectNoAxeViolations, guardCsp, signIn, waitForRefresh } from "./helpers.ts";

guardCsp();
test.use({ locale: "en-US" });

const ADMIN_PASSWORD = process.env.PM_ADMIN_PASSWORD;
const madeUp = (prefix: string) => `${prefix}${Date.now().toString(36)}`;

test("members who aren't admins can't open the list", async ({ page }) => {
  await signIn(page, "retro_fan", "postmodem-demo");
  expect((await page.goto("/admin/censor"))?.status()).toBe(403);
});

test.describe("as the administrator", () => {
  test.skip(!ADMIN_PASSWORD, "needs PM_ADMIN_PASSWORD (CI sets the demo Admin's password)");

  async function addWord(page: Page, word: string, replacement: string) {
    const create = page.locator("form[action='?/create']");
    await create.getByLabel("Word", { exact: true }).fill(word);
    await create.getByLabel("Replacement").fill(replacement);
    await create.getByRole("button", { name: "Create" }).click();
  }
  const deleteWord = async (page: Page, word: string) => {
    await page.goto("/admin/censor");
    await page.getByRole("button", { name: `Delete: ${word}`, exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("Saved.");
  };

  test("a word is replaced where it is shown, kept as written, and back once deleted", async ({ page }) => {
    test.slow(); // two settings refreshes
    const word = madeUp("zorp");
    await signIn(page, "Admin", ADMIN_PASSWORD!);

    await page.goto("/posting.php?mode=newtopic&f=6");
    await page.getByLabel("Topic title").fill(`A ${word} topic`);
    await page.getByLabel("Message").fill(`[b]${word.toUpperCase()}ish[/b] text, ${word}.`);
    await page.getByRole("button", { name: "Post", exact: true }).click();
    const post = page.locator("article.post").first();
    // Rendered and cached before the word is listed: the list must reach cached posts.
    await expect(post).toContainText(`${word.toUpperCase()}ish text, ${word}.`);
    const topic = page.url();

    await page.goto("/admin/censor");
    await addWord(page, `${word}*`, "[i]beep[/i]");
    await expect(page.getByRole("status")).toHaveText("Saved.");
    await waitForRefresh(page);

    await page.goto(topic);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("A [i]beep[/i] topic");
    await expect(page).toHaveTitle(/A \[i\]beep\[\/i\] topic/);
    await expect(post.locator(".post-body strong")).toHaveText("[i]beep[/i]");
    await expect(post.locator(".post-body")).toContainText("text, [i]beep[/i].");
    // Not in the description or the structured data either; only the topic's own address may have it.
    const head = await page.locator("meta[name=description]").getAttribute("content");
    expect(head).not.toContain(word);

    await page.goto(`/search.php?search_keywords=${word}`);
    await expect(page.locator("main")).toContainText("A [i]beep[/i] topic");
    await expect(page.locator("main")).not.toContainText(word);

    // The author's form has the original.
    await page.goto(topic);
    await post.getByRole("link", { name: "Edit" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Edit post");
    await expect(page.getByLabel("Topic title")).toHaveValue(`A ${word} topic`);
    await expect(page.getByLabel("Message")).toHaveValue(new RegExp(word));
    // A quote copies what readers see.
    await page.goto(topic);
    await post.getByRole("link", { name: "Quote" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Reply");
    await expect(page.getByLabel("Message")).toHaveValue(/\[b\]\[i\]beep\[\/i\]\[\/b\] text/);

    await deleteWord(page, `${word}*`);
    await waitForRefresh(page);
    await page.goto(topic);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`A ${word} topic`);
    await expect(post).toContainText(`${word.toUpperCase()}ish text, ${word}.`);
  });

  test.describe("without JavaScript", () => {
    test.use({ javaScriptEnabled: false });

    test("words are added, refused, changed and deleted", async ({ page }) => {
      const word = madeUp("blarg");
      await signIn(page, "Admin", ADMIN_PASSWORD!);
      await page.goto("/admin");
      await page.getByRole("link", { name: "Word censor" }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Word censor");

      // A lone * would censor every word; what was typed stays in the form.
      const create = page.locator("form[action='?/create']");
      await addWord(page, "*", "oops");
      await expect(create.getByRole("alert")).toContainText("at least one letter or digit");
      await expect(create.getByLabel("Replacement")).toHaveValue("oops");

      await addWord(page, word, "beep");
      await expect(page.getByRole("status")).toHaveText("Saved.");
      await addWord(page, word.toUpperCase(), "boop");
      await expect(create.getByRole("alert")).toHaveText("This word is already on the list.");

      const entry = page.getByRole("region", { name: word, exact: true });
      await entry.getByText("Edit", { exact: true }).click();
      await entry.getByLabel("Replacement").fill("boop");
      await entry.getByRole("button", { name: "Save" }).click();
      await expect(page.getByRole("status")).toHaveText("Saved.");
      await expect(entry.getByRole("heading")).toHaveText(`${word} → boop`);

      await deleteWord(page, word);
      await expect(entry).toHaveCount(0);
    });
  });

  test("the page has no accessibility violations", async ({ page }) => {
    const word = madeUp("quux");
    await signIn(page, "Admin", ADMIN_PASSWORD!);
    await page.goto("/admin/censor");
    await addWord(page, word, "beep");
    await expect(page.getByRole("status")).toHaveText("Saved.");
    // A fresh load for axe after lookups by name: see expectNoAxeViolations.
    await page.goto("/admin/censor");
    await expectNoAxeViolations(page);
    await deleteWord(page, word);
  });
});
