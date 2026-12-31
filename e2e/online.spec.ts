// SPDX-License-Identifier: AGPL-3.0-or-later
// Who's online (#142, ADR 0033): the index's block and /viewonline.php, as guests and members see
// them. Exact numbers are covered by the server's tests: here every spec shares one board and one
// address. A new location or guest shows after up to 10 seconds, so these checks reload and wait.
import { type Browser, expect, type Page, test } from "@playwright/test";
import {
  expectNoAxeViolations,
  guardCsp,
  latestMail,
  linkIn,
  MAILPIT,
  open,
  registerMember,
  signIn,
} from "./helpers.ts";

guardCsp();
test.use({ locale: "en-US" });

const PAGE = "/viewonline.php";
/** In "Strefa użytkowników", which guests don't see (the demo board's base fixture). */
const MEMBERS_TOPIC = "Tajny zlot użytkowników";
const unique = () => `on${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;

/** A new member, whom no other spec signs in as, in a browser of their own. */
async function newMember(browser: Browser): Promise<{ page: Page; name: string }> {
  const name = unique();
  const page = await (await browser.newContext({ locale: "en-US" })).newPage();
  await registerMember(page, name);
  await open(page, linkIn((await latestMail(`${name}@example.org`)).text, "/verify"));
  await page.getByRole("button", { name: "Confirm and sign in" }).click();
  await expect(page.locator(".site-header")).toContainText(`Signed in as ${name}`);
  return { page, name };
}

const rowOf = (page: Page, name: string) =>
  page.getByRole("row").filter({ has: page.getByRole("link", { name, exact: true }) });

/** Reloads the online page until the member's row says so. */
const expectPlace = (page: Page, name: string, place: string) =>
  expect(async () => {
    await page.goto(PAGE);
    await expect(rowOf(page, name).getByRole("cell").last()).toHaveText(place, { timeout: 1_000 });
  }).toPass({ timeout: 30_000 });

test("a guest reaches the page from the index, and is counted there", async ({ page }) => {
  // Every spec signing in from this address ends its guest entry (ADR 0033), so with many of them
  // it can take several saves, ten seconds apart, until the count is seen.
  test.setTimeout(120_000);
  await page.goto("/");
  await expect(page.locator(".stats .online-counts")).toHaveText(
    /On the board in the last 10 minutes: \d+ (person|people) \(\d+ registered, \d+ hidden, \d+ guests?\)/,
  );
  await page.getByRole("link", { name: "See where everyone is" }).click();
  await expect(page).toHaveURL(/\/viewonline\.php$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Who is online");
  await expect(async () => {
    await page.goto(PAGE);
    await expect(page.locator(".online-counts")).toHaveText(/[1-9]\d* guests?\)/, { timeout: 1_000 });
  }).toPass({ timeout: 90_000 });
  await expect(page.locator(".online-record time")).toHaveAttribute("datetime", /^\d{4}-/);
});

test("old and odd addresses answer 200, and search engines are asked to stay away", async ({ request }) => {
  for (const query of [
    "",
    "?sid=0123456789abcdef0123456789abcdef",
    "?start=50",
    "?start=-1",
    "?start=1e99",
    "?start=abc",
  ]) {
    const res = await request.get(PAGE + query, { maxRedirects: 0 });
    expect(res.status(), query).toBe(200);
    expect(res.headers()["x-robots-tag"]).toBe("noindex");
    expect(res.headers()["set-cookie"], "no cookie for a guest").toBeUndefined();
  }
});

test("a member's row names what they read to those who may read it, and nothing to others", async ({
  browser,
  page: guest,
}) => {
  test.skip(!MAILPIT, "needs Mailpit (PM_MAILPIT_URL)");
  test.setTimeout(150_000);
  const [reader, writer] = [await newMember(browser), await newMember(browser)];
  try {
    // Through the client's own navigation, as well as full page loads below.
    await open(reader.page, "/");
    await reader.page.getByRole("link", { name: "Hydepark", exact: true }).click();
    await expect(reader.page.getByRole("heading", { level: 1 })).toContainText("Hydepark");
    await expectPlace(guest, reader.name, "Hydepark");
    await rowOf(guest, reader.name).getByRole("link", { name: "Hydepark" }).click();
    await expect(guest.getByRole("heading", { level: 1 })).toContainText("Hydepark");

    await reader.page.goto("/viewtopic.php?t=1");
    await expectPlace(guest, reader.name, "Witamy na forum Postmodem!");

    // A topic guests can't see: the same row as for someone writing a private message.
    await reader.page.goto("/");
    await reader.page.getByRole("link", { name: "Strefa użytkowników", exact: true }).click();
    await reader.page.getByRole("link", { name: MEMBERS_TOPIC }).click();
    await expect(reader.page.getByRole("heading", { level: 1 })).toContainText(MEMBERS_TOPIC);
    const secretPath = new URL(reader.page.url());
    await writer.page.goto("/privmsg.php");
    await expectPlace(guest, writer.name, "Elsewhere on the board");
    await expectPlace(guest, reader.name, "Elsewhere on the board");
    await expect(rowOf(guest, reader.name).getByRole("cell").last().getByRole("link")).toHaveCount(0);
    const id = secretPath.searchParams.get("t") ?? "no-id";
    for (const path of [PAGE, `${PAGE}/__data.json`]) {
      const res = await guest.request.get(path);
      expect(res.status(), path).toBe(200);
      const body = await res.text();
      expect(body, path).toContain(reader.name);
      expect(body, path).not.toMatch(/Tajny zlot|tajny-zlot|Strefa/);
      expect(body, path).not.toContain(`viewtopic.php?t=${id}"`);
    }
    // The other member may read it.
    await expectPlace(writer.page, reader.name, MEMBERS_TOPIC);

    // Their own data export has the last page: what kind and which id, without a title.
    const data = await (await reader.page.request.get("/account/export")).json();
    expect(data.sessions).toHaveLength(1);
    expect(data.sessions[0].lastPage).toMatchObject({ page: "topic", id: Number(id) });
    expect(data.sessions[0].lastPage.at).toMatch(/^\d{4}-/);

    // A profile, without saying whose; a category is part of the index.
    await reader.page.goto("/profile.php?mode=viewprofile&u=2");
    await writer.page.goto("/");
    await writer.page.getByRole("link", { name: "Ogólne", exact: true }).click();
    await expect(writer.page.getByRole("heading", { level: 1 })).toHaveText("Ogólne");
    await expectPlace(guest, reader.name, "Reading a profile");
    await expectPlace(guest, writer.name, "Board index");

    // Signing out takes the row away at once.
    await reader.page.goto("/");
    await reader.page.getByRole("button", { name: "Sign out" }).click();
    await expect(reader.page.locator(".site-header")).toContainText("Sign in");
    await guest.goto(PAGE);
    await expect(rowOf(guest, reader.name)).toHaveCount(0);
  } finally {
    await reader.page.context().close();
    await writer.page.context().close();
  }
});

