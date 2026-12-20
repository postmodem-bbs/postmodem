// SPDX-License-Identifier: AGPL-3.0-or-later
// Polls (#137): a poll starts with its topic on posting.php, members vote once on the topic
// page, results are a click away, the author changes it until the first vote and moderators at
// any time. With and without JavaScript. Members post in "Komputery" (forum 6), which no other
// spec counts; the moderator's tests run in "Moderatornia" (forum 9), which Ola moderates.
import { expect, type Page, test } from "@playwright/test";
import { expectNoAxeViolations, guardCsp, signIn } from "./helpers.ts";

guardCsp();
test.use({ locale: "en-US" });

const PASSWORD = "postmodem-demo";
const FORUM = "/viewforum.php?f=6";
const MODROOM = "/viewforum.php?f=9";
const unique = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;

/** Opens the new-topic form, fills in the topic and unfolds the poll; its fields are the caller's. */
async function startTopic(page: Page, forum: string, title: string) {
  await page.goto(forum);
  await page.getByRole("link", { name: "New topic" }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("New topic");
  await page.getByLabel("Topic title").fill(title);
  await page.getByLabel("Message").fill("Głosujcie!");
  await page.getByText("Add a poll", { exact: true }).click();
}

const poll = (page: Page) => page.locator(".panel.poll");

test("a member starts a topic with a poll, votes once and sees the results", async ({ page }) => {
  await signIn(page, "retro_fan", PASSWORD);
  const title = `Ankieta ${unique()}`;
  await startTopic(page, FORUM, title);
  const fields = page.getByRole("group", { name: "Poll" });
  await fields.getByLabel("Question").fill("Which drive?");
  await fields.getByLabel("Option 1").fill("Floppy");
  await fields.getByLabel("Option 2").fill("Hard disk");
  // With JavaScript, "Add option" adds a row on the page and moves to it.
  await fields.getByRole("button", { name: "Add option" }).click();
  await expect(fields.getByLabel("Option 3")).toBeFocused();
  await page.keyboard.type("CD-ROM");
  await fields.getByLabel("Length in days").fill("7");
  await expectNoAxeViolations(page);
  await page.getByRole("button", { name: "Post" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);

  await expect(poll(page).getByRole("heading", { level: 2 })).toHaveText("Which drive?");
  await expect(poll(page).getByText(/^Ends/)).toBeVisible();
  // Results before voting, as phpBB2's "View results".
  await poll(page).getByText("View results").click();
  await expect(poll(page).getByRole("row", { name: /CD-ROM/ })).toContainText("0 votes");
  await expectNoAxeViolations(page);
  await poll(page).getByRole("radio", { name: "Hard disk" }).check();
  await poll(page).getByRole("button", { name: "Vote" }).click();
  await expect(poll(page).getByText("You have voted in this poll.")).toBeVisible();
  await expect(poll(page).getByRole("radio")).toHaveCount(0);
  await expect(poll(page).getByRole("row", { name: /Hard disk/ })).toContainText("100%");
  await expect(poll(page)).toContainText("Total votes: 1");

  // The topic list marks it.
  await page.goto(FORUM);
  const row = page.getByRole("row", { name: new RegExp(title) });
  await expect(row.locator(".badge", { hasText: "Poll" })).toBeVisible();

  // Someone has voted, so the author can't change it any more; editing the post still works.
  await row.getByRole("link", { name: title, exact: true }).click();
  await page.locator("article.post").first().getByRole("link", { name: "Edit" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Edit post");
  await expect(
    page.getByText("Members have voted in this poll, so only a moderator can change it."),
  ).toBeVisible();
  await expect(page.getByRole("group", { name: "Poll" })).toHaveCount(0);
  await page.getByLabel("Message").fill("Głosujcie, proszę!");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("article.post").first()).toContainText("Głosujcie, proszę!");
  await expect(poll(page).getByRole("heading", { level: 2 })).toHaveText("Which drive?");
});

test("the author changes the poll before anyone votes, and deletes it", async ({ page }) => {
  await signIn(page, "retro_fan", PASSWORD);
  const title = `Ankieta do zmiany ${unique()}`;
  await startTopic(page, FORUM, title);
  const fields = page.getByRole("group", { name: "Poll" });
  await fields.getByLabel("Question").fill("Amiga or Atari?");
  await fields.getByLabel("Option 1").fill("Amiga");
  await fields.getByLabel("Option 2").fill("Atari");
  await page.getByRole("button", { name: "Post" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);

  await page.locator("article.post").first().getByRole("link", { name: "Edit" }).click();
  await expect(fields.getByLabel("Option 1")).toHaveValue("Amiga");
  await fields.getByLabel("Option 1").fill("");
  await fields.getByLabel("Option 2").fill("Atari ST");
  // One option left: the form says why and keeps what was typed.
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("alert")).toHaveText("A poll needs at least two options.");
  await expect(fields.getByLabel("Option 2")).toHaveValue("Atari ST");
  await fields.getByRole("button", { name: "Add option" }).click();
  await fields.getByLabel("Option 3").fill("C64");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(poll(page).getByRole("radio")).toHaveCount(2);
  await expect(poll(page).getByRole("radio", { name: "Atari ST" })).toBeVisible();
  await expect(poll(page).getByRole("radio", { name: "C64" })).toBeVisible();

  await page.locator("article.post").first().getByRole("link", { name: "Edit" }).click();
  await fields.getByRole("button", { name: "Delete poll" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  await expect(poll(page)).toHaveCount(0);
});

test("a moderator changes a voted poll and ends it now", async ({ page }) => {
  await signIn(page, "Ola", PASSWORD);
  const title = `Ankieta moderatora ${unique()}`;
  await startTopic(page, MODROOM, title);
  const fields = page.getByRole("group", { name: "Poll" });
  await fields.getByLabel("Question").fill("Next meeting?");
  await fields.getByLabel("Option 1").fill("Friday");
  await fields.getByLabel("Option 2").fill("Saturday");
  await fields.getByRole("button", { name: "Add option" }).click();
  await fields.getByLabel("Option 3").fill("Sunday");
  await page.getByRole("button", { name: "Post" }).click();
  await poll(page).getByRole("radio", { name: "Saturday" }).check();
  await poll(page).getByRole("button", { name: "Vote" }).click();
  await expect(poll(page).getByText("You have voted in this poll.")).toBeVisible();

  // Moderators may change it after the vote; removing an option takes its votes along.
  await page.locator("article.post").first().getByRole("link", { name: "Edit" }).click();
  await expect(page.getByText(/Your changes go into the moderation log/)).toBeVisible();
  await fields.getByLabel("Option 3").fill("");
  await fields.getByLabel("Option 1").fill("Friday evening");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(poll(page).getByRole("row")).toHaveCount(2);
  await expect(poll(page).getByRole("row", { name: /Saturday/ })).toContainText("1 vote");
  await expect(poll(page).getByRole("row", { name: /Friday evening/ })).toContainText("0 votes");

  await poll(page).getByRole("button", { name: "End poll now" }).click();
  await expect(poll(page).getByText(/^Ended/)).toBeVisible();
  await expect(poll(page).getByRole("button", { name: "End poll now" })).toHaveCount(0);
  await expectNoAxeViolations(page);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("options are added with the plain form, and voting works", async ({ page }) => {
    await signIn(page, "retro_fan", PASSWORD);
    const title = `Ankieta bez JS ${unique()}`;
    await startTopic(page, FORUM, title);
    const fields = page.getByRole("group", { name: "Poll" });
    await fields.getByLabel("Question").fill("Monitor?");
    await fields.getByLabel("Option 1").fill("CRT");
    await fields.getByLabel("Option 2").fill("LCD");
    // "Add option" sends the form and shows it again, one row longer, with nothing lost.
    await fields.getByRole("button", { name: "Add option" }).click();
    await expect(page.getByLabel("Topic title")).toHaveValue(title);
    await expect(fields.getByLabel("Option 2")).toHaveValue("LCD");
    await fields.getByLabel("Option 3").fill("Plasma");
    await page.getByRole("button", { name: "Post" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);

    await poll(page).getByRole("radio", { name: "Plasma" }).check();
    await poll(page).getByRole("button", { name: "Vote" }).click();
    await expect(poll(page).getByRole("row", { name: /Plasma/ })).toContainText("100%");
    await expect(poll(page).getByText("You have voted in this poll.")).toBeVisible();
  });
});
