// SPDX-License-Identifier: AGPL-3.0-or-later
import { readdirSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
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

const boardTheme = process.env.PM_BOARD_THEME ?? "classic";
// The downloadable themes (#212): one source directory per theme in extensions/, named for its
// ID. CI packs them and installs the files on the test board.
const bundledThemeIds = readdirSync(new URL("../extensions/", import.meta.url), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);
const adminPassword = process.env.PM_ADMIN_PASSWORD;

async function expectTheme(page: Page, theme: string) {
  await expect(page.locator("html")).toHaveAttribute("data-board-theme", theme);
  await expect(page.locator(`link[href="/theme/${theme}.css"]`)).toHaveCount(1);
}

async function chooseTheme(page: Page, theme: string) {
  await page.getByRole("combobox", { name: "Theme", exact: true }).selectOption(theme);
  await page.getByRole("button", { name: "OK", exact: true }).click();
}

test("guests inherit the board theme and can reset a device choice", async ({
  page,
  browser,
  baseURL,
  ignoreHTTPSErrors,
}) => {
  const response = await page.goto("/");
  const vary = (await response!.headerValues("vary")).flatMap((value) => value.toLowerCase().split(/,\s*/));
  expect(vary).toContain("cookie");
  await expectTheme(page, boardTheme);
  await expect(page.locator("html")).toHaveCSS("color-scheme", process.env.PM_COLOR_SCHEME ?? "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveCSS("color-scheme", "light");

  const override = boardTheme === "terminal" ? "modern" : "terminal";
  await chooseTheme(page, override);
  await expectTheme(page, override);
  const clean = await browser.newPage({ baseURL, ignoreHTTPSErrors });
  try {
    await open(clean, "/");
    await expectTheme(clean, boardTheme);
  } finally {
    await clean.close();
  }
  await chooseTheme(page, "board");
  await expectTheme(page, boardTheme);
});

test("a member's theme follows their account and can reset to the board default", async ({
  page,
  browser,
  baseURL,
  ignoreHTTPSErrors,
}) => {
  test.skip(!MAILPIT, "needs Mailpit (PM_MAILPIT_URL)");
  const username = `theme${crypto.randomUUID().slice(0, 8)}`;
  const email = `${username}@example.org`;
  const password = "a long enough passphrase";
  await registerMember(page, username, { password });
  await open(page, linkIn((await latestMail(email)).text, "/verify"));
  await page.getByRole("button", { name: "Confirm and sign in" }).click();
  await expect(page.locator(".site-header")).toContainText(`Signed in as ${username}`);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.locator(".site-header")).toContainText("Sign in");
  const guestTheme = boardTheme === "classic" ? "modern" : "classic";
  await chooseTheme(page, guestTheme);
  await expectTheme(page, guestTheme);

  await signIn(page, username, password);
  const override = boardTheme === "terminal" ? "modern" : "terminal";
  await chooseTheme(page, override);
  await expectTheme(page, override);
  const clean = await browser.newPage({ baseURL, ignoreHTTPSErrors });
  try {
    await signIn(clean, username, password);
    await expectTheme(clean, override);
  } finally {
    await clean.close();
  }
  await chooseTheme(page, "board");
  await expectTheme(page, boardTheme);
});

test("admin changes the board default", async ({ page, browser, baseURL, ignoreHTTPSErrors }) => {
  test.skip(!process.env.PM_TEST_THEME_SETTING || !adminPassword, "run by itself against an isolated board");
  await signIn(page, "Admin", adminPassword!);
  await open(page, "/admin/settings");
  const setting = page.getByLabel("Default theme");
  const original = await setting.inputValue();
  const next = original === "modern" ? "terminal" : "modern";
  const guest = await browser.newPage({ baseURL, ignoreHTTPSErrors });
  try {
    await setting.selectOption(next);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("Saved.");
    await open(guest, "/");
    await expectTheme(guest, next);
  } finally {
    await setting.selectOption(original);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("Saved.");
    await guest.close();
  }
});

test.describe("built-in and downloadable themes", () => {
  test.skip(
    !process.env.PM_TEST_THEME_BUNDLES,
    "needs a demo board with every downloadable theme installed and enabled",
  );
  for (const id of ["classic", "modern", "terminal", ...bundledThemeIds]) {
    test(`${id} passes axe in light and dark`, async ({ page }) => {
      await open(page, "/");
      await chooseTheme(page, id);
      await expectTheme(page, id);
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme });
        await expect(page.locator("html")).toHaveCSS("color-scheme", colorScheme);
        await expectNoAxeViolations(page);
      }
    });
  }
});

test.describe("bundle switches without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("enables Library, serves its CSS, and falls back when disabled", async ({ page }) => {
    test.skip(!process.env.PM_TEST_THEME_SWITCH || !adminPassword, "needs an isolated demo board");
    await signIn(page, "Admin", adminPassword!);
    await page.goto("/admin/packages");
    const library = page.getByRole("row", { name: /^Library/ });
    await library.getByRole("button", { name: "Enable", exact: true }).click();
    try {
      await expect(library.getByRole("button", { name: "Disable", exact: true })).toBeVisible();
      await chooseTheme(page, "library");
      await expectTheme(page, "library");
      expect((await page.request.get("/theme/library.css")).status()).toBe(200);
    } finally {
      await page.goto("/admin/packages");
      await library.getByRole("button", { name: "Disable", exact: true }).click();
    }
    await expectTheme(page, "classic");
    expect((await page.request.get("/theme/library.css")).status()).toBe(404);
  });
});
