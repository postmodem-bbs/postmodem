// SPDX-License-Identifier: AGPL-3.0-or-later
// A member's profile, preferences and account deletion, shared by /account (the member's own)
// and /admin/users/[id] (an admin editing someone else's, #136), so both pages check and save
// them the same way.

import {
  allowBbcode,
  allowSmilies,
  attachSignature,
  boardDateFormat,
  boardTimeZone,
  DATE_FORMATS,
  defaultLocale,
  deleteAccount,
  deletedMemberPosts,
  hideOnline,
  type Id,
  isTimeZone,
  memberEmail,
  TIME_ZONES,
  type User,
} from "@postmodem/core";
import { SUPPORTED, translator } from "@postmodem/i18n";
import { z } from "zod";
import { formatDateTime } from "#lib/format.ts";
import { releaseAvatar } from "./avatars.ts";
import { dateFormat, language } from "./platform.ts";
import { fieldInputs, monthNames, readFieldInputs, writeFieldInputs } from "./profile-fields.ts";
import { readerOf } from "./reader.ts";
import { signatureProblem, signatureRules } from "./signatures.ts";
import { editorSmilies } from "./smilies.ts";

type Ctx = App.Locals["ctx"];

/**
 * The Notifications section's preferences (the core's, then packages'), as the form shows
 * them: a checkbox for a boolean, a choice of options for an enum.
 */
async function notificationChoices(ctx: Ctx, userId: Id) {
  const prefs = await ctx.platform.preferences.forReader(userId, undefined);
  return ctx.platform.preferences.section("notifications").map((def) => {
    const label = `pref-${def.key.replace(/\./g, "-")}`;
    const options = def.schema instanceof z.ZodEnum ? (def.schema.options as string[]) : null;
    return { key: def.key, label, value: prefs.get(def) as string | boolean, options };
  });
}

/** The Profile form: the board's profile fields (#150), signature, notifications and privacy. */
export async function profileSection(locals: App.Locals, user: User) {
  const { ctx } = locals;
  const signatures = signatureRules(ctx.settings);
  const prefs = await ctx.platform.preferences.forReader(user.id, undefined);
  return {
    fields: await fieldInputs(locals, user.id),
    months: monthNames(locals.locale),
    values: {
      signature: user.signatureSource,
      notifyPm: user.notifyPm,
      autoWatch: user.autoWatch,
      allowEmail: user.allowEmail,
      hideOnline: prefs.get(hideOnline),
      // What the posting form's switches start with (#140).
      attachSignature: prefs.get(attachSignature),
      allowBbcode: prefs.get(allowBbcode),
      allowSmilies: prefs.get(allowSmilies),
    },
    memberEmail: ctx.settings.get(memberEmail),
    notifications: await notificationChoices(ctx, user.id),
    // With signatures off (#135) the member's is kept, but neither shown nor editable.
    signatures: signatures.shown,
    signatureMax: signatures.max,
    smilies: signatures.shown ? await editorSmilies(ctx) : null,
    signatureHtml:
      user.signatureSource && signatures.shown
        ? await ctx.renderer.preview(user.signatureSource, readerOf(locals))
        : "",
  };
}
export type ProfileSection = Awaited<ReturnType<typeof profileSection>>;

/** Checks and saves the Profile form; the errors and what was typed, if it can't be saved. */
export async function saveProfile(locals: App.Locals, user: User, form: FormData) {
  const { ctx } = locals;
  const fields = readFieldInputs(locals, user.id, form);
  // With signatures off the form has no signature field, and the stored one stays (#135).
  const rules = signatureRules(ctx.settings);
  const editSignature = rules.shown;
  const signature = editSignature
    ? String(form.get("signature") ?? "").replace(/\r\n/g, "\n")
    : user.signatureSource;
  const errors: Record<string, string> = { ...fields.problems };
  if (editSignature && signatureProblem(user.signatureSource, signature, rules)) errors.signature = "long";
  const values = { signature, fields: fields.typed };
  const { preferences } = ctx.platform;
  const chosen = preferences.section("notifications").map((def) => ({
    def,
    value: typeof def.default === "boolean" ? form.get(def.key) === "on" : String(form.get(def.key) ?? ""),
  }));
  for (const { def, value } of chosen) if (!def.schema.safeParse(value).success) errors[def.key] = "invalid";
  if (Object.keys(errors).length) return { errors, values };
  for (const { def, value } of chosen) await preferences.set(user.id, def.key, value);
  // The signature's box is missing while the board has signatures off (#135): keep the choice.
  for (const def of [hideOnline, allowBbcode, allowSmilies, ...(editSignature ? [attachSignature] : [])])
    await preferences.set(user.id, def.key, form.get(def.key.replace("core.", "")) === "on");
  await writeFieldInputs(locals, user.id, fields.changes);
  await ctx.db.repos.users.update(user.id, {
    ...(editSignature ? { signatureSource: signature } : {}),
    notifyPm: form.get("notifyPm") === "on",
    autoWatch: form.get("autoWatch") === "on",
    allowEmail: form.get("allowEmail") === "on",
  });
  return null;
}

