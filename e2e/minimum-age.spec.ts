// SPDX-License-Identifier: AGPL-3.0-or-later
// The minimum age at registration (#192, ADR 0027). Runs on the demo board, which asks for 16
// (PM_DEMO=1): switching it on for the main suite's board would break the specs that register
// accounts at the same time. Run it by itself, after demo-tour.spec.ts, which makes a profile
// field required for a while. The setting changing under an open form is page.server.test.ts's.
import { expect, type Page, test } from "@playwright/test";
import { expectNoAxeViolations, guardCsp, open, registerMember } from "./helpers.ts";

guardCsp();
test.use({ locale: "en-US" });
test.skip(process.env.PM_DEMO !== "1", "needs a demo board (postmodem demo) and PM_DEMO=1");

const unique = () => `age${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
const box = (page: Page) => page.getByRole("checkbox", { name: "I am at least 16 years old" });
const REFUSED = "To register, confirm that you are at least 16 years old.";

async function fillAllButAge(page: Page, name: string) {
  await page.getByLabel("Username").fill(name);
  await page.getByLabel("E-mail address").fill(`${name}@example.org`);
  await page.getByLabel("Password").fill("a long enough passphrase");
  await page.getByLabel("I have read and accept the board rules").check();
}

test("refuses without the confirmation or with another age, then registers and exports it", async ({
  page,
}) => {
  const name = unique();
  await open(page, "/register");
  await expect(box(page)).not.toBeChecked();
  await expect(box(page)).toHaveAttribute("required", "");
  await fillAllButAge(page, name);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(box(page)).toHaveAccessibleDescription(REFUSED);
  await expect(box(page)).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Username")).toHaveValue(name);

  // As a page opened before the board's age changed, or a forged form, would send it.
  await fillAllButAge(page, name);
  await box(page).evaluate((el: HTMLInputElement) => {
    el.value = "13";
  });
  await box(page).check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(box(page)).toHaveAccessibleDescription(/The minimum age has changed/);
  await expect(box(page)).not.toBeChecked();

  await registerMember(page, name);
  const account = (await (await page.request.get("/account/export")).json()).account;
  expect(account.username).toBe(name);
  expect(account.minimumAgeConfirmed).toEqual({ age: 16, at: expect.stringMatching(/^\d{4}-\d\d-\d\dT/) });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("refuses without the confirmation, then registers", async ({ page }) => {
    const name = unique();
    await page.goto("/register");
    await fillAllButAge(page, name);
    await page.waitForTimeout(5_500); // NO_JS_WAIT_MS, lib/server/captcha.ts
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(box(page)).toHaveAccessibleDescription(REFUSED);
    await registerMember(page, name, { js: false });
  });
});

test.describe("in Polish", () => {
  test.use({ locale: "pl-PL" });
  test("asks and refuses in Polish", async ({ page }) => {
    await open(page, "/register");
    const age = page.getByRole("checkbox", { name: "Mam co najmniej 16 lat" });
    await expect(age).not.toBeChecked();
    await page.getByRole("button", { name: "Załóż konto" }).click();
    await expect(age).toHaveAccessibleDescription(
      "Aby się zarejestrować, potwierdź, że masz co najmniej 16 lat.",
    );
    await expectNoAxeViolations(page);
  });
});

for (const theme of ["classic", "modern", "terminal"])
  test(`the box and its error pass axe in ${theme}, light and dark`, async ({ page }) => {
    await open(page, "/register");
    await page.getByRole("combobox", { name: "Theme", exact: true }).selectOption(theme);
    await page.getByRole("button", { name: "OK", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-board-theme", theme);
    await expect(box(page)).toBeVisible();
    for (const state of ["asked", "refused"]) {
      if (state === "refused") {
        await page.getByRole("button", { name: "Create account" }).click();
        await expect(box(page)).toHaveAccessibleDescription(REFUSED);
      }
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme });
        await expectNoAxeViolations(page);
      }
    }
  });
