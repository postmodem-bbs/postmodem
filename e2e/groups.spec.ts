// SPDX-License-Identifier: AGPL-3.0-or-later
// The group control panel (#141). The rules and the e-mails are covered by the server's tests;
// here, what members, group moderators and guests see and can press.
import { type Browser, expect, test } from "@playwright/test";
import { expectNoAxeViolations, guardCsp, signIn } from "./helpers.ts";

guardCsp();
test.use({ locale: "en-US" });

const PASSWORD = "postmodem-demo";
const ADMIN_PASSWORD = process.env.PM_ADMIN_PASSWORD;
test.skip(!ADMIN_PASSWORD, "needs an administrator (PM_ADMIN_PASSWORD)");
const unique = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;

async function as(browser: Browser, name: string, password: string, js = true) {
  const context = await browser.newContext({ locale: "en-US", javaScriptEnabled: js });
  const page = await context.newPage();
  await signIn(page, name, password);
  return page;
}

for (const js of [true, false])
  test(`members ask, a group moderator answers${js ? "" : ", without JavaScript"}`, async ({
    browser,
    page: guest,
  }) => {
    const name = `Translators ${unique()}`;
    const admin = await as(browser, "Admin", ADMIN_PASSWORD!, js);
    await admin.goto("/admin/groups");
    const create = admin.locator("form[action='?/create']");
    await create.getByLabel("Name").fill(name);
    await create.getByRole("button", { name: "Create" }).click();
    const section = admin.getByRole("region", { name });
    await section.getByLabel("Add a member (username)").fill("Ola");
    await section.getByLabel("group moderator").check();
    await section.getByRole("button", { name: "Add" }).click();
    await expect(section).toContainText("Ola · group moderator");
    const path = (await section
      .getByRole("link", { name: "The group's page: members and requests" })
      .getAttribute("href"))!;

    // Guests see the group and are asked to sign in.
    await guest.goto(path);
    await expect(guest.getByRole("link", { name: "Sign in to join" })).toBeVisible();

    const fan = await as(browser, "retro_fan", PASSWORD, js);
    await fan.getByRole("link", { name: "Groups", exact: true }).click();
    await fan.getByRole("link", { name }).click();
    await fan.getByRole("button", { name: "Ask to join" }).click();
    await expect(fan.getByRole("status")).toHaveText("Your request has been sent.");
    await expect(fan.getByRole("heading", { name: "Requests to join" })).toHaveCount(0);
    if (js) await expectNoAxeViolations(fan);

    const ola = await as(browser, "Ola", PASSWORD, js);
    await ola.goto("/groupcp.php");
    const row = ola.getByRole("row", { name: new RegExp(name) });
    await expect(row).toContainText("1 request to answer");
    if (js) await expectNoAxeViolations(ola);
    await row.getByRole("link", { name }).click();
    if (js) await expectNoAxeViolations(ola);
    await ola.getByRole("button", { name: "Accept retro_fan" }).click();
    await expect(ola.getByRole("status")).toHaveText("retro_fan is now a member.");
    // A group moderator isn't an administrator, and doesn't remove a moderator.
    await expect(ola.getByRole("button", { name: "Remove Ola from the group" })).toHaveCount(0);
    expect((await ola.goto("/admin/groups"))?.status()).toBe(403);
    await ola.goto(path);
    await ola.getByLabel("Add a member (username)").fill("nobody-here");
    await ola.getByRole("button", { name: "Add" }).click();
    await expect(ola.getByRole("alert")).toHaveText("There's no active member with that name.");

    await fan.goto(path);
    await fan.getByRole("button", { name: "Leave the group" }).click();
    await expect(fan.getByRole("status")).toHaveText("You have left the group.");

    // Open: in at once. Hidden: gone for everyone outside, guests included.
    await section.getByLabel("Kind").selectOption("open");
    await section.getByRole("button", { name: "Save" }).click();
    await fan.goto(path);
    await fan.getByRole("button", { name: "Join the group" }).click();
    await expect(fan.getByRole("status")).toHaveText("You have joined the group.");
    await section.getByLabel("Kind").selectOption("hidden");
    await section.getByRole("button", { name: "Save" }).click();
    await expect(section).toContainText("hidden");
    expect((await guest.goto(path))?.status()).toBe(404);
    await fan.goto(path);
    await fan.getByRole("button", { name: "Leave the group" }).click();
    await expect(fan).toHaveURL(/\/groupcp\.php$/);
    await expect(fan.getByRole("link", { name })).toHaveCount(0);
    for (const p of [admin, fan, ola]) await p.context().close();
  });
