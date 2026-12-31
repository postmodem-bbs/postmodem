// SPDX-License-Identifier: AGPL-3.0-or-later
// Private messages (ADR 0035), topic watching and account settings (M2 slice 5). E-mails are covered by
// the core and server tests; here, what members see.
import { type Browser, type BrowserContextOptions, expect, type Page, test } from "@playwright/test";
import { ESSENTIALS, expectNoAxeViolations, guardCsp, signIn } from "./helpers.ts";

guardCsp();
test.use({ locale: "en-US" });

const PASSWORD = "postmodem-demo";
const unique = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;

/** A signed-in member in a browser of their own. */
async function member(browser: Browser, name: string, options: BrowserContextOptions = {}) {
  const page = await (await browser.newContext({ locale: "en-US", ...options })).newPage();
  await signIn(page, name, name === "Admin" ? (process.env.PM_ADMIN_PASSWORD ?? "") : PASSWORD);
  return page;
}
async function write(page: Page, to: string, subject: string, text: string) {
  await page.goto("/privmsg.php?mode=post");
  await page.getByLabel("To").fill(to);
  await page.getByLabel("Subject").fill(subject);
  await page.getByLabel("Message", { exact: true }).fill(text);
  await page.getByRole("button", { name: "Send", exact: true }).click();
}
async function chooseTheme(page: Page, theme: string) {
  await page.getByRole("combobox", { name: "Theme", exact: true }).selectOption(theme);
  await page.getByRole("button", { name: "OK", exact: true }).click();
}
const row = (page: Page, subject: string) => page.locator("tr", { hasText: subject });
const message = (page: Page, text: string) => page.locator(".pm-message", { hasText: text });

test("a private message arrives, is read, and gets a reply in the same conversation", async ({ browser }) => {
  const subject = `Spotkanie ${unique()}`;
  const fan = await member(browser, "retro_fan");
  await write(fan, "nobody-here", subject, "Hej [b]Ola[/b]!");
  await expect(fan.getByRole("alert")).toHaveText("There's no member with that name.");
  await expectNoAxeViolations(fan);
  await fan.getByLabel("To").fill("retro_fan");
  await fan.getByRole("button", { name: "Send", exact: true }).click();
  await expect(fan.getByRole("alert")).toHaveText("You can't write to yourself.");
  await fan.getByLabel("To").fill("Ola");
  await fan.getByRole("button", { name: "Send", exact: true }).click();
  await expect(fan.getByRole("status")).toHaveText("Message sent.");
  await expect(row(fan, subject)).toContainText("not read yet");
  await expect(row(fan, subject)).toContainText("You: Hej Ola!");

  const ola = await member(browser, "Ola");
  const header = ola.locator(".site-header").getByRole("link", { name: /Messages/ });
  await expect(header.locator(".count")).toBeVisible();
  await header.click();
  // The list doesn't give away what she hasn't opened: it could still change.
  await expect(row(ola, subject)).toContainText("new");
  await expect(row(ola, subject)).not.toContainText("Hej");
  await expectNoAxeViolations(ola);
  await ola.getByRole("link", { name: subject }).click();
  await expect(message(ola, "Hej").locator("strong", { hasText: "Ola" })).toBeVisible();
  await expectNoAxeViolations(ola);
  await ola.getByRole("link", { name: "Quote" }).click();
  await expect(ola.getByLabel("Message", { exact: true })).toHaveValue(/^\[quote="retro_fan"\]Hej/);
  await ola.getByLabel("Message", { exact: true }).fill("Hej, będę!");
  await ola.getByRole("button", { name: "Send", exact: true }).click();
  await expect(ola.getByRole("status")).toHaveText("Message sent.");
  await expect(ola.locator(".pm-message")).toHaveCount(2);

  await fan.goto("/privmsg.php");
  await expect(row(fan, subject)).toHaveCount(1);
  await fan.getByRole("link", { name: subject }).click();
  await expect(message(fan, "Hej Ola!")).toContainText("read");
  await expect(message(fan, "Hej Ola!")).not.toContainText("not read yet");
  await expect(fan.locator(".pm-message")).toHaveCount(2);
});