/** Time zones as the picker shows them: grouped by region ("Europe/Warsaw" under Europe). */
const ZONE_GROUPS = (() => {
  const groups = new Map<string, string[]>();
  for (const zone of TIME_ZONES) {
    const region = zone.includes("/") ? zone.slice(0, zone.indexOf("/")) : "";
    groups.set(region, [...(groups.get(region) ?? []), zone]);
  }
  return [...groups].map(([region, zones]) => ({ region, zones }));
})();

/**
 * phpBB2's date, time zone and language choices (#129), with an example of each date format,
 * in the language of whoever is looking at the form.
 */
export async function regionalSection(locals: App.Locals, user: User) {
  const { settings, platform } = locals.ctx;
  const prefs = await platform.preferences.forReader(user.id, undefined);
  const timezone = user.timezone;
  const zone = isTimeZone(timezone) ? timezone : settings.get(boardTimeZone);
  const now = Date.now();
  const example = (style: (typeof DATE_FORMATS)[number]) =>
    formatDateTime(now, { locale: locals.locale, timeZone: zone, style });
  return {
    language: prefs.get(language),
    languages: [...SUPPORTED],
    timezone: isTimeZone(timezone) ? timezone : "",
    boardTimeZone: settings.get(boardTimeZone),
    zoneGroups: ZONE_GROUPS,
    dateFormat: prefs.get(dateFormat),
    boardDateExample: example(settings.get(boardDateFormat)),
    dateExamples: DATE_FORMATS.map((style) => ({ style, example: example(style) })),
  };
}
export type RegionalSection = Awaited<ReturnType<typeof regionalSection>>;

/** Checks and saves the regional form; the errors, if it can't be saved. */
export async function saveRegional(ctx: Ctx, userId: Id, form: FormData) {
  const lang = String(form.get("language") ?? "");
  const zone = String(form.get("timezone") ?? "");
  const style = String(form.get("dateFormat") ?? "");
  const errors: Record<string, string> = {};
  if (!language.schema.safeParse(lang).success) errors.language = "invalid";
  if (zone !== "" && !isTimeZone(zone)) errors.timezone = "invalid";
  if (!dateFormat.schema.safeParse(style).success) errors.dateFormat = "invalid";
  if (Object.keys(errors).length) return errors;
  const { preferences } = ctx.platform;
  await preferences.set(userId, language.key, lang);
  await preferences.set(userId, dateFormat.key, style);
  // Empty: the board's time zone, which follows the board if an admin changes it.
  await ctx.db.repos.users.update(userId, { timezone: zone || null });
  return null;
}

/**
 * Deletes a member's account (ADR 0023), by the member or by an admin (`actorId`): posts stay
 * or go by the board's setting, and everything personal goes, packages' data included.
 */
export async function eraseMember(ctx: Ctx, user: User, actorId: Id | null) {
  // Posts are credited to "Deleted user" in the board's language, like phpBB2 stored a name.
  const deletedName = translator(ctx.settings.get(defaultLocale))("deleted-user");
  await ctx.db.repos.transaction(async (tx) => {
    await deleteAccount(tx, user, { posts: ctx.settings.get(deletedMemberPosts), deletedName, actorId });
    await ctx.packages.erasePersonal(user.id, tx);
  });
  // The platform services' data about the member goes too (preferences, user fields, and
  // documents they wrote; posts stay or go by the board's setting above).
  await ctx.db.platform.preferences.deleteAll(user.id);
  await ctx.platform.fields.removeEntity("user", user.id);
  await ctx.db.platform.docs.removeByAuthor(user.id);
  // Their uploaded avatar's file, unless someone else uses the same image.
  await releaseAvatar(ctx.config.dataDir, ctx.db.repos, user.avatar);
  ctx.log.info("account deleted", { userId: user.id, by: actorId });
}

/** Whether deleting an account keeps its posts (shown before the button). */
export const postsKept = (ctx: Ctx) => ctx.settings.get(deletedMemberPosts) === "keep";
