// SPDX-License-Identifier: AGPL-3.0-or-later
// The admin panel v0 (M2 slice 8). CI gives the demo board's Admin a password through
// `postmodem user set-password` and passes it as PM_ADMIN_PASSWORD; without it these skip.
// Nothing here bans, resets or edits a demo member (other specs sign in as them in parallel).
import { isIP } from "node:net";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import {
  ESSENTIALS,
  enablePackage,
  expectNoAxeViolations,
  guardCsp,
  registerMember,
  signIn,
  waitForRefresh,
} from "./helpers.ts";

guardCsp();
test.use({ locale: "en-US" });

const ADMIN_PASSWORD = process.env.PM_ADMIN_PASSWORD;
const unique = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;

async function asAdmin(page: Page, path: string) {
  await signIn(page, "Admin", ADMIN_PASSWORD!);
  await page.goto(path);
}

test("guests sign in first and members without admin rights get a 403", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login\.php\?redirect=%2Fadmin/);
  expect((await page.request.get("/admin/client-address", { maxRedirects: 0 })).status()).toBe(303);
  await signIn(page, "retro_fan", "postmodem-demo");
  await expect(page.locator(".site-header").getByRole("link", { name: "Admin", exact: true })).toHaveCount(0);
  expect((await page.goto("/admin/settings"))?.status()).toBe(403);
  expect((await page.request.get("/admin/client-address")).status()).toBe(403);
});

