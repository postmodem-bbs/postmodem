// SPDX-License-Identifier: AGPL-3.0-or-later
// The jump-to-forum box (#147) on forum and topic pages: only forums the reader can see,
// categories as option groups, and a Go button that works without JavaScript.
import { expect, test } from "@playwright/test";
import { expectNoAxeViolations, guardCsp, signIn } from "./helpers.ts";

guardCsp();
test.use({ locale: "en-US" });

const DEMO_PASSWORD = "postmodem-demo";

test("a topic's box starts at its forum and jumps to another", async ({ page }) => {
  await page.goto("/viewtopic.php?t=3");
  const box = page.getByRole("combobox", { name: "Jump to" });
  // Topic 3 of the base board is in Hydepark.
  await expect(box.locator("option:checked")).toHaveText("Hydepark");
  await expect(box.locator("optgroup[label='Ogólne'] option", { hasText: "Hydepark" })).toHaveCount(1);
  // A sub-forum is indented under its parent.
  await expect(box.locator("option", { hasText: "Gry retro" })).toHaveText("– Gry retro");
  await expectNoAxeViolations(page);

  await box.selectOption({ label: "– Gry retro" });
  await page.getByRole("button", { name: "Go", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Gry retro");
  await expect(page.getByRole("combobox", { name: "Jump to" }).locator("option:checked")).toHaveText(
    "– Gry retro",
  );
});

test("guests aren't offered forums hidden from them; a member of the group is", async ({ page }) => {
  await page.goto("/viewforum.php?f=4");
  const options = page.getByRole("combobox", { name: "Jump to" }).locator("option");
  await expect(options.first()).toBeAttached();
  await expect(options.filter({ hasText: "Moderatornia" })).toHaveCount(0);
  // Listed on the index though not readable by guests, so listed here as well (phpBB2's auth_view).
  await expect(options.filter({ hasText: "Archiwum" })).toHaveCount(1);

  await signIn(page, "Ola", DEMO_PASSWORD);
  await page.goto("/viewforum.php?f=4");
  await expect(
    page.getByRole("combobox", { name: "Jump to" }).locator("option").filter({ hasText: "Moderatornia" }),
  ).toHaveCount(1);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the Go button submits the form", async ({ page }) => {
    await page.goto("/viewforum.php?f=4");
    await page.getByRole("combobox", { name: "Jump to" }).selectOption({ label: "– Gry retro" });
    await page.getByRole("button", { name: "Go", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Gry retro");
  });
});
