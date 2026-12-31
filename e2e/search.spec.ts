// SPDX-License-Identifier: AGPL-3.0-or-later
// Search and the member list (M2 slice 6). "Spotykamy się w sobotę!" is in the members-only
// forum "Strefa użytkowników": guests must not find it, members must (accents ignored).
// The board runs with core.search.perMinute = 0: every e2e search comes from one IP.
import { expect, test } from "@playwright/test";
import { expectNoAxeViolations, guardCsp, signIn } from "./helpers.ts";

guardCsp();
test.use({ locale: "en-US" });

test("search finds posts by word prefix, author and forum, never in hidden forums", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Search" })
    .click();
  await page.getByLabel("Words to find").fill("sensibl");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByRole("status")).toHaveText("One post found.");
  await expect(
    page.locator(".search-results").getByRole("link", { name: "Najlepsza gra na Amigę?" }),
  ).toBeVisible();
  await expectNoAxeViolations(page);

  // retro_fan wrote "Sensible Soccer"; Łukasz only quoted it (quotes aren't indexed).
  await page.goto("/search.php?search_keywords=sensible&search_author=retro_fan");
  await expect(page.getByRole("status")).toHaveText("One post found.");
  await page.goto("/search.php?search_keywords=sensible&search_author=Ola");
  await expect(page.getByRole("status")).toHaveText("Nothing found.");
  await page.goto("/search.php?search_keywords=sensible&search_author=nobody-at-all");
  await expect(page.getByRole("alert")).toHaveText("There's no member with that name.");
  await page.goto("/search.php?search_keywords=a");
  await expect(page.getByRole("alert")).toHaveText("Enter a word of two or more letters, or an author.");

  await page.goto("/search.php?search_keywords=sobote");
  await expect(page.getByRole("status")).toHaveText("Nothing found.");
  await signIn(page, "Łukasz Żółć", "postmodem-demo");
  await page.goto("/search.php?search_keywords=sobote");
  await expect(
    page.locator(".search-results").getByRole("link", { name: "Tajny zlot użytkowników" }),
  ).toBeVisible();
});

test('a profile\'s "Find all posts" lists them, without any words', async ({ page }) => {
  await page.goto("/profile.php?mode=viewprofile&u=3");
  await page.getByRole("link", { name: "Find all posts by retro_fan" }).click();
  await expect(page.getByRole("status")).toHaveText(/^\d+ posts found\.$/);
  await expect(page.locator(".search-results li").first()).toContainText("retro_fan");
});

test("guests get one shortcut, which never shows a forum they can't read (#143)", async ({ page }) => {
  await page.goto("/");
  const shortcuts = page.getByRole("navigation", { name: "Search shortcuts" });
  await expect(shortcuts.getByRole("link")).toHaveText(["Unanswered topics"]);
  await expectNoAxeViolations(page);
  await shortcuts.getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Unanswered topics");
  await expect(shortcuts.getByRole("link")).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("status")).toHaveText(/^\d+ topics found\.$/);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
  await expectNoAxeViolations(page);

  // "Tajny zlot użytkowników" has no reply either, but is for members only.
  const titles = async () => {
    const all: string[] = [];
    for (let start = 0; ; start += 25) {
      await page.goto(`/search.php?search_id=unanswered&start=${start}`);
      all.push(...(await page.locator("a.topic-title").allTextContents()));
      if (!(await page.locator('a[rel="next"]').count())) return all;
    }
  };
  const guest = await titles();
  expect(guest).toContain("Ulubiony edytor tekstu");
  expect(guest).not.toContain("Tajny zlot użytkowników");
  expect(guest).not.toContain("Najlepsza gra na Amigę?"); // it has a reply
  await signIn(page, "retro_fan", "postmodem-demo");
  const member = await titles();
  expect(member).toContain("Tajny zlot użytkowników");
  expect(member).not.toContain("Zgłoszenia do przejrzenia"); // moderators only
});

