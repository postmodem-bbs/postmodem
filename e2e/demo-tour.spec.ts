// SPDX-License-Identifier: AGPL-3.0-or-later
// The demo board's feature tour (#163): each visible feature has something to look at. Runs on a
// board set up with `postmodem demo` (PM_DEMO=1). When a feature lands with new demo content,
// a check for it goes here (CONTRIBUTING.md, "Demo board").
import { expect, type Page, test } from "@playwright/test";
import {
  ESSENTIALS,
  expectNoAxeViolations,
  guardCsp,
  openDemoSignIn,
  signIn,
  waitForRefresh,
} from "./helpers.ts";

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
  await expect(page.getByText(/16 more as files to download/)).toBeVisible();
});

test("the English corner has a poll to vote in, marked in the topic list (#137)", async ({ page }) => {
  // Looks only: voting would change the shared board for the next run (polls.spec.ts votes).
  await signInAs(page, "Admin");
  await page.goto("/");
  await page.getByRole("link", { name: "English corner", exact: true }).click();
  const row = page.getByRole("row", { name: /Polls: vote, or start your own/ });
  await expect(row.locator(".badge", { hasText: "Poll" })).toBeVisible();
  await row.getByRole("link", { name: "Polls: vote, or start your own", exact: true }).click();
  const poll = page.locator(".panel.poll");
  await expect(poll.getByRole("heading", { level: 2 })).toHaveText("Where should we meet next?");
  await expect(poll.getByRole("radio", { name: "Łódź" })).toBeVisible();
  await expect(poll.getByRole("button", { name: "Vote" })).toBeVisible();
  await expect(poll.getByText("View results")).toBeVisible();
  await expectNoAxeViolations(page);
});

