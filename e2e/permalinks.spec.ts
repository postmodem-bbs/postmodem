// SPDX-License-Identifier: AGPL-3.0-or-later
// Permalinks (ADR 0012): every URL style resolves under every setting, and lands on the
// canonical URL for the current one. CI runs this spec once per style, after
// `postmodem settings set core.urls.style <style>`; PM_URL_STYLE says which one is active.
// Uses the demo board's fixed ids: topic 1 "Witamy na forum Postmodem!", topic 3 "Wasze
// pierwsze komputery" (3 pages), forum 4 Hydepark (2 pages), category 1 Ogólne, user 2.
// Pages load with `open`, which waits for the client to start: most of them arrive through a
// redirect, and on WebKit the client's start can interrupt the next goto (#120).
import { type APIRequestContext, expect, type Page, test } from "@playwright/test";
import { expectNoAxeViolations, guardCsp, open, signIn } from "./helpers.ts";

guardCsp();
test.use({ locale: "en-US" });

const STYLE = (process.env.PM_URL_STYLE ?? "classic") as "classic" | "numbered" | "slug";

/** The canonical URLs for each demo entity, per style. */
const CANONICAL = {
  classic: {
    topic: "/viewtopic.php?t=1",
    topicPage3: "/viewtopic.php?t=3&start=30",
    forumPage2: "/viewforum.php?f=4&start=25",
    category: "/index.php?c=1",
    user: "/profile.php?mode=viewprofile&u=2",
  },
  numbered: {
    topic: "/t/1-witamy-na-forum-postmodem",
    topicPage3: "/t/3-wasze-pierwsze-komputery?page=3",
    forumPage2: "/f/4-hydepark?page=2",
    category: "/c/1-ogolne",
    user: "/u/2-lukasz-zolc",
  },
  slug: {
    topic: "/topic/witamy-na-forum-postmodem",
    topicPage3: "/topic/wasze-pierwsze-komputery?page=3",
    forumPage2: "/forum/hydepark?page=2",
    category: "/category/ogolne",
    user: "/user/lukasz-zolc",
  },
} as const;
const want = CANONICAL[STYLE];
const path = (page: Page) => {
  const u = new URL(page.url());
  return u.pathname + u.search;
};

/** Where a URL lands, without following redirects past the first hop. */
async function firstHop(request: APIRequestContext, url: string) {
  const res = await request.get(url, { maxRedirects: 0 });
  return res.status() === 200 ? url : new URL(res.headers().location!, "http://x").pathname;
}

test.beforeAll(async ({ request }) => {
  // The setting was just changed from the CLI; servers re-read settings every few seconds.
  await expect.poll(() => firstHop(request, CANONICAL.classic.topic), { timeout: 20_000 }).toBe(want.topic);
});

