// SPDX-License-Identifier: AGPL-3.0-or-later
// Posting (M2 slice 1): new topics, replies, quotes, edits and deletes on phpBB2's
// posting.php, with and without JavaScript. Posts go to "Komputery" (forum 6), which no
// other spec counts. The board runs with core.posting.floodSeconds = 0 and
// core.posting.perHour = 0 (CI sets both after seed-demo): those limits are covered by the
// core's tests, and every browser posting as the same demo users would trip them here.
import { expect, type Page, test } from "@playwright/test";
import { ESSENTIALS, expectNoAxeViolations, guardCsp, signIn } from "./helpers.ts";

guardCsp();
test.use({ locale: "en-US" });

const PASSWORD = "postmodem-demo";
const FORUM = "/viewforum.php?f=6";
const unique = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;

async function newTopic(page: Page, title: string, body: string) {
  await page.goto(FORUM);
  await page.getByRole("link", { name: "New topic" }).first().click();
  await page.getByLabel("Topic title").fill(title);
  await page.getByLabel("Message").fill(body);
  await page.getByRole("button", { name: "Post" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
}

test("guests see no posting buttons and are sent to sign in", async ({ page }) => {
  await page.goto(FORUM);
  await expect(page.getByRole("link", { name: "New topic" })).toHaveCount(0);
  await page.goto("/posting.php?mode=newtopic&f=6");
  await expect(page).toHaveURL(/\/login\.php\?redirect=%2Fposting\.php/);
});

test("a member starts a topic, previews and posts a reply, quotes, edits and deletes", async ({ page }) => {
  await signIn(page, "retro_fan", PASSWORD);
  const title = `Zasilacz AT ${unique()}`;
  await newTopic(page, title, "Szukam [b]zasilacza[/b] do 486 :-)");
  await expect(page.locator("article.post strong", { hasText: "zasilacza" })).toBeVisible();

  // An empty reply explains itself; a preview renders without saving.
  await page.getByRole("link", { name: "Reply" }).first().click();
  // Wait for posting.php: the topic page has a "Message" box and "Post" button too (quick reply).
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Reply");
  await page.getByRole("button", { name: "Post" }).click();
  await expect(page.getByRole("alert")).toHaveText("Write a message.");
  await page.getByLabel("Message").fill("Mam jeden [i]na strychu[/i].");
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.locator(".panel.preview em")).toHaveText("na strychu");
  await expectNoAxeViolations(page);
  await page.getByRole("button", { name: "Post" }).click();
  await expect(page.locator("article.post")).toHaveCount(2);

  // Quoting fills in the quote; the last post is ours, so it can be edited and deleted.
  await page.locator("article.post").first().getByRole("link", { name: "Quote" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Reply");
  await expect(page.getByLabel("Message")).toHaveValue(/^\[quote="retro_fan"\]Szukam/);
  await page.goBack();
  const last = page.locator("article.post").last();
  await last.getByRole("link", { name: "Edit" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Edit post");
  await page.getByLabel("Message").fill("Mam dwa na strychu.");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("article.post").last()).toContainText("Mam dwa na strychu.");
  // The first post isn't the last one any more: it can be edited, not deleted.
  await expect(page.locator("article.post").first().getByRole("link", { name: "Delete" })).toHaveCount(0);
  await page.locator("article.post").last().getByRole("link", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.locator("article.post")).toHaveCount(1);
});

test("hide blocks show to the topic's author, unlock for a reader who replied, and stay private for guests", async ({
  page,
  browser,
}) => {
  test.skip(!ESSENTIALS, "hide-until-reply is off on a vanilla board");
  await signIn(page, "retro_fan", PASSWORD);
  const marker = `Protected ${unique()}`;
  await newTopic(page, `Hidden content ${unique()}`, `Public introduction. [hide][b]${marker}[/b][/hide]`);
  const topicUrl = page.url();
  // The author sees their own hidden text.
  await expect(page.locator("article.post").first().locator("strong", { hasText: marker })).toBeVisible();

  const reader = await browser.newContext({ locale: "en-US" });
  try {
    const readerPage = await reader.newPage();
    await signIn(readerPage, "Łukasz Żółć", PASSWORD);
    await readerPage.goto(topicUrl);
    const first = readerPage.locator("article.post").first();
    await expect(first).toContainText("This content is hidden.");
    expect(await readerPage.content()).not.toContain(marker);

    await first.getByRole("link", { name: "Quote" }).click();
    await expect(readerPage.getByRole("heading", { level: 1 })).toHaveText("Reply");
    await expect(readerPage.getByLabel("Message")).not.toHaveValue(new RegExp(marker));
    await readerPage.getByLabel("Message").fill("A public reply.");
    await readerPage.getByRole("button", { name: "Post" }).click();
    await expect(first.locator("strong", { hasText: marker })).toBeVisible();
  } finally {
    await reader.close();
  }

  const guest = await browser.newContext({ javaScriptEnabled: false, locale: "en-US" });
  try {
    const guestPage = await guest.newPage();
    const response = await guestPage.goto(topicUrl);
    expect(await response?.text()).not.toContain(marker);
    await expect(guestPage.locator("article.post").first()).toContainText("This content is hidden.");
    await guestPage.goto(new URL(`/search.php?search_keywords=${encodeURIComponent(marker)}`, topicUrl).href);
    await expect(guestPage.getByRole("status")).toHaveText("Nothing found.");
  } finally {
    await guest.close();
  }
});

test("members can't edit someone else's post", async ({ page, request }) => {
  await signIn(page, "retro_fan", PASSWORD);
  // Post 1 is the admin's welcome post.
  const res = await page.goto("/posting.php?mode=editpost&p=1");
  expect(res?.status()).toBe(403);
  expect((await request.get("/posting.php?mode=bogus")).status()).toBe(404);
});

test("a post's options: BBCode and smilies off, and the topic review under a reply (#140)", async ({
  page,
}) => {
  await signIn(page, "retro_fan", PASSWORD);
  const title = `Options ${unique()}`;
  await newTopic(page, title, "First [b]bold[/b] :-)");
  await page.getByRole("link", { name: "Reply" }).first().click();
  const review = page.getByRole("region", { name: "Topic review" });
  await expect(review.getByRole("article")).toHaveCount(1);
  await expect(review.locator("strong", { hasText: "bold" })).toBeVisible();

  const noBbcode = page.getByLabel("Disable BBCode in this post");
  const noSmilies = page.getByLabel("Disable smilies in this post");
  await expect(noBbcode).not.toBeChecked();
  await page.getByLabel("Message").fill("Second [b]plain[/b] :-)");
  await noBbcode.check();
  await noSmilies.check();
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.locator(".preview")).toContainText("Second [b]plain[/b] :-)");
  await expect(noBbcode).toBeChecked();
  await expectNoAxeViolations(page);
  await page.getByRole("button", { name: "Post", exact: true }).click();
  const post = page.locator("article.post").last();
  await expect(post.locator(".post-body")).toHaveText("Second [b]plain[/b] :-)");

  // An edit starts from the post's own switches.
  await post.getByRole("link", { name: "Edit" }).click();
  await expect(page.getByRole("region", { name: "Topic review" })).toHaveCount(0);
  await expect(noSmilies).toBeChecked();
  await noBbcode.uncheck();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(post.locator(".post-body strong")).toHaveText("plain");
  await expect(post.locator("img.smiley")).toHaveCount(0);

  // The newest is on top.
  await page.getByRole("link", { name: "Reply" }).first().click();
  await expect(review.getByRole("article")).toHaveCount(2);
  await expect(review.getByRole("article").first()).toContainText("Second");
});

test("the signature is attached or not, as the member's preference or the post says (#140)", async ({
  page,
}) => {
  // Tom writes nothing in the other specs, and gets his profile back at the end.
  await signIn(page, "Tom", PASSWORD);
  await page.goto("/account");
  const signature = page.getByRole("textbox", { name: "Signature" });
  const was = await signature.inputValue();
  await signature.fill("My [i]sig[/i]");
  await page.getByLabel("Always attach my signature").uncheck();
  await page.getByLabel("Always allow smilies in my posts").uncheck();
  await page.locator("form#profile").getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status").first()).toHaveText("Saved.");
  await expect(page.getByLabel("Always attach my signature")).not.toBeChecked();

  await page.goto(FORUM);
  await page.getByRole("link", { name: "New topic" }).first().click();
  const attach = page.getByLabel("Attach the author's signature");
  await expect(attach).not.toBeChecked();
  await expect(page.getByLabel("Disable smilies in this post")).toBeChecked();
  await page.getByLabel("Topic title").fill(`Signature ${unique()}`);
  await page.getByLabel("Message").fill("No signature here :-)");
  await page.getByRole("button", { name: "Post", exact: true }).click();
  const post = page.locator("article.post").first();
  await expect(post.locator(".post-body")).toHaveText("No signature here :-)");
  await expect(post.locator(".post-signature")).toHaveCount(0);
  // Quick reply has no boxes: the preferences decide.
  if (ESSENTIALS) {
    const quick = page.locator(".slot-quick-reply");
    await quick.getByRole("textbox", { name: "Message" }).fill("Quick :-)");
    await quick.getByRole("button", { name: "Post" }).click();
    await expect(page.locator("article.post")).toHaveCount(2);
    await expect(page.locator("article.post").last().locator("img.smiley, .post-signature")).toHaveCount(0);
  }

  await post.getByRole("link", { name: "Edit" }).click();
  await attach.check();
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.locator(".preview .post-signature em")).toHaveText("sig");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(post.locator(".post-signature em")).toHaveText("sig");

  await page.goto("/account");
  await signature.fill(was);
  await page.getByLabel("Always attach my signature").check();
  await page.getByLabel("Always allow smilies in my posts").check();
  await page.locator("form#profile").getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status").first()).toHaveText("Saved.");
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("posting works with the plain form, without the toolbar", async ({ page }) => {
    await signIn(page, "Ola", PASSWORD);
    const title = `Bez JS ${unique()}`;
    await page.goto(FORUM);
    await page.getByRole("link", { name: "New topic" }).first().click();
    await expect(page.getByRole("toolbar")).toHaveCount(0);
    await page.getByLabel("Topic title").fill(title);
    await page.getByLabel("Message").fill("Działa bez JavaScriptu.");
    await page.getByRole("button", { name: "Post" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await page.getByRole("link", { name: "Reply" }).first().click();
    await expect(page.getByRole("region", { name: "Topic review" })).toContainText("Działa bez JavaScriptu.");
    await page.getByLabel("Message").fill("[b]dosłownie[/b]");
    await page.getByLabel("Disable BBCode in this post").check();
    await page.getByRole("button", { name: "Post", exact: true }).click();
    await expect(page.locator("article.post").last().locator(".post-body")).toHaveText("[b]dosłownie[/b]");
  });
});
