// SPDX-License-Identifier: AGPL-3.0-or-later
// The demo board's feature tour (#163): each visible feature has something to look at. Runs on a
// board set up with `postmodem demo` (PM_DEMO=1). When a feature lands with new demo content,
// a check for it goes here (CONTRIBUTING.md, "Demo board").
import { expect, type Page, test } from "@playwright/test";
import { ESSENTIALS, expectNoAxeViolations, guardCsp, openDemoSignIn, signIn } from "./helpers.ts";

guardCsp();
test.use({ locale: "en-US" });
test.skip(process.env.PM_DEMO !== "1", "needs a demo board (postmodem demo) and PM_DEMO=1");

async function signInAs(page: Page, name: string) {
  await openDemoSignIn(page);
  await page.getByRole("button", { name: `Sign in as ${name}`, exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function openTopic(page: Page, forum: string, topic: string) {
  await page.goto("/");
  await page.getByRole("link", { name: forum, exact: true }).click();
  await page.getByRole("link", { name: topic, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(topic);
}

test("the index has the feature tour", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 2, name: "Pokaz funkcji · Feature tour" })).toBeVisible();
  for (const forum of ["Przedstaw się · Introductions", "English corner", "Moderacja na pokaz · Moderation"])
    await expect(page.getByRole("link", { name: forum, exact: true })).toBeVisible();
});

test("introductions show avatars, signatures and a special rank", async ({ page }) => {
  await openTopic(page, "Przedstaw się · Introductions", "Cześć, jestem Kasia!");
  const kasia = page.locator("article.post").first();
  await expect(kasia.locator(".author-name")).toHaveText("Kasia");
  await expect(kasia.locator("img.avatar")).toBeVisible();
  expect(
    await kasia.locator("img.avatar").evaluate((img: HTMLImageElement) => img.naturalWidth),
  ).toBeGreaterThan(0);
  await expect(kasia.locator(".rank")).toContainText("Weteranka forum");
  await expect(kasia).toContainText("Kasia z Gdańska");
  // Mika's avatar comes from the gallery.
  await expect(
    page.locator("article.post", { hasText: "Hello from Ōsaka" }).locator("img.avatar"),
  ).toBeVisible();
  // Admin has none: the grey silhouette stands in.
  await expect(page.locator("article.post", { hasText: "Witamy!" }).locator("img.avatar")).toHaveAttribute(
    "src",
    "/images/no-avatar.png",
  );
  await expectNoAxeViolations(page);
});

test("the English corner has a poll", async ({ page }) => {
  await openTopic(page, "English corner", "Which theme do you browse in?");
  await expect(page.getByText("Your favourite theme?")).toBeVisible();
  await expect(page.getByText(/Classic stays available as the fallback/)).toBeVisible();
});

test("a locked topic says so", async ({ page }) => {
  await openTopic(page, "Moderacja na pokaz · Moderation", "Ten temat jest zamknięty · This topic is locked");
  await expect(page.locator(".badge", { hasText: "Locked" })).toBeVisible();
});

test("Admin has an unread message and an open report", async ({ page }) => {
  await signInAs(page, "Admin");
  const header = page.locator(".site-header");
  await expect(header.getByRole("link", { name: /Messages/ }).locator(".count")).toBeVisible();
  if (!ESSENTIALS) return; // reports are a package (essentials profile)
  await header.getByRole("link", { name: /Reports/ }).click();
  await expect(page.locator(".report-queue li", { hasText: "Spam: reklama zegarków." })).toBeVisible();
});

test("Admin's board settings have the signature switch and limit", async ({ page }) => {
  await signInAs(page, "Admin");
  await page.goto("/admin/settings");
  const group = page.locator("fieldset", { has: page.locator("legend", { hasText: "Signatures" }) });
  await expect(group.getByRole("checkbox", { name: /Members may have a signature/ })).toBeChecked();
  await expect(group.getByLabel(/Longest signature, in characters/)).toBeVisible();
});

test("Kasia's profile is filled in", async ({ page }) => {
  await signInAs(page, "Kasia");
  await page.goto("/memberlist.php");
  await page.getByRole("link", { name: "Kasia", exact: true }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Profile of Kasia");
  await expect(page.locator("main")).toContainText("Gdańsk");
  await expect(page.locator("main")).toContainText("Weteranka forum");
  const card = page.locator(".profile-card");
  await expect(card.getByRole("img", { name: "Avatar of Kasia" })).toBeVisible();
  // Signed in as Kasia, so she is on the board now.
  await expect(card).toContainText("Online now");
  await expect(page.locator(".profile-facts")).toContainText(/% of all posts, [\d.]+ a day/);
  await expectNoAxeViolations(page);
});

test("Mika hides her online status (#134)", async ({ page, browser }) => {
  // Not one of the sign-in page's one-click accounts: the demo password, as every demo account.
  await signIn(page, "Mika", "postmodem-demo");
  await page.goto("/account");
  await expect(page.getByRole("checkbox", { name: /Hide my online status/ })).toBeChecked();
  await page.goto("/memberlist.php");
  await page.getByRole("link", { name: "Mika", exact: true }).first().click();
  await expect(page.locator(".profile-card")).toContainText("Online now, hidden from other members");
  await expectNoAxeViolations(page);
  // Signed in, but a guest doesn't see her in who's online or on her profile.
  const guest = await browser.newContext({ locale: "en-US" });
  try {
    const other = await guest.newPage();
    await other.goto("/");
    await expect(other.locator("p.online")).not.toContainText("Mika");
    await other.goto(page.url());
    await expect(other.locator(".profile-card")).not.toContainText("Online now");
  } finally {
    await guest.close();
  }
});

test("a member without an avatar gets the silhouette on the profile", async ({ page }) => {
  await page.goto("/memberlist.php");
  await page.getByRole("link", { name: "Admin", exact: true }).first().click();
  const avatar = page.locator(".profile-card img.avatar");
  await expect(avatar).toHaveAttribute("src", "/images/no-avatar.png");
  await expect(avatar).toHaveAttribute("alt", "");
  expect(await avatar.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
});

test("the banned member can't sign in", async ({ page }) => {
  await page.goto("/login.php");
  await page.getByLabel("Username or e-mail address").fill("tanie_zegarki_24");
  await page.getByLabel("Password").fill("postmodem-demo");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("You have been banned from this board.");
});

test("a member switched off by Admin can't sign in, and Admin can edit them (#136)", async ({ page }) => {
  await page.goto("/login.php");
  await page.getByLabel("Username or e-mail address").fill("uspiony_czlonek");
  await page.getByLabel("Password").fill("postmodem-demo");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("This account can’t sign in right now.");
  await signInAs(page, "Admin");
  await page.goto("/admin/users?q=uspiony_czlonek");
  await page.getByRole("link", { name: "Edit uspiony_czlonek" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Edit member: uspiony_czlonek");
  await expect(page.getByText("Status: switched off by an admin.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Switch the account back on" })).toBeVisible();
  await expect(page.getByLabel("From", { exact: true })).toHaveValue("Kraków");
  await expectNoAxeViolations(page);
});

test("the board's own profile fields: a birthday, a choice on the author card, the builder (#150)", async ({
  page,
}) => {
  // Kasia shows her whole birthday, Tom only the day: the year (his age) stays his.
  await signInAs(page, "retro_fan");
  await page.goto("/memberlist.php");
  await expect(page.getByRole("columnheader", { name: "From" })).toBeVisible();
  await page.getByRole("link", { name: "Kasia", exact: true }).first().click();
  const facts = page.locator("main dl").first();
  await expect(facts).toContainText("Urodziny");
  await expect(facts).toContainText(/March 12, 1987 \(age \d+\)/);
  await expect(facts).toContainText("Pierwszy komputer");
  await page.goto("/memberlist.php");
  await page.getByRole("link", { name: "Tom", exact: true }).first().click();
  await expect(page.locator("main dl").first()).toContainText("November 2");
  await expect(page.locator("main dl").first()).not.toContainText("1979");

  await openTopic(page, "Przedstaw się · Introductions", "Cześć, jestem Kasia!");
  await expect(page.locator("article.post").first().locator(".author-facts")).toContainText("Commodore 64");

  // A member's own form: the birthday is a day and a month list and a year.
  await page.goto("/account");
  await expect(page.getByRole("group", { name: "Urodziny" })).toBeVisible();
  await expect(page.getByLabel("Pierwszy komputer")).toBeVisible();

  await page.context().clearCookies();
  await signInAs(page, "Admin");
  await page.goto("/admin/fields");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Profile fields");
  for (const name of ["From", "Website", "Urodziny", "Pierwszy komputer"])
    await expect(page.getByRole("region", { name })).toBeVisible();
  await expectNoAxeViolations(page);
});

test("the footer links to the release notes, and the demo board has a thread per version", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("contentinfo").getByRole("link", { name: "Release notes" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Release notes");
  const first = page.locator("#v0\\.1\\.0");
  await expect(first.getByRole("heading", { level: 2 })).toContainText("0.1.0");
  await expect(first.getByRole("heading", { level: 3, name: "Added" })).toBeVisible();
  await expectNoAxeViolations(page);

  await openTopic(page, "Informacje o wydaniach · Release notes", "Postmodem 0.1.0 (2026-11-19)");
  const post = page.locator(".post").first();
  await expect(post).toContainText("Postmodem");
  await expect(post).toContainText("Added");
});

test.describe("extension management without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("lists built-in extensions and protects Classic", async ({ page }) => {
    await signIn(page, "admin", "postmodem-demo");
    await page.goto("/admin/packages");
    const classic = page.getByRole("row", { name: /^Classic/ });
    await expect(classic).toContainText("Enabled");
    await expect(classic.getByRole("button")).toHaveCount(0);
    await expect(
      page.getByRole("row", { name: /^Modern/ }).getByRole("button", { name: "Disable" }),
    ).toBeVisible();
  });
});