test.describe("as the administrator", () => {
  test.skip(!ADMIN_PASSWORD, "needs PM_ADMIN_PASSWORD (CI sets the demo Admin's password)");

  test("the address diagnostic reports the board's resolved address", async ({ page }) => {
    await asAdmin(page, "/admin");
    const normal = await page.request.get("/admin/client-address");
    expect(normal.ok()).toBe(true);
    expect(normal.headers()["cache-control"]).toBe("no-store");
    const address = (await normal.text()).trim();
    expect(isIP(address)).toBeGreaterThan(0);

    const forwarded = await page.request.get("/admin/client-address", {
      headers: { "x-forwarded-for": "192.0.2.17", "x-postmodem-client-address": "192.0.2.18" },
    });
    expect((await forwarded.text()).trim()).toBe(address);
  });

  // Both save the whole settings form, which writes every field as the page loaded it: run in
  // parallel, one put back the signature limit the other had just raised (#214).
  test.describe("board settings", () => {
    test.describe.configure({ mode: "default" });

    test("overview, settings and the audit log", async ({ page }) => {
      await asAdmin(page, "/");
      await page.locator(".site-header").getByRole("link", { name: "Admin", exact: true }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Admin panel");
      await expectNoAxeViolations(page);

      await page
        .getByRole("navigation", { name: "Admin sections" })
        .getByRole("link", { name: "Board settings" })
        .click();
      await expectNoAxeViolations(page);
      const description = page.getByLabel("Description");
      const before = await description.inputValue();
      await description.fill(`Opis ${unique()}`);
      await page.getByRole("button", { name: "Save" }).click();
      await expect(page.getByRole("status")).toHaveText("Saved.");
      await page.getByLabel("Posts per member and hour (0: no limit)").fill("-5");
      await page.getByRole("button", { name: "Save" }).click();
      await expect(page.getByRole("alert")).toBeVisible();
      await page.goto("/admin/settings");
      await page.getByLabel("Description").fill(before);
      await page.getByRole("button", { name: "Save" }).click();

      await page.goto("/admin/audit");
      await expect(page.locator("table.audit")).toContainText("settings.changed");
      await expectNoAxeViolations(page);
    });

    test("signature settings: the limit reaches the members' form (#135)", async ({ page }) => {
      // Raised and put back: lowering it or switching signatures off would race other specs
      // that save signatures on the same board (the switch is covered by signatures.test.ts).
      await asAdmin(page, "/admin/settings");
      await expect(page.getByRole("checkbox", { name: /Members may have a signature/ })).toBeChecked();
      const limit = page.getByLabel(/Longest signature, in characters/);
      await expect(limit).toHaveValue("1000");
      const setLimit = async (value: string) => {
        await page.goto("/admin/settings");
        await limit.fill(value);
        await page.getByRole("button", { name: "Save" }).click();
        await expect(page.getByRole("status")).toHaveText("Saved.");
      };
      await setLimit("1234");
      try {
        // The stack board's other web process reads settings every few seconds.
        await expect(async () => {
          await page.goto("/account");
          await expect(page.getByRole("textbox", { name: "Signature" })).toHaveAttribute(
            "maxlength",
            "1234",
            { timeout: 1_000 },
          );
        }).toPass({ timeout: 20_000 });
      } finally {
        await setLimit("1000");
      }
    });
  });

  test("forums: create, rename and delete an empty one", async ({ page }) => {
    const title = `Testowe ${unique()}`;
    await asAdmin(page, "/admin/forums");
    await expectNoAxeViolations(page);
    const create = page.locator("form[action='?/create']");
    await create.getByLabel("Title").fill(title);
    await create.getByLabel("Inside").selectOption({ label: "Ogólne" });
    await create.getByRole("button", { name: "Create" }).click();
    // Rows by their summary line: every row's "Inside" list names every forum.
    const row = (text: string) =>
      page.locator(".admin-tree > li").filter({ has: page.locator("summary", { hasText: text }) });
    const item = row(title);
    await expect(item).toBeVisible();
    await item.locator("summary").click();
    const edit = item.locator("form[action='?/update']");
    await edit.getByLabel("Title").fill(`${title} (zmienione)`);
    await edit.getByRole("button", { name: "Save" }).click();
    const renamed = row(`${title} (zmienione)`);
    await renamed.locator("summary").click();
    await renamed.getByRole("button", { name: "Delete (only when empty)" }).click();
    await expect(row(title)).toHaveCount(0);
    // A forum with topics refuses.
    const hydepark = row("Hydepark");
    await hydepark.locator("summary").click();
    await hydepark.getByRole("button", { name: "Delete (only when empty)" }).click();
    await expect(page.getByRole("alert")).toContainText("Only empty forums");
  });

  test.describe("package switches", () => {
    test.describe.configure({ mode: "default" });

    test("trash destinations hide moderator deletes until an administrator restores them", async ({
      page,
      browser,
    }) => {
      await asAdmin(page, "/admin/packages");
      await enablePackage(page, /Trash bin/);

      await page.goto("/admin/forums");
      const suffix = unique();
      const source = `Trash source ${suffix}`;
      const destination = `Trash destination ${suffix}`;
      const row = (title: string) =>
        page.locator(".admin-tree > li").filter({
          has: page.locator("summary").getByText(title, { exact: true }),
        });
      for (const title of [source, destination]) {
        const create = page.locator("form[action='?/create']");
        await create.getByLabel("Title").fill(title);
        await create.getByRole("button", { name: "Create" }).click();
        await expect(row(title)).toBeVisible();
      }
      const sourceRow = row(source);
      await sourceRow.locator("summary").click();
      const settings = sourceRow.locator("form[action='?/trash']");
      await settings.getByLabel("Trash destination").selectOption({ label: destination });
      await settings.getByRole("button", { name: "Save" }).click();
      await expect(page.getByRole("status")).toHaveText("Saved.");

      const sourceTrash = await sourceRow.locator("a[href^='/admin/forums/trash?']").getAttribute("href");
      const destinationTrash = await row(destination)
        .locator("a[href^='/admin/forums/trash?']")
        .getAttribute("href");
      const sourceId = new URL(sourceTrash!, page.url()).searchParams.get("forum")!;
      const topicTitle = `Recover this ${suffix}`;
      await page.goto(`/posting.php?mode=newtopic&f=${sourceId}`);
      await page.getByLabel("Topic title").fill(topicTitle);
      await page.getByLabel("Message").fill("This text should survive the trip.");
      await page.getByRole("button", { name: "Post" }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(topicTitle);
      const topicUrl = page.url();
      await page.getByRole("link", { name: "Moderate" }).first().click();
      await page.getByRole("checkbox", { name: /delete this topic/ }).check();
      await page.getByRole("button", { name: "Delete topic" }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(source);
      const guest = await browser.newContext({ javaScriptEnabled: false });
      try {
        const publicPage = await guest.newPage();
        expect((await publicPage.goto(topicUrl))?.status()).toBe(404);
      } finally {
        await guest.close();
      }

      await page.goto(destinationTrash!);
      await expectNoAxeViolations(page);
      await page.getByLabel(`Restore “${topicTitle}” to`).selectOption(sourceId);
      await page.getByRole("button", { name: "Restore topic" }).click();
      await expect(page.getByRole("status")).toHaveText("Topic restored.");
      expect((await page.goto(topicUrl))?.status()).toBe(200);
      await expect(page.getByText("This text should survive the trip.")).toBeVisible();
    });

    test("an enabled package's settings are a form with their limits (#126)", async ({ page }) => {
      await asAdmin(page, "/admin/packages");
      await enablePackage(page, /^Edit policy/);
      await page.goto("/admin/packages");
      await page.getByRole("link", { name: "Settings: Edit policy" }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings: Edit policy");
      await expectNoAxeViolations(page);
      const minutes = page.getByLabel(/^Minutes in which members can edit/);
      const save = page.getByRole("button", { name: "Save" });

      // An emptied field isn't 0, which would lift the limit.
      for (const bad of ["", "525601"]) {
        await minutes.fill(bad);
        await save.click();
        await expect(page.getByRole("alert")).toHaveText("Please correct the fields marked below.");
        await expect(minutes).toHaveAccessibleDescription(/Enter a number from 0 to 525,600\./);
        await expect(minutes).toHaveValue(bad);
      }
      await expectNoAxeViolations(page);

      // A year: long enough not to get in the way of specs that edit posts.
      try {
        await minutes.fill("525600");
        await save.click();
        await expect(page.getByRole("status")).toHaveText("Saved.");
        await page.goto(page.url());
        await expect(minutes).toHaveValue("525600");
        await page.goto("/admin/audit");
        await expect(
          page.getByRole("row", { name: /settings\.changed.*edit-policy\.windowMinutes/ }).first(),
        ).toBeVisible();
      } finally {
        await page.goto("/admin/packages/edit-policy");
        await minutes.fill("0");
        await save.click();
        await expect(page.getByRole("status")).toBeVisible();
      }
    });

    test("IP history records an enabled member sign-in and requires admin access", async ({
      page,
      browser,
    }) => {
      await asAdmin(page, "/admin/packages");
      await enablePackage(page, /^IP logging/);

      const member = await browser.newPage({ locale: "en-US", baseURL: new URL(page.url()).origin });
      try {
        await signIn(member, "retro_fan", "postmodem-demo");
        await page.goto("/admin/users?q=retro_fan");
        await page.getByRole("link", { name: "IP history" }).click();
        await expect(page.getByRole("row", { name: /Sign-in/ }).first()).toBeVisible();
        await expectNoAxeViolations(page);
        expect((await member.goto(page.url()))?.status()).toBe(403);
      } finally {
        await member.close();
      }
    });
  });

  test("groups and permissions, with the simulator", async ({ page }) => {
    const group = `Testerzy ${unique()}`;
    await asAdmin(page, "/admin/groups");
    await expectNoAxeViolations(page);
    const create = page.locator("form[action='?/create']");
    await create.getByLabel("Name").fill(group);
    await create.getByRole("button", { name: "Create" }).click();
    const section = page.getByRole("region", { name: group });
    await section.getByLabel("Add a member (username)").fill("retro_fan");
    await section.getByRole("button", { name: "Add" }).click();
    await expect(page.getByRole("region", { name: group })).toContainText("retro_fan");
    await page
      .getByRole("region", { name: group })
      .getByRole("button", { name: `Remove retro_fan from ${group}` })
      .click();
    await expect(page.getByRole("region", { name: group })).toContainText("No members.");

    await page.goto("/admin/permissions?who=guest&cap=node.read&node=9");
    await expect(page.getByRole("status")).toContainText("Not allowed");
    await expectNoAxeViolations(page);
    await page.goto("/admin/permissions?who=Ola&cap=node.read&node=9");
    await expect(page.getByRole("status")).toContainText("Allowed");
  });

  test("ranks: an image upload, a special rank on posts and profiles (#130)", async ({ page }) => {
    const title = `Crew ${unique()}`;
    const member = "Łukasz Żółć";
    // A 1×1 PNG.
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "base64",
    );
    await asAdmin(page, "/admin/ranks");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ranks");
    await expectNoAxeViolations(page);

    const create = page.locator("form[action='?/create']");
    await create.getByLabel("Title").fill(title);
    await create.getByLabel("Special: given to members one by one").check();
    await create
      .getByLabel("Image", { exact: true })
      .setInputFiles({ name: "crew.png", mimeType: "image/png", buffer: png });
    await create.getByRole("button", { name: "Create" }).click();
    const section = page.getByRole("region", { name: title });
    await expect(section.getByRole("heading")).toContainText("special, 0 members");

    try {
      // Something that only claims to be an image is refused.
      await section.getByText("Edit", { exact: true }).click();
      await section.getByLabel("Image", { exact: true }).setInputFiles({
        name: "evil.png",
        mimeType: "image/png",
        buffer: Buffer.from("<svg onload=alert(1)>"),
      });
      await section.getByRole("button", { name: "Save" }).click();
      await expect(page.getByRole("region", { name: title }).getByRole("alert")).toHaveText(
        "The image must be a PNG, GIF, JPEG or WebP file.",
      );

      const assign = page.locator("form[action='?/assign']");
      await assign.getByLabel("Member (username)").fill(member);
      await assign.getByLabel("Rank", { exact: true }).selectOption({ label: title });
      await assign.getByRole("button", { name: "Give rank" }).click();
      await expect(page.getByRole("status")).toHaveText(`${member} now has the rank ${title}.`);

      // The profile, and the author card of a topic the member started, show the rank and its image.
      await page.goto("/memberlist.php");
      await page.getByRole("link", { name: member, exact: true }).click();
      await expect(page.locator(".profile-card .rank")).toHaveText(title);
      const image = page.locator(".profile-card .rank img");
      const src = (await image.getAttribute("src")) ?? "";
      expect(src).toMatch(/^\/ranks\/upload\/[0-9a-f]{32}\.png$/);
      const served = await page.request.get(src);
      expect(served.headers()["content-type"]).toBe("image/png");
      await page.locator(".recent-topics a").first().click();
      await expect(page.locator(".post").first().locator(".post-author .rank")).toContainText(title);
    } finally {
      await page.goto("/admin/ranks");
      await page
        .getByRole("region", { name: title })
        .getByRole("button", { name: `Delete the rank ${title}` })
        .click();
      await expect(page.getByRole("region", { name: title })).toHaveCount(0);
    }
  });

  test("avatar gallery: add an image, a member picks it, deleting takes it away (#131)", async ({ page }) => {
    const category = `e2e ${unique()}`;
    await asAdmin(page, "/admin/avatars");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Avatar gallery");
    const add = page.locator("form[action='?/add']");
    await add.getByLabel("Category").fill(category);
    await add
      .getByLabel("Image")
      .setInputFiles(
        join(import.meta.dirname, "../apps/server/src/lib/server/fixtures/images/anim-32x32.gif"),
      );
    await add.getByRole("button", { name: "Create" }).click();
    const section = page.locator(".panel", { has: page.getByRole("heading", { name: category }) });
    await expect(section.getByRole("img")).toHaveCount(1);
    await expectNoAxeViolations(page);

    // The admin is a member too: pick it on the account page.
    await page.goto(`/account?gallery=${encodeURIComponent(category)}#avatar`);
    const pick = page.locator("form[action='?/avatarGallery']");
    await pick.getByRole("radio").first().check();
    await pick.getByRole("button", { name: "Use this avatar" }).click();
    await expect(page.locator(".avatar-panel").getByRole("img", { name: "Your avatar" })).toBeVisible();

    await page.goto("/admin/avatars");
    await expect(section).toContainText("used by 1 member");
    await section.getByRole("button", { name: /^Delete / }).click();
    await expect(page.getByRole("heading", { name: category })).toHaveCount(0);
    await page.goto("/account");
    await expect(page.locator(".avatar-panel").getByText("You have no avatar.")).toBeVisible();
  });

  test("avatar gallery: the page keeps its place while the images load (#214)", async ({ page }) => {
    // Held back, not timed: the images have no size of their own until they are released.
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/avatars/gallery/**", async (route) => {
      await held;
      await route.continue();
    });
    const image = page.locator(".avatar-gallery img").first();
    try {
      // Not the load event: Firefox may ask for the images before it, and it would wait for them.
      await signIn(page, "Admin", ADMIN_PASSWORD!);
      await page.goto("/account", { waitUntil: "domcontentloaded" });
      await image.scrollIntoViewIfNeeded();
      expect(await image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(0);
      const box = await image.boundingBox();
      expect([box?.width, box?.height]).toEqual([80, 80]);
    } finally {
      release();
    }
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    const box = await image.boundingBox();
    expect([box?.width, box?.height]).toEqual([80, 80]);
  });

  test("bans and invites", async ({ page }) => {
    await asAdmin(page, "/admin/access");
    await expectNoAxeViolations(page);
    // 203.0.113.* is a documentation range: no test client has it.
    const ban = page.locator("form[action='?/ban']");
    await ban.getByLabel("Address or pattern").fill("not an ip!");
    await ban.getByRole("button", { name: "Ban" }).click();
    await expect(page.getByRole("alert")).toHaveText("That isn't a valid IP or e-mail pattern.");
    const pattern = `203.0.113.${Math.floor(Math.random() * 250)}`;
    await page.locator("form[action='?/ban']").getByLabel("Address or pattern").fill(pattern);
    await page.locator("form[action='?/ban']").getByRole("button", { name: "Ban" }).click();
    await page.getByRole("button", { name: `Remove the ban on ${pattern}` }).click();
    await expect(page.getByRole("button", { name: `Remove the ban on ${pattern}` })).toHaveCount(0);

    await page.locator("form[action='?/invite']").getByLabel("Note (for you)").fill("e2e");
    await page.locator("form[action='?/invite']").getByRole("button", { name: "Create" }).click();
    await expect(page.locator(".invite-link")).toContainText("/register?invite=");
  });

  test("edit a member: rename, profile, rank, switch off and on, delete (#136)", async ({
    page,
    browser,
    baseURL,
    ignoreHTTPSErrors,
  }) => {
    // A member of its own: other specs sign in as the demo members in parallel.
    const name = `edit${unique()}`;
    const renamed = `${name}x`;
    const password = "a long enough passphrase";
    const member = await browser.newPage({ baseURL, ignoreHTTPSErrors });
    try {
      // Waits for the account to exist before the admin looks for it.
      await registerMember(member, name, { password });

      await asAdmin(page, `/admin/users?q=${name}`);
      const row = page.getByRole("region", { name });
      // With e-mail confirmation on, the account waits for it; an admin can activate it.
      if (await row.getByRole("button", { name: "Activate" }).count())
        await row.getByRole("button", { name: "Activate" }).click();
      await page
        .getByRole("region", { name })
        .getByRole("link", { name: `Edit ${name}` })
        .click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Edit member: ${name}`);
      await expectNoAxeViolations(page);

      // Registration's checks: a lookalike of an existing name is refused.
      await page.getByLabel("Username").fill("Adm1n");
      await page.getByRole("button", { name: "Save", exact: true }).first().click();
      await expect(
        page.getByText("This username, or one that looks just like it, is already taken."),
      ).toBeVisible();
      await page.getByLabel("Username").fill(renamed);
      await page.getByLabel("E-mail address").fill(`${renamed}@example.org`);
      await page.getByRole("button", { name: "Save", exact: true }).first().click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Edit member: ${renamed}`);

      await page.getByLabel("From", { exact: true }).fill("Gdańsk");
      await page.getByRole("button", { name: "Save", exact: true }).nth(1).click();
      await expect(page.getByRole("status")).toHaveText("Saved.");
      await page.getByLabel("Rank", { exact: true }).selectOption({ label: "VIP user" });
      await page.getByRole("button", { name: "Save rank" }).click();
      await expect(page.getByLabel("Rank", { exact: true })).toHaveValue(/\d+/);

      // The audit log keeps the old name.
      await page.goto("/admin/audit");
      await expect(page.getByText(`"from":"${name}"`).first()).toBeVisible();

      // Switched off: signed out, and the member can't sign in until it's switched back on.
      await signIn(member, renamed, password);
      await page.goto(`/admin/users?q=${renamed}`);
      await page
        .getByRole("region", { name: renamed })
        .getByRole("link", { name: `Edit ${renamed}` })
        .click();
      await page.getByRole("button", { name: "Switch the account off" }).click();
      await expect(page.getByText("Status: switched off by an admin.")).toBeVisible();
      await member.goto("/account");
      await expect(member).toHaveURL(/\/login\.php/);
      await signIn(member, renamed, password);
      await expect(member.getByRole("alert")).toContainText("This account can’t sign in right now.");
      await page.getByRole("button", { name: "Switch the account back on" }).click();
      await expect(page.getByText("Status: active.")).toBeVisible();
      await signIn(member, renamed, password);
      await member.goto("/account");
      await expect(member.getByLabel("From", { exact: true })).toHaveValue("Gdańsk");

      // Deleting needs the box ticked, then the account is gone.
      await page.getByRole("button", { name: "Delete the account" }).click();
      await expect(page.getByRole("alert")).toHaveText("Tick the box to confirm.");
      await page.getByLabel(`Yes, delete ${renamed}'s account for good`).check();
      await page.getByRole("button", { name: "Delete the account" }).click();
      await expect(page.getByRole("status")).toHaveText(`The account of ${renamed} has been deleted.`);
      await member.goto("/account");
      await expect(member).toHaveURL(/\/login\.php/);
    } finally {
      await member.close();
    }
  });

  test("profile fields: build them, members fill them in, staff-only ones, delete (#150)", async ({
    page,
    browser,
    baseURL,
    ignoreHTTPSErrors,
  }) => {
    // Fields of its own, named uniquely: other specs' forms show them while this runs.
    const id = unique();
    const [gg, born, note] = [`GG ${id}`, `Born ${id}`, `Note ${id}`];
    await asAdmin(page, "/admin/fields");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Profile fields");
    await expect(page.getByRole("region", { name: "From" })).toBeVisible();
    await expectNoAxeViolations(page);
    const create = page.locator("form[action='?/create']");
    const add = async (title: string, type: string, setUp?: () => Promise<void>) => {
      await create.getByLabel("Name").fill(title);
      await create.getByLabel("Type").selectOption(type);
      await setUp?.();
      await create.getByRole("button", { name: "Create" }).click();
      await expect(page.getByRole("region", { name: title })).toBeVisible();
    };
    await add(gg, "number", async () => {
      await create.getByLabel("Minimum").fill("1");
      await create.getByLabel("Signed-in members").check();
    });
    await add(born, "date");
    await add(note, "text", async () => {
      await create.getByLabel("Moderators and admins").check();
      await create.getByLabel("Admins only").check();
    });
    // The stack board's other web process learns of new fields with its next refresh.
    await waitForRefresh(page);

    const name = `fields${unique()}`;
    const password = "a long enough passphrase";
    // A context of its own (axe checks the member's form).
    const context = await browser.newContext({ baseURL, ignoreHTTPSErrors, locale: "en-US" });
    const member = await context.newPage();
    try {
      // Waits for the account to exist before the admin looks for it.
      await registerMember(member, name, { password });
      await page.goto(`/admin/users?q=${name}`);
      const row = page.getByRole("region", { name });
      if (await row.getByRole("button", { name: "Activate" }).count())
        await row.getByRole("button", { name: "Activate" }).click();

      // The staff-only field: an admin fills it in on the member's edit page.
      await page
        .getByRole("region", { name })
        .getByRole("link", { name: `Edit ${name}` })
        .click();
      await page.getByLabel(note, { exact: true }).fill("Met at the 2005 meetup");
      await page.locator("form[action='?/profile']").getByRole("button", { name: "Save" }).click();
      await expect(page.getByRole("status")).toHaveText("Saved.");

      await signIn(member, name, password);
      await member.goto("/account");
      const form = member.locator("form[action='?/profile']");
      await expect(form).toContainText("Met at the 2005 meetup");
      await expect(form).toContainText("Only the board's staff can change this.");
      await expect(form.getByLabel(note)).toHaveCount(0);
      await form.getByLabel(gg).fill("abc");
      const date = form.getByRole("group", { name: born });
      await date.getByLabel("Day", { exact: true }).selectOption("29");
      await date.getByLabel("Month", { exact: true }).selectOption({ label: "February" });
      await date.getByLabel("Year (optional)").fill("2001");
      await form.getByRole("button", { name: "Save" }).click();
      await expect(form.getByText("This isn't a valid value.")).toBeVisible();
      await expect(form.getByText("Choose a day and a month that exist")).toBeVisible();
      await expectNoAxeViolations(member);
      // What was typed stays, so only the mistakes need fixing.
      await expect(form.getByLabel(gg)).toHaveValue("abc");
      await form.getByLabel(gg).fill("1234567");
      await date.getByLabel("Year (optional)").fill("2000");
      await form.getByRole("button", { name: "Save" }).click();
      await expect(member.getByRole("status").first()).toHaveText("Saved.");

      // The profile: the number, and the birthday without the year.
      await member.goto(`/memberlist.php?mode=joined&order=DESC`);
      await member.getByRole("link", { name, exact: true }).click();
      const facts = member.locator("main dl").first();
      await expect(facts).toContainText("1234567");
      await expect(facts).toContainText("February 29");
      await expect(facts).not.toContainText("2000");
    } finally {
      await context.close();
    }

    // Deleting needs the box ticked, and takes every member's value with it.
    for (const title of [gg, born, note]) {
      const region = page.getByRole("region", { name: title });
      if (!(await region.count())) await page.goto("/admin/fields");
      const section = page.getByRole("region", { name: title });
      await section.getByText("Delete", { exact: true }).first().click();
      await section.getByLabel("Delete every member's value too.").check();
      await section.getByRole("button", { name: `Delete the field ${title}` }).click();
      await expect(page.getByRole("region", { name: title })).toHaveCount(0);
    }
  });

  test("an admin can't switch off or delete their own account (#136)", async ({ page }) => {
    await asAdmin(page, "/admin/users?q=Admin");
    await page.getByRole("region", { name: "Admin" }).getByRole("link", { name: "Edit Admin" }).click();
    await expect(page.getByText("You can't switch off your own account.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Switch the account off" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Delete the account" })).toHaveCount(0);
  });

  test("members and packages", async ({ page }) => {
    await asAdmin(page, "/admin/users?q=retro_fan");
    await expect(page.getByRole("region", { name: "retro_fan" })).toContainText("active");
    await expectNoAxeViolations(page);
    // An admin can't ban themselves.
    await page.goto("/admin/users?q=Admin");
    await page.getByRole("region", { name: "Admin" }).getByRole("button", { name: "Ban" }).click();
    await expect(page.getByRole("alert")).toHaveText("You can't ban yourself.");

    await page.goto("/admin/packages");
    await expect(
      page
        .getByRole("row", { name: /^Reports/ })
        .getByRole("button", { name: ESSENTIALS ? "Disable" : "Enable", exact: true }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test.describe("extension management without JavaScript", () => {
    test.use({ javaScriptEnabled: false });
    test("a package's settings save with the plain form (#126)", async ({ page }) => {
      // Not switched on here: vanilla.spec.ts checks that a vanilla board has no unread badges.
      test.skip(!ESSENTIALS, "unread-tracking is a package (essentials profile)");
      await asAdmin(page, "/admin/packages");
      await page.goto("/admin/packages/unread-tracking");
      const days = page.getByLabel("Days a post can count as unread");
      const save = page.getByRole("button", { name: "Save" });
      await days.fill("");
      await save.click();
      await expect(page.getByRole("alert")).toHaveText("Please correct the fields marked below.");
      // Longer than the default, so no spec's post stops counting as unread.
      for (const value of ["60", "30"]) {
        await days.fill(value);
        await save.click();
        await expect(page.getByRole("status")).toHaveText("Saved.");
        await page.goto("/admin/packages/unread-tracking");
        await expect(days).toHaveValue(value);
      }
    });

    test("lists built-in extensions and protects Classic", async ({ page }) => {
      await asAdmin(page, "/admin/packages");
      await expect(page.getByRole("row", { name: /^Classic/ })).toContainText("Built in");
      // The other themes are downloads (ADR 0031, #212): a new board lists none of them. CI
      // installs them later, after this spec, in "Check the downloadable themes".
      await expect(page.getByRole("row", { name: /^Library/ })).toHaveCount(0);
      const classic = page.getByRole("row", { name: /^Classic/ });
      await expect(classic).toContainText("Enabled");
      await expect(classic.getByRole("button")).toHaveCount(0);
      await expect(
        page.getByRole("row", { name: /^Modern/ }).getByRole("button", { name: "Disable" }),
      ).toBeVisible();
    });
  });
});