test.describe(`permalinks with the ${STYLE} style`, () => {
  test("the same topic through all three styles", async ({ page }) => {
    for (const from of Object.values(CANONICAL).map((c) => c.topic)) {
      await open(page, from);
      expect(path(page), `from ${from}`).toBe(want.topic);
      await expect(page.getByRole("heading", { level: 1 })).toContainText("Witamy na forum Postmodem!");
    }
    // A wrong slug after the id, or phpBB2's session id, still finds it.
    await open(page, "/t/1-old-title");
    expect(path(page)).toBe(want.topic);
    await open(page, "/viewtopic.php?t=1&sid=0123456789abcdef0123456789abcdef");
    expect(path(page)).toBe(want.topic);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      new RegExp(`${escapeRegExp(want.topic)}$`),
    );
    await expectNoAxeViolations(page);
  });

  test("start= and page= convert both ways", async ({ page }) => {
    for (const c of Object.values(CANONICAL)) {
      await open(page, c.topicPage3);
      expect(path(page), `from ${c.topicPage3}`).toBe(want.topicPage3);
      await open(page, c.forumPage2);
      expect(path(page), `from ${c.forumPage2}`).toBe(want.forumPage2);
    }
    // Past the end lands on the last page; offset 0 is the plain URL.
    await open(page, "/viewtopic.php?t=3&start=9999");
    expect(path(page)).toBe(want.topicPage3);
    await open(page, "/viewtopic.php?t=1&start=0");
    expect(path(page)).toBe(want.topic);
  });

  test("links on the page are in the current style", async ({ page }) => {
    await open(page, want.forumPage2);
    await expect(page.getByText("Page 2 of 2").first()).toBeVisible();
    const topicLink = page.locator("a.topic-title").first();
    const prev = page.getByRole("link", { name: "Previous" }).first();
    const pattern = {
      classic: /^\/viewtopic\.php\?t=\d+$/,
      numbered: /^\/t\/\d+-[a-z0-9-]+$/,
      slug: /^\/topic\/[a-z0-9-]+$/,
    }[STYLE];
    await expect(topicLink).toHaveAttribute("href", pattern);
    await prev.click();
    const first = want.forumPage2.replace(/[?&](start|page)=\d+$/, "");
    await expect(page).toHaveURL((u) => u.pathname + u.search === first);
  });

  test("post links find the post's page and anchor", async ({ page }) => {
    await open(page, want.topicPage3);
    const id = (await page.locator("article.post").first().getAttribute("id"))!.slice(1);
    for (const from of [`/viewtopic.php?p=${id}`, `/p/${id}`]) {
      await open(page, "/");
      await open(page, from);
      expect(path(page) + new URL(page.url()).hash, `from ${from}`).toBe(`${want.topicPage3}#p${id}`);
      await expect(page.locator(`#p${id}`)).toBeVisible();
    }
  });

  test("categories, including phpBB2's index.php?c=", async ({ page }) => {
    for (const from of Object.values(CANONICAL).map((c) => c.category)) {
      await open(page, from);
      expect(path(page), `from ${from}`).toBe(want.category);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ogólne");
    }
  });

  test("who's online keeps phpBB2's address, and links in the current style (#142)", async ({
    page,
    browser,
  }) => {
    const member = await browser.newContext({ locale: "en-US" });
    try {
      const reader = await member.newPage();
      await signIn(reader, "Łukasz Żółć", "postmodem-demo");
      await open(page, "/viewonline.php?sid=0123456789abcdef0123456789abcdef");
      expect(new URL(page.url()).pathname).toBe("/viewonline.php");
      await expect(
        page.getByRole("table").getByRole("link", { name: "Łukasz Żółć", exact: true }),
      ).toHaveAttribute("href", want.user);
    } finally {
      await member.close();
    }
  });

  test("profiles, linked from posts", async ({ page }) => {
    for (const from of Object.values(CANONICAL).map((c) => c.user)) {
      await open(page, from);
      expect(path(page), `from ${from}`).toBe(want.user);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Profile of Łukasz Żółć");
    }
    await open(page, want.topicPage3);
    await page.locator(".author-name a").first().click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Profile of");
    await expectNoAxeViolations(page);
  });

  test("phpBB2's search links (#143)", async ({ page, request }) => {
    const moved = await request.get("/search.php?search_id=lastvisit", { maxRedirects: 0 });
    expect(moved.status()).toBe(301);
    expect(moved.headers().location).toBe("/search.php?search_id=newposts");
    // A saved result set belonged to one visitor of the old board.
    await open(page, "/search.php?search_id=1903474214&start=15");
    await expect(page.getByRole("alert")).toHaveText("This saved search has expired. Search again below.");
    await expect(page.getByLabel("Words to find")).toBeVisible();
    await open(page, "/search.php?search_author=retro_fan&search_forum=-1&sid=0123456789abcdef");
    await expect(page.getByRole("status")).toHaveText(/posts found/);
    await open(page, "/search.php?search_id=unanswered");
    await expect(page.locator("a.topic-title").first()).toBeVisible();
  });

  test("unknown things are 404, in every style", async ({ request }) => {
    for (const p of [
      "/viewtopic.php?t=999999",
      "/t/999999-x",
      "/topic/no-such-topic",
      "/user/no-such-user",
      "/p/999999",
      "/index.php?c=999999",
    ])
      expect((await request.get(p)).status(), p).toBe(404);
  });
});

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
