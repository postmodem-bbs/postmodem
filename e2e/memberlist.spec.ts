// SPDX-License-Identifier: AGPL-3.0-or-later
// The member list's orders (#144): by profile fields shown in it, phpBB2's old mode links, and
// the top posters. Specs run in parallel on one board and add members and values of their own,
// so the checks are about relative order (Łukasz Żółć is from Łódź, retro_fan from Kraków on
// the base board) and members without a value coming last, not about whole rows.
import { expect, type Page, test } from "@playwright/test";
import { expectNoAxeViolations, guardCsp } from "./helpers.ts";

guardCsp();
test.use({ locale: "en-US" });

/** Each row's name and its "From" value, top to bottom. */
async function rows(page: Page) {
  const headers = await page.locator("thead th").allTextContents();
  const from = headers.findIndex((h) => h.trim() === "From");
  expect(from).toBeGreaterThan(0);
  return page
    .locator("tbody tr")
    .evaluateAll(
      (trs, i) => trs.map((tr) => [tr.children[0]!.textContent!.trim(), tr.children[i]!.textContent!.trim()]),
      from,
    );
}

/** Members without a value come after every member with one. */
function emptiesLast(list: string[][]) {
  const firstEmpty = list.findIndex(([, from]) => !from);
  if (firstEmpty >= 0) expect(list.slice(firstEmpty).every(([, from]) => !from)).toBe(true);
}

const position = (list: string[][], name: string) => list.findIndex(([n]) => n === name);

test("sorts by From both ways, members without one last", async ({ page }) => {
  await page.goto("/memberlist.php");
  const header = page.getByRole("columnheader", { name: "From" });
  await header.getByRole("link").click();
  await expect(page).toHaveURL(/mode=custom\.from&order=ASC/);
  await expect(header).toHaveAttribute("aria-sort", "ascending");
  let list = await rows(page);
  expect(position(list, "retro_fan")).toBeLessThan(position(list, "Łukasz Żółć"));
  emptiesLast(list);
  await expectNoAxeViolations(page);

  await header.getByRole("link").click();
  await expect(header).toHaveAttribute("aria-sort", "descending");
  list = await rows(page);
  expect(position(list, "Łukasz Żółć")).toBeLessThan(position(list, "retro_fan"));
  emptiesLast(list);
});

test("phpBB2's mode links: location sorts by From; email and hidden fields get the default order", async ({
  page,
}) => {
  await page.goto("/memberlist.php?mode=location&order=DESC");
  await expect(page.getByRole("columnheader", { name: "From" })).toHaveAttribute("aria-sort", "descending");
  // Addresses aren't shown in the list, so it isn't ordered by them either.
  for (const mode of ["email", "website", "custom.nothing"]) {
    await page.goto(`/memberlist.php?mode=${mode}`);
    await expect(page.getByRole("columnheader", { name: "Joined" })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
    await expect(page.getByRole("columnheader", { name: "From" })).not.toHaveAttribute("aria-sort", /./);
  }
});

test("top posters: the ten with the most posts, most first, on one page", async ({ page }) => {
  await page.goto("/memberlist.php");
  await page.getByRole("link", { name: "Top posters" }).click();
  await expect(page).toHaveURL(/mode=topten/);
  await expect(page.locator("caption")).toContainText("with the most posts");
  await expect(page.getByRole("columnheader", { name: "Posts" })).toHaveAttribute("aria-sort", "descending");
  const posts = (await page.locator("tbody td.num").allTextContents()).map(Number);
  expect(posts.length).toBeGreaterThan(0);
  expect(posts.length).toBeLessThanOrEqual(10);
  expect(posts).toEqual([...posts].sort((a, b) => b - a));
  await expect(page.getByRole("navigation", { name: /page/i })).toHaveCount(0);
  await expectNoAxeViolations(page);
  await page.getByRole("link", { name: "All members" }).click();
  await expect(page.getByRole("link", { name: "Top posters" })).toBeVisible();
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the header links sort", async ({ page }) => {
    await page.goto("/memberlist.php");
    await page.getByRole("columnheader", { name: "From" }).getByRole("link").click();
    await expect(page.getByRole("columnheader", { name: "From" })).toHaveAttribute("aria-sort", "ascending");
  });
});
