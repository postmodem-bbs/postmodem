// SPDX-License-Identifier: AGPL-3.0-or-later
// The post editor on a phone (#40): no zooming in, one toolbar row that stays in view, the poll
// folded away, and names suggested after "@" (ADR 0032). And the one editor (#228): its buttons,
// and that private messages, quick reply and signatures have it too. Nothing is posted.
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

test.describe("the one editor (#228)", () => {
  const formatting = (page: Page) => page.getByRole("toolbar", { name: "Formatting" });

  test("lists, colours and sizes are written around the selection", async ({ page }) => {
    const body = await openEditor(page);
    await body.fill("one\ntwo");
    await body.selectText();
    await formatting(page).getByRole("button", { name: "Numbered list" }).click();
    await expect(body).toHaveValue("[list=1]\n[*]one\n[*]two\n[/list]");

    await body.fill("");
    await formatting(page).getByRole("button", { name: "List", exact: true }).click();
    await page.keyboard.type("milk");
    await expect(body).toHaveValue("[list]\n[*]milk\n[/list]");

    await body.fill("warm");
    await body.selectText();
    const colour = formatting(page).getByRole("button", { name: "Colour" });
    await colour.click();
    await expect(colour).toHaveAttribute("aria-expanded", "true");
    const colours = page.getByRole("toolbar", { name: "Colour" });
    await expect(colours.getByRole("button")).toHaveCount(14);
    await expectNoAxeViolations(page);
    await colours.getByRole("button", { name: "Dark red" }).click();
    await expect(body).toHaveValue("[color=darkred]warm[/color]");
    await expect(body).toBeFocused();
    await expect(colours).toHaveCount(0);

    // The words are still selected, so the next button adds to them.
    await formatting(page).getByRole("button", { name: "Size" }).click();
    await page.getByRole("toolbar", { name: "Size" }).getByRole("button", { name: "Large" }).click();
    await expect(body).toHaveValue("[color=darkred][size=18]warm[/size][/color]");
    await page.getByRole("button", { name: "Preview" }).click();
    await expect(page.locator(".preview .bb-color-darkred .bb-size-l")).toHaveText("warm");
  });

  test("the buttons are one Tab stop with arrow keys, and Escape closes the colours", async ({ page }) => {
    const body = await openEditor(page);
    await body.focus();
    await page.keyboard.press("Shift+Tab");
    await expect(formatting(page).getByRole("button", { name: "Bold" })).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(formatting(page).getByRole("button", { name: "Italic" })).toBeFocused();
    await page.keyboard.press("End");
    await page.keyboard.press("ArrowLeft");
    const colour = formatting(page).getByRole("button", { name: "Colour" });
    await expect(colour).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Dark red" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("toolbar", { name: "Colour" })).toHaveCount(0);
    await expect(colour).toBeFocused();
  });

  test("private messages and signatures have it, without names after @", async ({ page }) => {
    await signIn(page, "retro_fan", "postmodem-demo");
    for (const [path, label] of [
      ["/privmsg.php?mode=post", "Message"],
      ["/account", "Signature"],
    ] as const) {
      await page.goto(path);
      const box = page.getByRole("textbox", { name: label, exact: true });
      await expect(formatting(page)).toBeVisible();
      await box.fill("hello");
      await box.selectText();
      await formatting(page).getByRole("button", { name: "Bold" }).click();
      await expect(box).toHaveValue("[b]hello[/b]");
      await page.getByRole("toolbar", { name: "Smilies" }).getByRole("button").first().click();
      await expect(box).toHaveValue("[b]hello :-) [/b]");
      await expect(box).not.toHaveAttribute("aria-autocomplete");
      await expectNoAxeViolations(page);
    }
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
