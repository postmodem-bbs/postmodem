<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- The Profile form: fields, signature, notifications and privacy. A member's own on /account,
     anyone's on /admin/users/[id] (#136); both pages have a "profile" action. -->
<script lang="ts">
  import type { Translate } from "@postmodem/i18n";
  import type { ProfileSection } from "#lib/server/members.ts";

  interface FormResult {
    section?: string;
    saved?: boolean;
    errors?: Record<string, string>;
    values?: { location: string; website: string; signature: string };
  }
  let { profile, form, t }: { profile: ProfileSection; form: FormResult | null | undefined; t: Translate } = $props();
  const errors = $derived(form?.section === "profile" ? (form.errors ?? {}) : {});
  const v = $derived({ ...profile.values, ...(form?.section === "profile" ? form.values : {}) });
</script>

<form method="POST" action="?/profile" class="panel form" novalidate>
  <h2>{t("account-profile")}</h2>
  {#if form?.section === "profile" && form.saved}<p class="notice" role="status">{t("account-saved")}</p>{/if}
  <label for="location">{t("post-author-from")}</label>
  <input id="location" name="location" maxlength="100" defaultValue={v.location} autocomplete="address-level2" />
  <label for="website">{t("profile-website")}</label>
  <input
    id="website"
    name="website"
    type="url"
    maxlength="200"
    defaultValue={v.website}
    autocomplete="url"
    aria-invalid={errors.website ? "true" : undefined}
    aria-describedby={errors.website ? "website-error" : undefined}
  />
  {#if errors.website}<p class="field-error" id="website-error">{t("account-error-website")}</p>{/if}
  {#if profile.signatures}
    <label for="signature">{t("account-signature")}</label>
    <textarea
      id="signature"
      name="signature"
      rows="4"
      maxlength={profile.signatureMax}
      aria-invalid={errors.signature ? "true" : undefined}
      aria-describedby={errors.signature ? "signature-error signature-hint" : "signature-hint"}>{v.signature}</textarea>
    <p class="muted" id="signature-hint">{t("posting-bbcode-hint")}</p>
    {#if errors.signature}<p class="field-error" id="signature-error">{t("account-error-signature", { max: profile.signatureMax })}</p>{/if}
    {#if profile.signatureHtml}
      <div class="signature-preview">
        <p class="muted">{t("account-signature-now")}</p>
        <!-- Rendered by @postmodem/markup: allow-listed, sanitised HTML (ADR 0014). -->
        <div class="post-signature">{@html profile.signatureHtml}</div>
      </div>
    {/if}
  {/if}
  <fieldset>
    <legend>{t("account-notifications")}</legend>
    <label class="check"><input type="checkbox" name="notifyPm" checked={v.notifyPm} /> {t("account-notify-pm")}</label>
    <label class="check"><input type="checkbox" name="autoWatch" checked={v.autoWatch} /> {t("account-auto-watch")}</label>
    {#if profile.memberEmail}
      <label class="check"><input type="checkbox" name="allowEmail" checked={v.allowEmail} /> {t("account-allow-email")}</label>
    {/if}
    {#each profile.notifications as pref (pref.key)}
      {#if pref.options}
        <fieldset class="choices">
          <legend>{t(pref.label)}</legend>
          {#each pref.options as option (option)}
            <label class="check"><input type="radio" name={pref.key} value={option} checked={pref.value === option} /> {t(`${pref.label}-${option}`)}</label>
          {/each}
        </fieldset>
      {:else}
        <label class="check"><input type="checkbox" name={pref.key} checked={pref.value === true} /> {t(pref.label)}</label>
      {/if}
    {/each}
  </fieldset>
  <fieldset>
    <legend>{t("account-privacy")}</legend>
    <label class="check"><input type="checkbox" name="hideOnline" checked={v.hideOnline} /> {t("account-hide-online")}</label>
  </fieldset>
  <div class="actions"><button type="submit">{t("posting-save")}</button></div>
</form>
