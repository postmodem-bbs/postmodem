// SPDX-License-Identifier: AGPL-3.0-or-later
// The FAQ and the BBCode guide (#148, ADR 0029). Specs run in parallel on one board, so the
// editor test adds and removes an entry of its own and leaves the built-in ones alone.
import { expect, type Page, test } from "@playwright/test";
import { expectNoAxeViolations, guardCsp, signIn, waitForRefresh } from "./helpers.ts";

guardCsp();
test.use({ locale: "en-US" });

const ADMIN_PASSWORD = process.env.PM_ADMIN_PASSWORD;

test("the FAQ lists its questions, each linking to its answer", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "FAQ" }).click();
  await expect(page).toHaveURL(/\/faq$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Frequently asked questions");
  const index = page.getByRole("navigation", { name: "Questions" });
  await index.getByRole("link", { name: "How do I format my posts?" }).click();
  await expect(page).toHaveURL(/\/faq#formatting$/);
  await expect(page.getByRole("region", { name: "How do I format my posts?" })).toContainText("BBCode");
  // Answers are rendered as posts are: [i]…[/i] is emphasis, not text.
  await expect(page.getByRole("region", { name: "I can't sign in. What now?" }).locator("em")).toHaveText(
    "Forgot your password?",
  );
  // A fresh load for axe after lookups by name: see expectNoAxeViolations.
  await page.reload();
  await expectNoAxeViolations(page);
});

test("built-in questions follow the reader's language", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, locale: "pl-PL" });
  try {
    const page = await context.newPage();
    await page.goto("/faq");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Często zadawane pytania");
    await expect(page.getByRole("heading", { level: 2, name: "Czy potrzebuję konta?" })).toBeVisible();
  } finally {
    await context.close();
  }
});

test("the BBCode guide shows every tag rendered by the board", async ({ page }) => {
  await page.goto("/faq/bbcode");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("BBCode guide");
  const bold = page.getByRole("region", { name: "[b]" });
  await expect(bold.locator("pre")).toHaveText("[b]bold text[/b]");
  await expect(bold.locator(".post-body strong")).toHaveText("bold text");
  await expect(page.getByRole("region", { name: "[quote]" }).locator(".post-body blockquote")).toBeVisible();
  // [you] is the reader: a guest here.
  await expect(page.getByRole("region", { name: "[you]" }).locator(".post-body")).toHaveText("Hello, guest!");
  // A fresh load for axe after lookups by name: see expectNoAxeViolations.
  await page.reload();
  await expectNoAxeViolations(page);
});

test("phpBB2's faq.php links still work", async ({ page }) => {
  await page.goto("/faq.php");
  await expect(page).toHaveURL(/\/faq$/);
  await page.goto("/faq.php?mode=bbcode");
  await expect(page).toHaveURL(/\/faq\/bbcode$/);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the FAQ and the guide work", async ({ page }) => {
    await page.goto("/faq");
    await page.getByRole("link", { name: "BBCode guide" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("BBCode guide");
  });
});

test("members who aren't admins can't open the editor", async ({ page }) => {
  await signIn(page, "retro_fan", "postmodem-demo");
  await page.goto("/faq");
  await expect(page.getByRole("link", { name: "Edit the FAQ" })).toHaveCount(0);
  expect((await page.goto("/admin/faq"))?.status()).toBe(403);
});

test.describe("as the administrator", () => {
  test.skip(!ADMIN_PASSWORD, "needs PM_ADMIN_PASSWORD (CI sets the demo Admin's password)");

  const ownEntry = (page: Page, question: string) =>
    page.getByRole("region", { name: question, exact: true });

  test("adds, edits, moves and deletes a question of the board's own", async ({ page }) => {
    const question = `Where do we meet? ${Date.now().toString(36)}`;
    await signIn(page, "Admin", ADMIN_PASSWORD!);
    await page.goto("/faq");
    await page.getByRole("link", { name: "Edit the FAQ" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("FAQ");

    // Blank answers are refused, and what was typed stays in the form.
    const create = page.locator("form[action='?/create']");
    await create.getByLabel("Question").fill(question);
    await create.getByLabel("Answer").fill("   ");
    await create.getByRole("button", { name: "Create" }).click();
    await expect(create.getByRole("alert")).toHaveText("Write an answer, up to 10,000 characters.");
    await expect(create.getByLabel("Question")).toHaveValue(question);

    await create.getByLabel("Answer").fill("[b]Fridays[/b] at the club.");
    await create.getByRole("button", { name: "Create" }).click();
    await expect(page.getByRole("status")).toHaveText("Saved.");
    await expectNoAxeViolations(page);

    const entry = ownEntry(page, question);
    await entry.getByText("Edit", { exact: true }).click();
    await entry.getByLabel("Answer").fill("[b]Saturdays[/b] at the club.");
    await entry.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("status")).toHaveText("Saved.");

    await page.getByRole("button", { name: `Move up: ${question}` }).click();
    await expect(page.getByRole("status")).toHaveText("Saved.");
    await expect(page.getByRole("button", { name: `Move down: ${question}` })).toBeVisible();
    await waitForRefresh(page);

    await page.goto("/faq");
    const shown = page.getByRole("region", { name: question });
    await expect(shown.locator("strong")).toHaveText("Saturdays");
    await page.getByRole("navigation", { name: "Questions" }).getByRole("link", { name: question }).click();
    await expect(shown).toBeInViewport();

    await page.goto("/admin/faq");
    await page.getByRole("button", { name: `Delete: ${question}` }).click();
    await expect(page.getByRole("status")).toHaveText("Saved.");
    await expect(ownEntry(page, question)).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Do I need an account?" })).toBeVisible();
  });
});
