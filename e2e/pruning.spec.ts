// SPDX-License-Identifier: AGPL-3.0-or-later
// Forum pruning (#145): the admin page, its schedule and a run by hand. CI gives the demo board's
// Admin a password as PM_ADMIN_PASSWORD; without it these skip. Only one topic of the demo's
// classifieds is pruned (25 days take just "Sprzedam Amigę 500"); demo-tour.spec.ts looks at the
// others.
import { expect, type Page, test } from "@playwright/test";
import { expectNoAxeViolations, guardCsp, signIn } from "./helpers.ts";

guardCsp();
test.use({ locale: "en-US" });

const ADMIN_PASSWORD = process.env.PM_ADMIN_PASSWORD;
const FORUM = "Ogłoszenia drobne · Classifieds";
const SOLD = "Sprzedam Amigę 500";
const unique = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;

test("guests sign in first and members get a 403", async ({ page }) => {
  await page.goto("/admin/forums/prune?forum=6");
  await expect(page).toHaveURL(/\/login\.php\?redirect=/);
  await signIn(page, "retro_fan", "postmodem-demo");
  expect((await page.goto("/admin/forums/prune?forum=6&days=1"))?.status()).toBe(403);
});

/** A forum's line in Admin → Forums, unfolded. */
async function unfold(page: Page, forum: string) {
  await page.goto("/admin/forums");
  const row = page.locator(".admin-tree > li", { has: page.locator("summary strong", { hasText: forum }) });
  await row.locator("summary").click();
  return row;
}

