<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- The Profile form: the board's profile fields, signature, notifications and privacy. A member's own on /account,
     anyone's on /admin/users/[id] (#136); both pages have a "profile" action. -->
<script lang="ts">
  import type { Translate } from "@postmodem/i18n";
  import type { ProfileSection } from "#lib/server/members.ts";
  import Editor from "./Editor.svelte";
  import FieldInputs from "./FieldInputs.svelte";

  interface FormResult {
    section?: string;
    saved?: boolean;
    errors?: Record<string, string>;
    values?: { signature: string; fields: Record<string, string> };
  }
  let { profile, form, t }: { profile: ProfileSection; form: FormResult | null | undefined; t: Translate } = $props();
  const errors = $derived(form?.section === "profile" ? (form.errors ?? {}) : {});
  const v = $derived({ ...profile.values, ...(form?.section === "profile" ? form.values : {}) });
  const typed = $derived(form?.section === "profile" ? (form.values?.fields ?? null) : null);
</script>

<form method="POST" action="?/profile" class="panel form" id="profile" novalidate>
  <h2>{t("account-profile")}</h2>
  {#if form?.section === "profile" && form.saved}<p class="notice" role="status">{t("account-saved")}</p>{/if}
  <FieldInputs fields={profile.fields} months={profile.months} {errors} {typed} {t} />
  {#if profile.signatures}
    <Editor
      id="signature"
      name="signature"
      label={t("account-signature")}
      value={v.signature}
      rows={4}
      maxlength={profile.signatureMax}
      smilies={profile.smilies}
      invalid={Boolean(errors.signature)}
      errorId={errors.signature ? "signature-error" : undefined}
      {t}
    />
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
    <legend>{t("account-posting")}</legend>
    {#if profile.signatures}
      <label class="check"><input type="checkbox" name="attachSignature" checked={v.attachSignature} /> {t("account-attach-signature")}</label>
    {/if}
    <label class="check"><input type="checkbox" name="allowBbcode" checked={v.allowBbcode} /> {t("account-allow-bbcode")}</label>
    <label class="check"><input type="checkbox" name="allowSmilies" checked={v.allowSmilies} /> {t("account-allow-smilies")}</label>
  </fieldset>
  <fieldset>
    <legend>{t("account-privacy")}</legend>
    <label class="check"><input type="checkbox" name="hideOnline" checked={v.hideOnline} /> {t("account-hide-online")}</label>
  </fieldset>
  <div class="actions"><button type="submit">{t("posting-save")}</button></div>
</form>