test("a message can be edited and withdrawn until it is read, then it can't", async ({ browser }) => {
  const subject = `Poprawka ${unique()}`;
  const fan = await member(browser, "retro_fan");
  await write(fan, "Kasia", subject, "Pierwsza wersja");
  await fan.getByRole("link", { name: subject }).click();
  await fan.getByRole("link", { name: "Edit" }).click();
  await expectNoAxeViolations(fan);
  await fan.getByLabel("Your message").fill("Druga wersja");
  await fan.getByRole("button", { name: "Save" }).click();
  await expect(fan.getByRole("status")).toHaveText("Your changes are saved.");
  await expect(message(fan, "Druga wersja")).toContainText("edited");

  // A second one, taken back.
  await fan.getByLabel("Message", { exact: true }).fill("Niepotrzebna");
  await fan.getByRole("button", { name: "Send", exact: true }).click();
  await message(fan, "Niepotrzebna").getByRole("button", { name: "Withdraw" }).click();
  await expect(fan.getByText("Withdraw this message? It disappears for Kasia too.")).toBeVisible();
  await expectNoAxeViolations(fan);
  await fan.getByRole("button", { name: "Withdraw" }).last().click();
  await expect(fan.getByRole("status")).toHaveText("The message was withdrawn.");
  await expect(fan.locator(".pm-message")).toHaveCount(1);

  // Kasia reads it while the edit form is open.
  await fan.getByRole("link", { name: "Edit" }).click();
  await fan.getByLabel("Your message").fill("Trzecia wersja");
  const kasia = await member(browser, "Kasia");
  await kasia.goto("/privmsg.php");
  await kasia.getByRole("link", { name: subject }).click();
  await expect(message(kasia, "Druga wersja")).toBeVisible();
  await fan.getByRole("button", { name: "Save" }).click();
  await expect(fan.getByRole("alert")).toContainText("Kasia has read this message in the meantime");
  await expect(fan.getByLabel("Message", { exact: true })).toHaveValue("Trzecia wersja");
  await expect(fan.getByRole("button", { name: "Withdraw" })).toHaveCount(0);
  await kasia.reload();
  await expect(message(kasia, "Druga wersja")).toBeVisible();
});

