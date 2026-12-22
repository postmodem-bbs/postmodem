// SPDX-License-Identifier: AGPL-3.0-or-later
// The post editor on a phone (#40): no zooming in, one toolbar row that stays in view, the poll
// folded away, and names suggested after "@" (ADR 0032). Nothing is posted.
import { expect, type Page, test } from "@playwright/test";
import { expectNoAxeViolations, guardCsp, signIn } from "./helpers.ts";

guardCsp();
test.use({ locale: "en-US" });

const NEW_TOPIC = "/posting.php?mode=newtopic&f=6";

async function openEditor(page: Page) {
  await signIn(page, "retro_fan", "postmodem-demo");
  await page.goto(NEW_TOPIC);
  // There only once the script runs.
  await expect(page.getByRole("toolbar", { name: "Formatting" })).toBeVisible();
  return page.getByRole("textbox", { name: "Message" });
}

test.describe("on a phone", () => {
  // Firefox has no phone emulation (isMobile), so it only gets the size.
  test.use({ viewport: { width: 375, height: 667 } });

  test("the toolbar is one row and stays in view; the page doesn't scroll sideways", async ({ page }) => {
    const body = await openEditor(page);
    const toolbar = page.getByRole("toolbar", { name: "Formatting" });
    const tops = await toolbar
      .getByRole("button")
      .evaluateAll((all) => all.map((b) => b.getBoundingClientRect().top));
    expect(new Set(tops).size).toBe(1);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
    ).toBe(0);

    // With the text box's end at the bottom of the screen, its start is out of view.
    await body.evaluate((el) => {
      el.style.blockSize = "1500px";
      el.scrollIntoView({ block: "end" });
    });
    await expect(toolbar).toBeInViewport({ ratio: 0.9 });
    await body.fill("bold");
    await body.selectText();
    await toolbar.getByRole("button", { name: "Bold" }).click();
    await expect(body).toHaveValue("[b]bold[/b]");
    await expect(body).toBeFocused();
    await expectNoAxeViolations(page);
  });

  test("fields have the 16px an iPhone needs not to zoom in", async ({ browser, browserName, baseURL }) => {
    test.skip(browserName === "firefox", "no phone emulation");
    const context = await browser.newContext({
      baseURL,
      locale: "en-US",
      ignoreHTTPSErrors: true,
      viewport: { width: 375, height: 667 },
      isMobile: true,
      hasTouch: true,
    });
    try {
      const page = await context.newPage();
      await openEditor(page);
      const sizes = () =>
        page
          .locator("input:not([type=hidden]), select, textarea")
          .evaluateAll((all) => all.map((el) => Number.parseFloat(getComputedStyle(el).fontSize)));
      expect(Math.min(...(await sizes()))).toBeGreaterThanOrEqual(16);
      await page.goto("/account");
      expect(Math.min(...(await sizes()))).toBeGreaterThanOrEqual(16);
    } finally {
      await context.close();
    }
  });

  test("the poll is folded until wanted, and stays open with something in it", async ({ page }) => {
    const body = await openEditor(page);
    const question = page.getByLabel("Question");
    await expect(question).toBeHidden();
    await page.getByText("Add a poll", { exact: true }).click();
    await question.fill("Which drive?");
    await body.fill("Hello");
    await page.getByRole("button", { name: "Preview" }).click();
    await expect(page.locator(".preview")).toContainText("Hello");
    await expect(question).toHaveValue("Which drive?");
    await expect(question).toBeVisible();
  });
});

test("a poll unfolded before the script starts stays unfolded", async ({ page }) => {
  let release = () => {};
  let held: Promise<void> | undefined;
  await page.route("**/_app/**/*.js", async (route) => {
    // Signing in runs without scripts: WebKit would start the next page from its memory cache.
    if (!held) return route.abort();
    await held;
    await route.continue();
  });
  await signIn(page, "retro_fan", "postmodem-demo");
  held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.goto(NEW_TOPIC, { waitUntil: "commit" });
  await expect(page.locator("footer.site-footer")).toBeVisible();
  await page.getByText("Add a poll", { exact: true }).click();
  await expect(page.getByLabel("Question")).toBeVisible();
  await expect(page.getByRole("toolbar", { name: "Formatting" })).toHaveCount(0);
  release();
  await expect(page.getByRole("toolbar", { name: "Formatting" })).toBeVisible();
  await expect(page.getByLabel("Question")).toBeVisible();
});

test.describe("names after @", () => {
  const list = (page: Page) => page.getByRole("listbox", { name: "Members to mention" });

  test("a tap writes the name, with quotes if it needs them", async ({ page }) => {
    const body = await openEditor(page);
    await body.pressSequentially("Hi @łuk");
    const option = list(page).getByRole("option", { name: "Łukasz Żółć" });
    await expect(option).toBeVisible();
    await expect(page.getByText("1 member matches.")).toBeAttached();
    await expectNoAxeViolations(page);
    await option.click();
    await expect(body).toHaveValue('Hi @"Łukasz Żółć" ');
    await expect(body).toBeFocused();
    await expect(list(page)).toHaveCount(0);

    // In the middle of a sentence, the rest stays.
    await body.fill("Thanks @kas for this");
    await body.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(11, 11));
    await body.press("i");
    await list(page).getByRole("option", { name: "Kasia" }).click();
    await expect(body).toHaveValue("Thanks @Kasia for this");
  });

  test("the keyboard chooses only after an arrow key", async ({ page }) => {
    const body = await openEditor(page);
    await body.pressSequentially("@kasi");
    const option = list(page).getByRole("option", { name: "Kasia" });
    await expect(option).toBeVisible();
    await body.press("Enter");
    await expect(body).toHaveValue("@kasi\n");
    await expect(list(page)).toHaveCount(0);

    await body.fill("");
    await body.pressSequentially("@kasi");
    await expect(option).toBeVisible();
    await body.press("ArrowDown");
    await expect(option).toHaveAttribute("aria-selected", "true");
    await expect(body).toHaveAttribute("aria-activedescendant", "mention-0");
    await body.press("Enter");
    await expect(body).toHaveValue("@Kasia ");

    // Escape closes it for this name.
    await body.fill("");
    await body.pressSequentially("@kas");
    await expect(option).toBeVisible();
    await body.press("Escape");
    await expect(list(page)).toHaveCount(0);
    const asked: string[] = [];
    page.on("request", (r) => r.url().includes("/mentions?") && asked.push(r.url()));
    await body.pressSequentially("ia");
    await body.press("End");
    await body.pressSequentially(" @kas");
    await expect(option).toBeVisible();
    expect(asked.some((url) => url.endsWith("q=kasia"))).toBe(false);
  });

  test("names are only for readers of the member list", async ({ page }) => {
    const names = async (q: string) => {
      const res = await page.request.get(`/mentions?q=${encodeURIComponent(q)}`);
      expect(res.status()).toBe(200);
      expect(res.headers()["cache-control"]).toBe("private, no-store");
      return ((await res.json()) as { names: string[] }).names;
    };
    await signIn(page, "retro_fan", "postmodem-demo");
    expect(await names("ŁUKASZ ż")).toEqual(["Łukasz Żółć"]);
    for (const q of ["", "%", "_", "x".repeat(61)]) expect(await names(q), q).toEqual([]);
  });
});