async function openPruning(page: Page, forum: string) {
  await (await unfold(page, forum)).getByRole("link", { name: "Pruning", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Pruning · ${forum}`);
}

/** Shows this page in another theme without changing the choice of the Admin the specs share. */
async function wear(page: Page, theme: string) {
  await page.evaluate(
    (id) =>
      new Promise<void>((done, failed) => {
        const link = document.querySelector<HTMLLinkElement>('link[href^="/theme/"]')!;
        document.documentElement.dataset.boardTheme = id;
        if (link.getAttribute("href") === `/theme/${id}.css`) return done();
        link.onload = () => done();
        link.onerror = () => failed(new Error(`no theme ${id}`));
        link.href = `/theme/${id}.css`;
      }),
    theme,
  );
}

async function axeInEveryTheme(page: Page) {
  for (const theme of ["classic", "modern", "terminal"]) {
    await wear(page, theme);
    await expectNoAxeViolations(page);
  }
}

test.describe("as the administrator", () => {
  test.skip(!ADMIN_PASSWORD, "needs PM_ADMIN_PASSWORD (CI sets the demo Admin's password)");
  test.beforeEach(async ({ page }) => {
    await signIn(page, "Admin", ADMIN_PASSWORD!);
  });

  /** A forum of the test's own, with one new topic. */
  async function newForum(page: Page) {
    const name = `Prune ${unique()}`;
    await page.goto("/admin/forums");
    const form = page.locator("form[action='?/create']");
    await form.getByLabel("Title").fill(name);
    await form.getByRole("button", { name: "Create" }).click();
    await expect(page.getByRole("status")).toHaveText("Saved.");
    await page.goto("/");
    await page.getByRole("link", { name, exact: true }).click();
    await page.getByRole("link", { name: "New topic" }).first().click();
    await page.getByLabel("Topic title").fill("Fresh");
    await page.getByLabel("Message", { exact: true }).fill("Just posted.");
    await page.getByRole("button", { name: "Post", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Fresh");
    return name;
  }

  test("a new topic isn't listed; the schedule is off, goes on with a date, and off again", async ({
    page,
  }) => {
    const name = await newForum(page);
    await openPruning(page, name);
    await expect(page.getByText("Automatic pruning is off.")).toBeVisible();
    await expect(page.getByText("stays in the database")).toBeVisible();
    const now = page.locator("form", { has: page.getByRole("button", { name: "Show what would go" }) });
    await now.getByLabel("Days without a reply").fill("1");
    await now.getByRole("button", { name: "Show what would go" }).click();
    await expect(page.getByText("No topics are that old.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Prune", exact: true })).toHaveCount(0);

    const auto = page.locator("form[action^='?/schedule']");
    await auto.getByLabel("Prune this forum automatically").check();
    await auto.getByLabel("Days without a reply").fill("0");
    await auto.getByRole("button", { name: "Save" }).click();
    await expect(auto.getByRole("alert")).toHaveText("Enter a whole number from 1 to 36,500.");
    await expect(auto.getByLabel("Days without a reply")).toHaveAccessibleDescription(/whole number/);
    await expect(auto.getByLabel("Prune this forum automatically")).toBeChecked();
    await axeInEveryTheme(page);

    await auto.getByLabel("Days without a reply").fill("90");
    await auto.getByLabel("Check every (days)").fill("7");
    await auto.getByRole("button", { name: "Save" }).click();
    await expect(auto.getByRole("status")).toHaveText("Saved.");
    await expect(auto.getByText(/^Next run: .*\d{4}/)).toBeVisible();
    const row = await unfold(page, name);
    await expect(row.locator("summary")).toContainText("pruned after 90 days");
    await axeInEveryTheme(page);

    await openPruning(page, name);
    await auto.getByLabel("Prune this forum automatically").uncheck();
    await auto.getByRole("button", { name: "Save" }).click();
    await expect(auto.getByText("Automatic pruning is off.")).toBeVisible();
    await expect(auto.getByLabel("Days without a reply")).toHaveValue("90");
    await expect((await unfold(page, name)).locator("summary")).not.toContainText("pruned after");
  });

  test("lists what would go, needs the tick, and prunes just that", async ({ page }) => {
    await openPruning(page, FORUM);
    const id = new URL(page.url()).searchParams.get("forum");
    await page.goto(`/admin/forums/prune?forum=${id}&days=25`);
    const sold = page.getByRole("link", { name: SOLD, exact: true });
    // A retry, or another browser on the same board, finds it pruned already.
    test.skip(!(await sold.count()), "the demo's old ad is already pruned");
    await expect(page.locator(".prune-list li")).toHaveCount(1);
    await expect(page.getByText("Would go: 1 topic with 1 post.")).toBeVisible();
    await expect(page.getByText("The board has no button to bring them back.")).toBeVisible();
    await axeInEveryTheme(page);
    const address = (await sold.getAttribute("href"))!;

    await page.getByRole("button", { name: "Prune", exact: true }).click();
    await expect(page.getByRole("alert")).toHaveText("Tick the box to confirm.");
    await expect(sold).toBeVisible();
    await axeInEveryTheme(page);
    expect((await page.request.get(address)).status()).toBe(200);

    // The page that follows a run whose topics would now go elsewhere than confirmed.
    await page.goto(`/admin/forums/prune?forum=${id}&days=25&to=1&started=1`);
    await expect(page.getByRole("alert")).toContainText("Pruning stops");
    await axeInEveryTheme(page);
    await page.goto(`/admin/forums/prune?forum=${id}&days=25`);

    await page.getByLabel("Yes, remove these topics").check();
    await page.getByRole("button", { name: "Prune", exact: true }).click();
    await expect(page).toHaveURL(/started=1/);
    await expect(async () => {
      await page.reload();
      await expect(page.getByText("No topics are that old.")).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 30_000 });
    expect((await page.request.get(address)).status()).toBe(404);
    await page.goto(`/viewforum.php?f=${id}`);
    await expect(page.getByRole("link", { name: SOLD, exact: true })).toHaveCount(0);
    for (const kept of ["Zasady ogłoszeń · Read before you post", "Oddam monitor CRT", "Kupię joystick"])
      await expect(page.getByRole("link", { name: kept, exact: true })).toBeVisible();

    await page.goto("/admin/audit");
    await expect(page.locator("tr", { hasText: "moderation.pruned" }).first()).toContainText(`node ${id}`);
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false, locale: "pl-PL" });
  test.skip(!ADMIN_PASSWORD, "needs PM_ADMIN_PASSWORD (CI sets the demo Admin's password)");

  test("the list, a refusal and the schedule work, in Polish", async ({ page }) => {
    await page.goto("/login.php");
    await page.getByLabel("Nazwa użytkownika lub adres e-mail").fill("Admin");
    await page.getByLabel("Hasło").fill(ADMIN_PASSWORD!);
    await page.getByRole("button", { name: "Zaloguj się", exact: true }).click();
    await page.goto("/admin/forums");
    const row = page.locator(".admin-tree > li", { has: page.locator("summary strong", { hasText: FORUM }) });
    await row.locator("summary").click();
    await row.getByRole("link", { name: "Czyszczenie", exact: true }).click();
    const now = page.locator("form", { has: page.getByRole("button", { name: "Pokaż, co zniknie" }) });
    // The demo's rule says 14 days: that much is offered.
    await expect(now.getByLabel("Dni bez odpowiedzi")).toHaveValue("14");
    await now.getByRole("button", { name: "Pokaż, co zniknie" }).click();
    await expect(page.getByRole("link", { name: "Oddam monitor CRT" })).toBeVisible();
    await page.getByRole("button", { name: "Wyczyść", exact: true }).click();
    await expect(page.getByRole("alert")).toHaveText("Zaznacz pole, żeby potwierdzić.");
    await expect(page.getByRole("link", { name: "Oddam monitor CRT" })).toBeVisible();

    const auto = page.locator("form[action^='?/schedule']");
    await auto.getByLabel("Sprawdzaj co (dni)").fill("0");
    await auto.getByRole("button", { name: "Zapisz" }).click();
    await expect(auto.getByRole("alert")).toHaveText("Podaj liczbę całkowitą od 1 do 36 500.");
    await expect(auto.getByText("Automatyczne czyszczenie jest wyłączone.")).toBeVisible();
  });
});