test("archiving with undo, and deleting one's own copy, work without JavaScript on a phone", async ({
  browser,
}) => {
  const [one, two] = [`Pierwszy ${unique()}`, `Drugi ${unique()}`];
  const fan = await member(browser, "retro_fan");
  await write(fan, "Tom", one, "Raz");
  await write(fan, "Tom", two, "Dwa");
  const tom = await member(browser, "Tom", {
    javaScriptEnabled: false,
    viewport: { width: 360, height: 740 },
  });
  const fits = async () =>
    expect(await tom.locator("html").evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  await tom.goto("/privmsg.php");
  await fits();
  // Ticking them all takes JavaScript, so it isn't offered.
  await expect(tom.getByLabel("Tick all")).toHaveCount(0);
  await tom.getByRole("button", { name: "Archive" }).click();
  await expect(tom.getByRole("alert")).toHaveText("Tick a conversation first.");
  await row(tom, one).getByRole("checkbox").check();
  await row(tom, two).getByRole("checkbox").check();
  await tom.getByRole("button", { name: "Archive" }).click();
  await expect(tom.getByRole("status")).toContainText("Archived.");
  await expect(row(tom, one)).toHaveCount(0);
  await tom.getByRole("button", { name: "Undo" }).click();
  await expect(tom.getByRole("status")).toHaveText("Back in the inbox.");
  await expect(row(tom, one)).toHaveCount(1);

  await row(tom, one).getByRole("checkbox").check();
  await tom.getByRole("button", { name: "Archive" }).click();
  await tom.goto("/privmsg.php?folder=savebox");
  await tom.getByRole("link", { name: one }).click();
  await fits();
  await tom.getByRole("button", { name: "Delete" }).click();
  await expect(tom.getByText("Delete your copy of this conversation? retro_fan keeps theirs.")).toBeVisible();
  await tom.getByRole("button", { name: "Delete" }).first().click();
  await expect(tom.getByRole("status")).toHaveText("Your copy was deleted.");
  await expect(row(tom, one)).toHaveCount(0);

  // Answering without JavaScript, and what the sender still has.
  await tom.goto("/privmsg.php");
  await tom.getByRole("link", { name: two }).click();
  await tom.getByLabel("Message", { exact: true }).fill("Trzy");
  await tom.getByRole("button", { name: "Preview" }).click();
  await expect(tom.locator(".preview")).toContainText("Trzy");
  await tom.getByRole("button", { name: "Send", exact: true }).click();
  await expect(tom.locator(".pm-message")).toHaveCount(2);
  await fan.goto("/privmsg.php?folder=sentbox");
  await expect(row(fan, one)).toHaveCount(1);
  await expect(row(fan, two)).toContainText("new");
});

test("the list, a conversation and the questions are accessible on a phone, in every theme", async ({
  browser,
}) => {
  const subject = `Dostępny ${unique()}`;
  const fan = await member(browser, "retro_fan");
  await write(fan, "Tom", subject, "Raz");
  const tom = await member(browser, "Tom", { viewport: { width: 360, height: 740 } });
  for (const theme of ["classic", "modern", "terminal"]) {
    await tom.goto("/privmsg.php");
    await chooseTheme(tom, theme);
    await expect(tom.locator("html")).toHaveAttribute("data-board-theme", theme);
    await expectNoAxeViolations(tom);
    await tom.getByRole("link", { name: subject }).click();
    await expectNoAxeViolations(tom);
    await tom.getByRole("button", { name: "Delete" }).click();
    await expect(tom.locator(".pm-confirm")).toBeVisible();
    await expectNoAxeViolations(tom);
    expect(await tom.locator("html").evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  }
  await chooseTheme(tom, "board");
});

test("nobody else can open a message, and Tick all ticks them all", async ({ browser }) => {
  const subject = `Tajne ${unique()}`;
  const fan = await member(browser, "retro_fan");
  await write(fan, "Kasia", subject, "Tylko dla Kasi");
  const link = (await fan.getByRole("link", { name: subject }).getAttribute("href"))!;
  await fan.getByLabel("Tick all").check();
  for (const box of await fan.locator("input[name=c]").all()) await expect(box).toBeChecked();
  // Not even a moderator, by the address.
  const other = await member(browser, "Ola");
  expect((await other.goto(link))!.status()).toBe(404);
  await expect(other.locator("body")).not.toContainText("Tylko dla Kasi");
});

test("a reported message goes to the staff as a copy, and opening it is on record", async ({ browser }) => {
  test.skip(!ESSENTIALS, "reports is a package (essentials profile)");
  test.skip(!process.env.PM_ADMIN_PASSWORD, "needs PM_ADMIN_PASSWORD (CI sets the demo Admin's password)");
  const subject = `Wyzwiska ${unique()}`;
  const reason = `Obraża mnie ${unique()}`;
  const fan = await member(browser, "retro_fan");
  await write(fan, "Kasia", subject, "Coś bardzo niemiłego");
  const kasia = await member(browser, "Kasia");
  await kasia.goto("/privmsg.php");
  await kasia.getByRole("link", { name: subject }).click();
  await kasia.getByRole("link", { name: "Report", exact: true }).click();
  await expectNoAxeViolations(kasia);
  await kasia.getByLabel("What's wrong with this message?").fill(reason);
  await kasia.getByRole("button", { name: "Send to the staff" }).click();
  await expect(kasia.getByRole("status")).toBeVisible();

  const admin = await member(browser, "Admin");
  await admin.goto("/report.php?mode=queue");
  await expectNoAxeViolations(admin);
  await expect(admin.locator("body")).not.toContainText("niemiłego");
  await admin.getByRole("link", { name: "Open the reported message" }).last().click();
  await expect(admin.locator(".report-reason")).toHaveText(reason);
  await expect(message(admin, "Coś bardzo niemiłego")).toContainText("reported");
  await expectNoAxeViolations(admin);
  await admin.getByRole("button", { name: "Close report" }).click();
  await admin.waitForURL(/mode=queue/);
  await admin.goto("/admin/audit");
  await expect(admin.locator("body")).toContainText("reports.messageOpened");
  await kasia.goto("/privmsg.php");
  await kasia.getByRole("link", { name: "Your report was handled" }).first().click();
  await expect(kasia.getByText("The board wrote this message. It can't be answered.")).toBeVisible();
});

test("members watch and stop watching a topic", async ({ page }) => {
  await signIn(page, "Łukasz Żółć", PASSWORD);
  await page.goto("/viewtopic.php?t=1");
  const toggle = page.locator(".topic-actions").first();
  const watching = await toggle.getByRole("button", { name: "Stop watching" }).count();
  if (watching) await toggle.getByRole("button", { name: "Stop watching" }).click();
  await toggle.getByRole("button", { name: "Watch this topic" }).click();
  await expect(toggle.getByRole("button", { name: "Stop watching" })).toBeVisible();
  await toggle.getByRole("button", { name: "Stop watching" }).click();
  await expect(toggle.getByRole("button", { name: "Watch this topic" })).toBeVisible();
});

test("account settings save the profile and refuse a wrong current password", async ({ page }) => {
  await signIn(page, "Ola", PASSWORD);
  await page
    .locator(".site-header")
    .getByRole("link", { name: /Signed in as Ola/ })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your account");
  await expectNoAxeViolations(page);
  const sig = `Pozdrawiam, Ola ${unique()}`;
  const profile = page.locator("form[action='?/profile']");
  await page.getByLabel("Website").fill("not a link");
  await profile.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("#field-custom-website-error")).toHaveText("This isn't a valid value.");
  await page.getByLabel("Website").fill("https://example.org");
  await page.getByRole("textbox", { name: "Signature" }).fill(`[i]${sig}[/i]`);
  await profile.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status").first()).toHaveText("Saved.");
  await expect(page.locator(".signature-preview em")).toHaveText(sig);
  // Her signature now shows under her posts.
  await page.goto("/viewforum.php?f=9");
  await page.getByRole("link", { name: "Zgłoszenia do przejrzenia" }).click();
  await expect(page.locator(".post-signature em").first()).toHaveText(sig);

  await page.goto("/account");
  const change = page.locator("form[action='?/password']");
  await change.getByLabel("Current password").fill("not the password");
  await change.getByLabel("New password").fill("a brand new passphrase");
  await change.getByRole("button", { name: "Change password" }).click();
  await expect(page.locator("#current-error")).toHaveText("That's not your current password.");
});