test("Kasia has voted in the meetup poll and sees its results", async ({ page }) => {
  await signInAs(page, "Kasia");
  await openTopic(page, "English corner", "Polls: vote, or start your own");
  const poll = page.locator(".panel.poll");
  await expect(poll.getByText("You have voted in this poll.")).toBeVisible();
  await expect(poll.getByRole("row", { name: /Łódź/ })).toContainText("33%");
  await expect(poll.getByRole("radio")).toHaveCount(0);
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

test("Kasia's conversations: one Tom hasn't read, the board's, and one in the archive (#149)", async ({
  page,
}) => {
  await signInAs(page, "Kasia");
  await page.goto("/privmsg.php");
  await expect(page.locator("tr", { hasText: "Amiga 500 parts" })).toContainText("not read yet");
  await page.getByRole("link", { name: "Amiga 500 parts" }).click();
  await expect(page.locator(".pm-message")).toHaveCount(2);
  await expect(page.getByRole("link", { name: "Edit" })).toBeVisible();
  await expectNoAxeViolations(page);
  await page.goto("/privmsg.php");
  await page.getByRole("link", { name: "Twoje zgłoszenie zostało rozpatrzone" }).click();
  await expect(page.getByText("The board wrote this message. It can't be answered.")).toBeVisible();
  await page.goto("/privmsg.php?folder=savebox");
  await expect(page.locator("tr", { hasText: "Zlot w Krakowie" })).toContainText("Ola");
});

test("Admin's board settings have the signature switch and limit", async ({ page }) => {
  await signInAs(page, "Admin");
  await page.goto("/admin/settings");
  const group = page.locator("fieldset", { has: page.locator("legend", { hasText: "Signatures" }) });
  await expect(group.getByRole("checkbox", { name: /Members may have a signature/ })).toBeChecked();
  await expect(group.getByLabel(/Longest signature, in characters/)).toBeVisible();
});

test("Admin's extension list leads to a package's settings (#126)", async ({ page }) => {
  test.skip(!ESSENTIALS, "revisions is a package (essentials profile)");
  await signInAs(page, "Admin");
  await page.goto("/admin/packages");
  await page.getByRole("link", { name: "Settings: Revisions" }).click();
  await expect(page.getByLabel("Days to keep earlier versions of posts")).toBeVisible();
  await expect(page.getByLabel("Members can see the earlier versions of their own posts")).toBeChecked();
  await expectNoAxeViolations(page);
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
    await expect(other.locator(".stats")).not.toContainText("Mika");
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

test("a required field: asked at registration and of members who haven't filled it in (#150)", async ({
  page,
  browser,
  baseURL,
}) => {
  // Here and not in the main suite, whose specs register accounts while this runs.
  const setRequired = async (on: boolean) => {
    await page.goto("/admin/fields");
    const section = page.getByRole("region", { name: "Pierwszy komputer" });
    await section.getByText("Edit", { exact: true }).click();
    await section.getByLabel("Required", { exact: true }).setChecked(on);
    await section.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("status")).toHaveText("Saved.");
    await waitForRefresh(page);
  };
  await signInAs(page, "Admin");
  await setRequired(true);
  const guest = await browser.newContext({ baseURL, locale: "en-US" });
  try {
    const register = await guest.newPage();
    await register.goto("/register");
    await expect(register.getByLabel("Pierwszy komputer")).toHaveAttribute("required", "");
    await expect(register.getByText("(required)")).toBeVisible();

    // Ola hasn't said: every page asks, until she does.
    const ola = await guest.newPage();
    await openDemoSignIn(ola);
    await ola.getByRole("button", { name: "Sign in as Ola", exact: true }).click();
    const reminder = ola.locator(".fields-reminder");
    await expect(reminder).toContainText("The board asks every member for this: Pierwszy komputer.");
    await expectNoAxeViolations(ola);
    await reminder.getByRole("link", { name: "Fill in your profile" }).click();
    const profile = ola.locator("form[action='?/profile']");
    await profile.getByRole("button", { name: "Save" }).click();
    await expect(profile.getByText("Fill this in.")).toBeVisible();
    await profile.getByLabel("Pierwszy komputer").selectOption("Amiga 500");
    await profile.getByRole("button", { name: "Save" }).click();
    await expect(ola.getByRole("status").first()).toHaveText("Saved.");
    await expect(ola.locator(".fields-reminder")).toHaveCount(0);
  } finally {
    await guest.close();
    await setRequired(false);
  }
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

test("the FAQ and the BBCode guide are linked from the header, a topic and the editor", async ({ page }) => {
  await openTopic(page, "English corner", "Where do I find the FAQ?");
  await expect(page.locator("article.post").nth(1).locator("li")).toHaveCount(2);

  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "FAQ" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Frequently asked questions");
  await expect(page.getByRole("heading", { level: 2, name: "Do I need an account?" })).toBeVisible();
  await expectNoAxeViolations(page);

  await page.getByRole("link", { name: "BBCode guide" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("BBCode guide");
  await expect(page.locator("#tag-list li")).toHaveCount(3);
  await expectNoAxeViolations(page);

  await signInAs(page, "Kasia");
  await openTopic(page, "English corner", "Where do I find the FAQ?");
  await page.getByRole("link", { name: "Reply", exact: true }).first().click();
  await expect(page.getByRole("link", { name: "BBCode guide (opens in a new tab)" })).toHaveAttribute(
    "href",
    "/faq/bbcode",
  );
});

test("forum and topic pages end with a jump-to-forum box, the tour's forums in their own group", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("link", { name: "English corner", exact: true }).click();
  const box = page.getByRole("combobox", { name: "Jump to" });
  await expect(box.locator("option:checked")).toHaveText("English corner");
  await expect(box.locator("optgroup[label='Pokaz funkcji · Feature tour'] option")).toHaveText([
    "Przedstaw się · Introductions",
    "English corner",
    "Moderacja na pokaz · Moderation",
    "Ogłoszenia drobne · Classifieds",
  ]);
  await box.selectOption({ label: "Przedstaw się · Introductions" });
  await page.getByRole("button", { name: "Go", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Przedstaw się · Introductions");
});

test("the member list sorts by profile fields and lists the top posters (#144)", async ({ page }) => {
  await page.goto("/memberlist.php");
  await page.getByRole("columnheader", { name: "Pierwszy komputer" }).getByRole("link").click();
  await expect(page.getByRole("columnheader", { name: "Pierwszy komputer" })).toHaveAttribute(
    "aria-sort",
    "ascending",
  );
  // Kasia's Commodore 64 before Tom's ZX Spectrum. Only those two: the required-field test may
  // have given Ola an Amiga 500, which sorts before both.
  const names = page.locator("tbody th[scope=row]").filter({ hasText: /^\s*(Kasia|Tom)\s*$/ });
  await expect(names).toHaveText(["Kasia", "Tom"]);
  await page.getByRole("link", { name: "Top posters" }).click();
  await expect(page.getByRole("table").locator("caption")).toContainText("with the most posts");
  await expect(page.getByRole("columnheader", { name: "Posts" })).toHaveAttribute("aria-sort", "descending");
  await expectNoAxeViolations(page);
});

test("mentions link to the members' profiles (#40)", async ({ page }) => {
  await openTopic(page, "English corner", "Mention someone by name");
  await expect(page.getByRole("link", { name: "@Kasia", exact: true })).toBeVisible();
  await expect(page.getByText("pick the name from the list")).toBeVisible();
  await page.getByRole("link", { name: "@Łukasz Żółć", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Łukasz Żółć");
});

test("the word censor: Tom's word is shown as asterisks, and search still finds it (#138)", async ({
  page,
}) => {
  await openTopic(page, "English corner", "Oh ****, my floppy drive died");
  await expect(page.locator("article.post").first().locator(".post-body")).toContainText(
    "It just clicks. ****!",
  );
  await expect(page.locator("main")).not.toContainText(/fiddlestick/i);

  await page.goto("/search.php?search_keywords=fiddlesticks");
  await expect(page.locator("main")).toContainText("Oh ****, my floppy drive died");

  await signInAs(page, "Admin");
  await page.goto("/admin/censor");
  await expect(page.getByRole("heading", { name: "fiddlestick* → ****" })).toBeVisible();
  await page.reload();
  await expectNoAxeViolations(page);
});

test("smilies: in posts, under the message box, and all of them on their page (#139)", async ({ page }) => {
  await signInAs(page, "Kasia");
  await openTopic(page, "English corner", "All the smilies we have");
  await expect(page.locator("article.post").first().locator(".post-body img.smiley")).toHaveCount(4);
  await page.getByRole("link", { name: "Reply" }).first().click();
  await expect(page.getByRole("toolbar", { name: "Smilies" }).getByRole("button")).toHaveCount(21);
  await page.goto("/smilies");
  await expect(page.locator("tbody tr").filter({ hasText: ":mrgreen:" })).toBeVisible();
  await expectNoAxeViolations(page);
});

test("the one editor: lists and colours in a post, the buttons in quick reply (#228)", async ({ page }) => {
  await signInAs(page, "Kasia");
  await openTopic(page, "English corner", "New buttons over the message box");
  const post = page.locator("article.post").first();
  await expect(post.locator("ol.bb-list > li")).toHaveCount(3);
  await expect(post.locator(".bb-color-indigo .bb-size-l")).toHaveText("proud");
  const box = page.locator(".slot-quick-reply");
  await expect(box.getByRole("toolbar", { name: "Formatting" })).toBeVisible();
  await expectNoAxeViolations(page);
});

test("per-post options and the topic review (#140)", async ({ page }) => {
  await signInAs(page, "Kasia");
  await openTopic(page, "English corner", "How do I show BBCode without it turning into something?");
  const post = page.locator("article.post").nth(1);
  await expect(post.locator(".post-body")).toContainText("Tick [b]Disable BBCode in this post[/b]");
  await expect(post.locator("img.smiley, .post-signature")).toHaveCount(0);
  await page.getByRole("link", { name: "Reply" }).first().click();
  await expect(page.getByLabel("Disable BBCode in this post")).toBeVisible();
  await expect(page.getByRole("region", { name: "Topic review" }).getByRole("article")).toHaveCount(3);
  await expectNoAxeViolations(page);
});

test("groups: one of each kind, and a request Kasia can answer (#141)", async ({ page }) => {
  await page.goto("/groupcp.php");
  await expect(page.getByRole("link", { name: "Klub 8-bit · 8-bit club" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Organizatorzy zlotu/ })).toHaveCount(0);
  await signInAs(page, "Kasia");
  await page.goto("/groupcp.php");
  await expect(page.getByRole("link", { name: /Organizatorzy zlotu/ })).toBeVisible();
  await expectNoAxeViolations(page);
  await page.getByRole("link", { name: "Tłumacze · Translators" }).click();
  await expect(page.getByRole("button", { name: "Accept Tom" })).toBeVisible();
  await expectNoAxeViolations(page);
});

test("who's online: the record, where Tom is, and Mika counted but not named (#142)", async ({
  page: guest,
  browser,
}) => {
  test.setTimeout(60_000);
  const [tom, mika] = [
    await browser.newContext({ locale: "en-US" }),
    await browser.newContext({ locale: "en-US" }),
  ];
  try {
    await signIn(await mika.newPage(), "Mika", "postmodem-demo");
    const reader = await tom.newPage();
    // Tom: no other test here signs in as him, so his last page is this one.
    await signIn(reader, "Tom", "postmodem-demo");
    await openTopic(reader, "English corner", "All the smilies we have");

    await guest.goto("/");
    const stats = guest.locator(".stats");
    await expect(stats.locator(".online-record")).toContainText("Most users ever online: 137");
    await expect(stats.locator(".online-counts")).toContainText(/[1-9]\d* hidden/);
    await expect(stats).not.toContainText("Mika");
    await expectNoAxeViolations(guest);

    await guest.getByRole("link", { name: "See where everyone is" }).click();
    await expect(guest.getByRole("heading", { level: 1 })).toHaveText("Who is online");
    const row = guest.getByRole("row", { name: /Tom/ });
    await expect(async () => {
      await guest.reload();
      await expect(row.getByRole("cell").last().getByRole("link")).toHaveText("All the smilies we have", {
        timeout: 1_000,
      });
    }).toPass({ timeout: 30_000 });
    await expect(guest.locator("main")).not.toContainText("Mika");
    await expectNoAxeViolations(guest);
  } finally {
    await tom.close();
    await mika.close();
  }
});

test("registration asks for the minimum age, a board setting (#192)", async ({ page }) => {
  await page.goto("/register");
  await expect(page.getByRole("checkbox", { name: "I am at least 16 years old" })).not.toBeChecked();
  await expectNoAxeViolations(page);
  await signInAs(page, "Admin");
  await page.goto("/admin/settings");
  const age = page.getByLabel("Minimum age, confirmed at registration");
  await expect(age).toHaveValue("16");
  await expect(age.locator("option")).toHaveText(["Off", "13 years", "16 years", "18 years"]);
  await expect(age).toHaveAccessibleDescription(/doesn't lock out existing members/);
  await expectNoAxeViolations(page);
});

test("the search shortcuts: a topic without an answer, new to Kasia (#143)", async ({ page }) => {
  const title = "Nobody has answered this yet";
  await page.goto("/");
  await page.getByRole("link", { name: "Unanswered topics" }).click();
  await expect(page.getByRole("row", { name: title })).toContainText("English corner");
  await signInAs(page, "Kasia");
  await page.goto("/");
  await page.getByRole("link", { name: "New posts since your last visit" }).click();
  await expect(page.getByRole("link", { name: title })).toBeVisible();
  await expectNoAxeViolations(page);
});

test("the classifieds: a sticky, old ads, and what 14 days of pruning would take (#145)", async ({
  page,
}) => {
  // Looks only: pruning.spec.ts prunes, and may have taken the oldest ad.
  await signInAs(page, "Admin");
  await page.goto("/");
  await page.getByRole("link", { name: "Ogłoszenia drobne · Classifieds", exact: true }).click();
  await expect(page.getByRole("link", { name: "Zasady ogłoszeń · Read before you post" })).toBeVisible();
  await page.goto("/admin/forums");
  const row = page.locator(".admin-tree > li", {
    has: page.locator("summary strong", { hasText: "Ogłoszenia drobne · Classifieds" }),
  });
  await row.locator("summary").click();
  await row.getByRole("link", { name: "Pruning", exact: true }).click();
  await expect(page.getByText("Automatic pruning is off.")).toBeVisible();
  await page.getByRole("button", { name: "Show what would go" }).click();
  await expect(page.getByRole("link", { name: "Oddam monitor CRT" })).toBeVisible();
  await expect(page.locator(".prune-list")).not.toContainText(/Zasady|Kupię joystick/);
  await expectNoAxeViolations(page);
});
