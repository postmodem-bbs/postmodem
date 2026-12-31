// SPDX-License-Identifier: AGPL-3.0-or-later
// Mass e-mail (#146, ADR 0036): written, checked, confirmed and sent to a group of the test's own, and
// unsubscribed from without signing in. CI gives the demo board's Admin a password as
// PM_ADMIN_PASSWORD, and Mailpit receives the e-mails (PM_MAILPIT_URL). The rules about who gets it,
// crashes and stopping are tested in packages/db and apps/server.
import { expect, type Page, test } from "@playwright/test";
import {
  expectNoAxeViolations,
  guardCsp,
  latestMail,
  linkIn,
  MAILPIT,
  mailCount,
  registerMember,
  signIn,
} from "./helpers.ts";

guardCsp();
test.use({ locale: "en-US" });

const ADMIN_PASSWORD = process.env.PM_ADMIN_PASSWORD;
const unique = () => `mm${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;

test("guests sign in first and members get a 403", async ({ page }) => {
  await page.goto("/admin/mail");
  await expect(page).toHaveURL(/\/login\.php\?redirect=/);
  await signIn(page, "retro_fan", "postmodem-demo");
  expect((await page.goto("/admin/mail"))?.status()).toBe(403);
});

test("an unsubscribe link that isn't the board's does nothing", async ({ page, request }) => {
  await page.goto("/unsubscribe?token=1-abc");
  await expect(page.getByRole("alert")).toContainText("This link isn't complete");
  await expect(page.getByRole("button", { name: "Unsubscribe" })).toHaveCount(0);
  await expectNoAxeViolations(page);
  const forged = await request.post("/unsubscribe?token=1-abc", {
    form: { "List-Unsubscribe": "One-Click" },
  });
  expect(forged.status()).toBe(400);
});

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

const fitsPhone = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe("as the administrator", () => {
  test.skip(!ADMIN_PASSWORD, "needs PM_ADMIN_PASSWORD (CI sets the demo Admin's password)");

  test("to a group: preview, refusals, sent once, unsubscribed by button and by one click", async ({
    page,
    browser,
    request,
  }) => {
    test.skip(!MAILPIT, "needs Mailpit (PM_MAILPIT_URL)");
    test.slow();
    // Two members who confirmed their address, in a group of their own.
    const names = [unique(), unique()];
    const guest = await browser.newContext({ locale: "en-US" });
    const confirmations = new Map<string, string>();
    for (const name of names) {
      const visitor = await guest.newPage();
      await registerMember(visitor, name);
      const confirmation = await latestMail(`${name}@example.org`);
      confirmations.set(name, confirmation.id);
      await visitor.goto(linkIn(confirmation.text, "/verify"));
      await visitor.getByRole("button", { name: "Confirm and sign in" }).click();
      await expect(visitor.locator(".site-header")).toContainText(`Signed in as ${name}`);
      await visitor.context().clearCookies();
      await visitor.close();
    }
    await signIn(page, "Admin", ADMIN_PASSWORD!);
    const group = `Crew ${unique()}`;
    await page.goto("/admin/groups");
    const create = page.locator("form[action='?/create']");
    await create.getByLabel("Name").fill(group);
    await create.getByRole("button", { name: "Create" }).click();
    await expect(page.getByRole("status")).toHaveText("Saved.");
    for (const name of names) {
      const section = page.getByRole("region", { name: group });
      await section.getByLabel("Add a member").fill(name);
      await section.getByRole("button", { name: "Add" }).click();
      await expect(section.locator("li", { hasText: name })).toBeVisible();
    }

    await page.goto("/admin/mail");
    await axeInEveryTheme(page);
    const write = page.locator("form[action='?/preview']");
    await write.getByLabel("To", { exact: true }).selectOption({ label: `Group: ${group}` });
    await write.getByRole("button", { name: "Preview" }).click();
    await expect(page.getByRole("alert")).toHaveText("Enter a subject.");
    await expect(write.getByLabel("To", { exact: true }).locator("option:checked")).toHaveText(
      `Group: ${group}`,
    );
    await axeInEveryTheme(page);
    const subject = `News ${unique()}`;
    await write.getByLabel("Subject").fill(subject);
    await write.getByLabel("Message").fill("First line\n<b>second</b> line");
    await write.getByRole("button", { name: "Preview" }).click();
    await expect(page.locator(".mail-count")).toHaveText("2 recipients");
    await expect(page.locator(".mail-text")).toContainText("First line\n<b>second</b> line");
    await axeInEveryTheme(page);
    await page.setViewportSize({ width: 360, height: 740 });
    expect(await fitsPhone(page)).toBe(true);
    await page.setViewportSize({ width: 1280, height: 720 });

    // Neither the tick nor the password can be left out.
    const send = page.locator("form[action='?/send']");
    await send.getByLabel("Your password").fill(ADMIN_PASSWORD!);
    await send.getByRole("button", { name: "Send now" }).click();
    await expect(page.getByRole("alert")).toHaveText("Tick the box to confirm.");
    await send.getByLabel("Yes, send this e-mail to 2 recipients").check();
    await send.getByLabel("Your password").fill("not the password");
    await send.getByRole("button", { name: "Send now" }).click();
    await expect(page.getByRole("alert")).toHaveText("Wrong password. Nothing was sent.");
    await axeInEveryTheme(page);
    // One mailing at a time: another browser's test may be sending.
    await expect(async () => {
      if (await send.count()) {
        await send.getByLabel("Yes, send this e-mail to 2 recipients").check();
        await send.getByLabel("Your password").fill(ADMIN_PASSWORD!);
        await send.getByRole("button", { name: "Send now" }).click();
      }
      await expect(page.getByRole("heading", { name: "Sent e-mails" })).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 90_000 });

    const mails = [];
    for (const name of names) {
      const mail = await latestMail(`${name}@example.org`, {
        after: confirmations.get(name),
        timeoutMs: 30_000,
      });
      expect(mail.subject).toBe(`[Postmodem] ${subject}`);
      expect(mail.text).toContain(`Hello ${name},`);
      expect(mail.text).toMatch(/First line\r?\n<b>second<\/b> line/);
      expect(mail.text).not.toContain(names.find((n) => n !== name)!);
      mails.push(mail);
    }
    const sent = page.locator(".mail-sent", { has: page.getByRole("heading", { name: subject }) });
    await expect(async () => {
      await page.reload();
      await expect(sent.getByText("Finished")).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 60_000 });
    await expect(sent).toContainText("Sent: 2 of 2 recipients.");
    await axeInEveryTheme(page);
    await page.setViewportSize({ width: 360, height: 740 });
    expect(await fitsPhone(page)).toBe(true);
    await page.setViewportSize({ width: 1280, height: 720 });
    // The confirmation and the news: one each.
    for (const name of names) expect(await mailCount(`${name}@example.org`)).toBe(2);
    await page.goto("/admin/audit");
    await expect(page.getByRole("row", { name: /mass-mail\.started/ }).first()).toContainText("2");

    // The first member's link: opening it does nothing by itself, the button does.
    const reader = await guest.newPage();
    const [first, second] = mails.map((m) => linkIn(m.text, "/unsubscribe"));
    await reader.goto(first!);
    await expect(reader.locator("main")).not.toContainText(names[0]!);
    await axeInEveryTheme(reader);
    const recount = async () => {
      await page.goto("/admin/mail");
      await write.getByLabel("To", { exact: true }).selectOption({ label: `Group: ${group}` });
      await write.getByLabel("Subject").fill("Again");
      await write.getByLabel("Message").fill("x");
      await write.getByRole("button", { name: "Preview" }).click();
    };
    await recount();
    await expect(page.locator(".mail-count")).toHaveText("2 recipients");
    await reader.getByRole("button", { name: "Unsubscribe" }).click();
    await expect(reader.getByRole("status")).toContainText("Done.");
    await axeInEveryTheme(reader);
    await recount();
    await expect(page.locator(".mail-count")).toHaveText("1 recipient");

    // The second member's mail program: RFC 8058, with no cookie and no Origin header.
    const clicked = await request.post(second!, { form: { "List-Unsubscribe": "One-Click" } });
    expect(clicked.status()).toBe(200);
    await recount();
    await expect(page.getByRole("alert")).toContainText("Nobody would get this e-mail");

    // The same switch on the account page.
    await signIn(reader, names[0]!, "a long enough passphrase");
    await reader.goto("/account");
    await expect(reader.getByLabel("E-mails from the administrators to many members")).not.toBeChecked();
    await guest.close();
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false, locale: "pl-PL" });
  test.skip(!ADMIN_PASSWORD, "needs PM_ADMIN_PASSWORD (CI sets the demo Admin's password)");

  test("writing, checking and going back work, in Polish; nothing is sent", async ({ page }) => {
    await page.goto("/login.php");
    await page.getByLabel("Nazwa użytkownika lub adres e-mail").fill("Admin");
    await page.getByLabel("Hasło").fill(ADMIN_PASSWORD!);
    await page.getByRole("button", { name: "Zaloguj się", exact: true }).click();
    await page.goto("/admin/mail");
    await page.getByLabel("Temat", { exact: true }).fill("Wieści");
    await page.getByLabel("Treść").fill("Zażółć\ngęślą jaźń");
    await page.getByRole("button", { name: "Podgląd" }).click();
    await expect(page.locator(".mail-text")).toContainText("Zażółć\ngęślą jaźń");
    await expect(page.locator(".mail-count")).toHaveText(/^\d+ odbior/);
    await page.getByLabel("Twoje hasło").fill(ADMIN_PASSWORD!);
    await page.getByRole("button", { name: "Wyślij teraz" }).click();
    await expect(page.getByRole("alert")).toHaveText("Zaznacz pole, żeby potwierdzić.");
    await page.getByRole("button", { name: "Zmień", exact: true }).click();
    await expect(page.getByLabel("Temat", { exact: true })).toHaveValue("Wieści");
    await expect(page.getByLabel("Treść")).toHaveValue("Zażółć\ngęślą jaźń");
    await expect(page.locator(".mail-sent", { hasText: "Wieści" })).toHaveCount(0);
  });
});
