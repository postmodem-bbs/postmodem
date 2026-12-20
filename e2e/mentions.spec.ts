// SPDX-License-Identifier: AGPL-3.0-or-later
// Mentions in posts (#40, ADR 0032): the link in the preview and the post, and the e-mail.
import { expect, test } from "@playwright/test";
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

test("a mention links to the member and e-mails them; a quote of it doesn't", async ({
  page,
  browser,
  baseURL,
  ignoreHTTPSErrors,
}) => {
  test.skip(!MAILPIT, "needs Mailpit (PM_MAILPIT_URL)");
  const name = `mention${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
  const address = `${name}@example.org`;
  const member = await browser.newPage({ baseURL, ignoreHTTPSErrors });
  try {
    await registerMember(member, name);
    const confirmation = await latestMail(address);
    await member.goto(linkIn(confirmation.text, "/verify"));
    await member.getByRole("button", { name: "Confirm and sign in" }).click();
    await expect(member.locator(".site-header")).toContainText(`Signed in as ${name}`);
    await member.goto("/account");
    await expect(member.getByLabel("E-mail when someone mentions me (@name)")).toBeChecked();

    await signIn(page, "retro_fan", "postmodem-demo");
    await page.goto("/posting.php?mode=newtopic&f=4");
    await page.getByLabel("Topic title").fill(`Mention ${name}`);
    await page.getByRole("textbox", { name: "Message" }).fill(`Hello @${name}, and @nobody-${name}!`);
    await page.getByRole("button", { name: "Preview" }).click();
    await expect(page.locator(".preview").getByRole("link", { name: `@${name}` })).toBeVisible();
    await page.getByRole("button", { name: "Post", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText(`Mention ${name}`);
    await expectNoAxeViolations(page);

    const mail = await latestMail(address, { after: confirmation.id });
    expect(mail.subject).toContain(`retro_fan mentioned you in "Mention ${name}"`);
    const sent = await mailCount(address);

    // Quoting the post names the member again, but doesn't write to them.
    await page.locator("article.post").first().getByRole("link", { name: "Quote" }).click();
    await expect(page.getByRole("textbox", { name: "Message" })).toHaveValue(/\[quote="retro_fan"\]/);
    await page.getByRole("button", { name: "Post", exact: true }).click();
    const posts = page.locator("article.post");
    await expect(posts).toHaveCount(2);
    expect(await mailCount(address)).toBe(sent);

    await posts
      .first()
      .getByRole("link", { name: `@${name}`, exact: true })
      .click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText(name);
  } finally {
    await member.close();
  }
});
