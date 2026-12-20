// SPDX-License-Identifier: AGPL-3.0-or-later
// Live updates (M2b slice 10): an open page hears about new replies, new private messages
// and changes to the reports queue, without reloading. Two browsers, two people.
import { type Browser, expect, type Page, test } from "@playwright/test";
import { guardCsp, signIn } from "./helpers.ts";

guardCsp();
test.use({ locale: "en-US" });

const PASSWORD = "postmodem-demo";
const unique = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;

async function person(browser: Browser, login: string): Promise<Page> {
  const page = await (await browser.newContext({ locale: "en-US" })).newPage();
  await signIn(page, login, PASSWORD);
  return page;
}

/** Waits until the page's live stream is open, so nothing published before it is missed. */
async function streaming(page: Page) {
  await page.waitForResponse((r) => r.url().includes("/x/stream"));
}

test("a reader sees replies posted while the topic is open, as a link", async ({ page, browser }) => {
  const author = await person(browser, "Łukasz Żółć");
  await author.goto("/viewforum.php?f=6");
  await author.getByRole("link", { name: "New topic" }).first().click();
  await author.getByLabel("Topic title").fill(`Na żywo ${unique()}`);
  await author.getByLabel("Message").fill("Pierwszy post.");
  await author.getByRole("button", { name: "Post" }).click();
  await author.waitForURL(/#p\d+$|[?&]p=\d+/);

  // A guest reads the topic.
  const stream = streaming(page);
  await page.goto(author.url());
  await stream;
  const notice = page.getByRole("status").filter({ hasText: "new repl" });
  await expect(notice).toHaveCount(0);

  // The core reply page, not quick reply: the vanilla profile has no packages.
  await author.getByRole("link", { name: "Reply" }).first().click();
  // The link navigates client-side, and on essentials the topic page has a quick-reply box
  // labelled "Message" too: wait for the reply page, or the fill lands in the old page's box.
  await expect(author.getByRole("heading", { level: 1 })).toHaveText("Reply");
  await author.getByLabel("Message").fill("Druga wiadomość, na żywo.");
  await author.getByRole("button", { name: "Post" }).click();
  await author.waitForURL(/#p\d+$|[?&]p=\d+/);

  await expect(notice).toHaveText(/1 new reply since you opened this page/);
  await notice.getByRole("link").click();
  await expect(page.locator("article.post").last()).toContainText("Druga wiadomość, na żywo.");
  await author.context().close();
});

test("the header counts private messages as they arrive", async ({ page, browser }) => {
  await signIn(page, "retro_fan", PASSWORD);
  const stream = streaming(page);
  await page.goto("/");
  await stream;
  const messages = page.getByRole("link", { name: /^Messages/ });
  const before = Number((await messages.innerText()).replace(/\D/g, "") || 0);

  const sender = await person(browser, "Łukasz Żółć");
  await sender.goto("/privmsg.php?mode=post");
  await sender.getByLabel("To").fill("retro_fan");
  await sender.getByLabel("Subject").fill(`Na żywo ${unique()}`);
  await sender.getByLabel("Message").fill("Ta wiadomość dochodzi bez przeładowania.");
  await sender.getByRole("button", { name: "Send" }).click();
  await sender.waitForURL(/folder=sent/);

  await expect(messages).toHaveText(new RegExp(`Messages\\s*${before + 1}$`));
  await sender.context().close();
});

/** Answers the page's stream with a change to the reader's messages, so nobody has to send one. */
async function fakeMessage(page: Page) {
  await page.route("**/x/stream?*", async (route) => {
    const scope = Number(/core\.user(?::|%3A)(\d+)/.exec(route.request().url())?.[1]);
    const data = JSON.stringify({ channel: "core.user", scope, event: "message", data: {} });
    await route.fulfill({ contentType: "text/event-stream", body: `data: ${data}\n\n` });
  });
}
/** What refreshes the header; `__data.json` is how SvelteKit would. */
const REFRESH = /\/x\/header$|__data\.json/;

test("a post sent while the header refreshes isn't lost", async ({ page }) => {
  await signIn(page, "retro_fan", PASSWORD);
  await fakeMessage(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(REFRESH, async (route) => {
    await held;
    await route.abort().catch(() => {});
  });
  const refreshing = page.waitForRequest(REFRESH);
  const title = `W trakcie ${unique()}`;
  await page.goto("/posting.php?mode=newtopic&f=6");
  await page.waitForFunction(() => history.state?.["sveltekit:metadata"] !== undefined);
  await page.getByLabel("Topic title").fill(title);
  await page.getByLabel("Message").fill("Wysłane w trakcie odświeżania.");
  await refreshing;
  await page.getByRole("button", { name: "Post" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  release();
});

test("a header refresh that fails leaves the page alone", async ({ page }) => {
  await signIn(page, "retro_fan", PASSWORD);
  await fakeMessage(page);
  await page.route(REFRESH, (route) => route.abort());
  const failed = page.waitForEvent("requestfailed", (r) => REFRESH.test(r.url()));
  await page.goto("/posting.php?mode=newtopic&f=6");
  await page.evaluate(() => Object.assign(window, { stillHere: true }));
  await failed;
  await page.getByLabel("Message").fill("Nadal tu jest.");
  // A second one, from the stream opening again.
  await page.waitForEvent("requestfailed", { predicate: (r) => REFRESH.test(r.url()), timeout: 15_000 });
  await expect(page.getByLabel("Message")).toHaveValue("Nadal tu jest.");
  expect(await page.evaluate(() => "stillHere" in window)).toBe(true);
});