test("a member who hides their status has no row for others (#134)", async ({ browser, page: guest }) => {
  test.skip(!MAILPIT, "needs Mailpit (PM_MAILPIT_URL)");
  test.setTimeout(90_000);
  const { page, name } = await newMember(browser);
  try {
    await page.goto("/account");
    const profile = page.locator("form[action='?/profile']");
    await profile.getByRole("checkbox", { name: /Hide my online status/ }).check();
    await profile.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("status").first()).toHaveText("Saved.");
    // They see themselves, marked as hidden.
    await page.goto(PAGE);
    await expect(page.getByRole("link", { name: `${name} (hidden)` }).locator("em")).toHaveText(name);
    // On the index they may still be the "newest member", so only the list is checked there.
    await guest.goto("/");
    await expect(guest.locator(".stats .online-counts")).toHaveText(/[1-9]\d* hidden/);
    await expect(guest.locator(".stats .online").filter({ hasText: name })).toHaveCount(0);
    for (const path of [PAGE, `${PAGE}/__data.json`]) {
      const body = await (await guest.request.get(path)).text();
      expect(body, path).toMatch(/online/);
      expect(body, path).not.toContain(name);
    }
    await guest.goto(PAGE);
    await expect(guest.locator(".online-counts")).toHaveText(/[1-9]\d* hidden/);
  } finally {
    await page.context().close();
  }
});

for (const theme of ["classic", "modern", "terminal"])
  test(`the index and the page pass axe and fit a phone in ${theme}`, async ({ page, browser }) => {
    // Someone is online with a long title, so there is a table to check.
    const member = await browser.newContext({ locale: "en-US" });
    try {
      const reader = await member.newPage();
      await signIn(reader, "Łukasz Żółć", "postmodem-demo");
      await reader.goto("/viewtopic.php?t=1");
      await open(page, "/");
      await page.getByRole("combobox", { name: "Theme", exact: true }).selectOption(theme);
      await page.getByRole("button", { name: "OK", exact: true }).click();
      await expect(page.locator("html")).toHaveAttribute("data-board-theme", theme);
      for (const path of ["/", PAGE]) {
        await open(page, path);
        await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
        await expectNoAxeViolations(page);
        await page.setViewportSize({ width: 360, height: 740 });
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
          `${path} at phone width`,
        ).toBeLessThanOrEqual(0);
        await page.setViewportSize({ width: 1280, height: 720 });
      }
      const table = page.getByRole("table", { name: "Members online" });
      await expect(table.getByRole("columnheader")).toHaveText(["Username", "Last activity", "Location"]);
      await expect(table.locator("tbody tr").first().locator("time")).toHaveAttribute("datetime", /^\d{4}-/);
    } finally {
      await member.close();
    }
  });

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the page and its links work, in Polish too", async ({ page, browser }) => {
    test.setTimeout(60_000);
    const member = await browser.newContext({ locale: "en-US", javaScriptEnabled: false });
    try {
      const reader = await member.newPage();
      await signIn(reader, "Łukasz Żółć", "postmodem-demo");
      await page.goto("/");
      // The names belong to the counts, not to the record.
      await expect(page.locator(".stats .online-counts + .online + .online-record")).toBeVisible();
      await page.getByRole("link", { name: "See where everyone is" }).click();
      await expect(rowOf(page, "Łukasz Żółć")).toBeVisible();
      await page.goto(`${PAGE}?lang=pl`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Kto jest na forum");
      await expect(page.locator(".online-counts")).toHaveText(
        /Na forum w ciągu ostatnich 10 minut: \d+ (osoba|osoby|osób)/,
      );
      await rowOf(page, "Łukasz Żółć").getByRole("link", { name: "Łukasz Żółć" }).click();
      await expect(page.getByRole("heading", { level: 1 })).toContainText("Łukasz Żółć");
    } finally {
      await member.close();
    }
  });
});

test("the privacy notice says what is kept, in both languages", async ({ page }) => {
  await page.goto("/privacy?lang=en");
  await expect(page.locator("main")).toContainText("the board keeps the last page you opened");
  await expect(page.locator("main")).toContainText(
    "Everyone, visitors who aren't signed in included, can see",
  );
  await expect(page.locator("main")).toContainText("deletes it within the hour");
  await page.goto("/privacy?lang=pl");
  await expect(page.locator("main")).toContainText("forum pamięta ostatnią otwartą przez Ciebie stronę");
  await expect(page.locator("main")).toContainText("Każdy, także niezalogowani goście, widzi");
});