test("a member's shortcut asks a guest to sign in, then opens (#143)", async ({ page }) => {
  await page.goto("/search.php?search_id=egosearch");
  await expect(page).toHaveURL(/\/login\.php\?redirect=/);
  await page.getByLabel("Username or e-mail address").fill("retro_fan");
  await page.getByLabel("Password").fill("postmodem-demo");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/search\.php\?search_id=egosearch$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your posts");
  await expect(page.getByRole("link", { name: "Najlepsza gra na Amigę?" })).toBeVisible();

  await page.goto("/");
  const shortcuts = page.getByRole("navigation", { name: "Search shortcuts" });
  await expect(shortcuts.getByRole("link")).toHaveText([
    "New posts since your last visit",
    "Your posts",
    "Unanswered topics",
  ]);
  await shortcuts.getByRole("link", { name: "New posts since your last visit" }).click();
  await expect(page.getByText(/^Counted from .*\d.*\.$/)).toBeVisible();
  await expect(page.getByRole("status")).toBeVisible();
  await expectNoAxeViolations(page);
  await page.getByRole("link", { name: "Search by words or author" }).click();
  await expect(page.getByLabel("Words to find")).toBeVisible();
});

for (const js of [true, false])
  test(`any word, as topics, in a chosen order, page by page${js ? "" : ", without JavaScript"} (#143)`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ locale: "en-US", javaScriptEnabled: js });
    const page = await context.newPage();
    await page.goto("/search.php");
    await expect(page.getByLabel("Words", { exact: true })).toHaveValue("all");
    if (js) await expectNoAxeViolations(page);
    await page.getByLabel("Words to find").fill("sensible refurbished");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByRole("status")).toHaveText("Nothing found.");
    await page.getByLabel("Words", { exact: true }).selectOption("Any word");
    await page.getByLabel("Show results as").selectOption("Topics");
    await page.getByLabel("Sort by").selectOption("Topic title");
    await page.getByLabel("Order").selectOption("Ascending");
    await page.getByLabel("Written").selectOption("Last year");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByRole("status")).toHaveText("2 topics found.");
    await expect(page.locator("a.topic-title")).toHaveText([
      "Najlepsza gra na Amigę?",
      "Which PSU for an old Pentium build?",
    ]);
    await expect(page.getByRole("row", { name: /Which PSU/ })).toContainText("Komputery");
    if (js) await expectNoAxeViolations(page);

    // The next page is of the same search, and the form still says which.
    await page.goto(
      "/search.php?search_keywords=watku&search_terms=any&show_results=topics&search_time=364&sort_by=2&sort_dir=ASC",
    );
    await expect(page.locator("a.topic-title").first()).toHaveText("Wątek numer 1: o grach");
    await expect(page.locator("a.topic-title").nth(1)).toHaveText("Wątek numer 2: o muzyce");
    await page.getByRole("link", { name: "Next" }).first().click();
    await expect(page.locator("a.topic-title").first()).toHaveText("Wątek numer 26: o muzyce");
    await expect(page.getByLabel("Words", { exact: true })).toHaveValue("any");
    await expect(page.getByLabel("Written")).toHaveValue("364");
    await expect(page.getByLabel("Show results as")).toHaveValue("topics");
    await expect(page.getByLabel("Sort by")).toHaveValue("2");
    await expect(page.getByLabel("Order")).toHaveValue("ASC");
    await context.close();
  });

test("the search page in Polish (#143)", async ({ browser }) => {
  const context = await browser.newContext({ locale: "pl-PL" });
  const page = await context.newPage();
  await page.goto("/search.php?search_keywords=sensible&show_results=topics");
  await expect(page.getByRole("status")).toHaveText("Znaleziono jeden temat.");
  await expect(page.getByRole("link", { name: "Tematy bez odpowiedzi" })).toBeVisible();
  await expect(page.getByLabel("Pokaż wyniki jako")).toHaveValue("topics");
  await expect(page.locator("main")).not.toContainText(/search-[a-z]/);
  await context.close();
});

test("the member list sorts by name, join date and posts", async ({ page }) => {
  await page.goto("/memberlist.php");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Members");
  await expect(page.getByRole("link", { name: "Łukasz Żółć" })).toBeVisible();
  await page.getByRole("link", { name: "Posts" }).click();
  await expect(page).toHaveURL(/mode=posts&order=DESC/);
  await expect(page.locator("th[aria-sort='descending']")).toHaveText("Posts");
  await expectNoAxeViolations(page);
});
