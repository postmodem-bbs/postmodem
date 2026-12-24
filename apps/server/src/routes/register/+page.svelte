<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { translator } from "@postmodem/i18n";
  import { onMount } from "svelte";
  import FieldInputs from "#lib/components/FieldInputs.svelte";

  let { data, form } = $props();
  // Proof of work (lib/server/captcha.ts): find the number whose SHA-256 the server sent.
  // It starts when the page loads; submitting waits for it if it isn't done yet.
  let answer = $state("");
  let checking = $state(false);
  let solving: Promise<void> | undefined;
  $effect(() => {
    answer = data.answer;
  });
  const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  async function solve(c: typeof data.challenge) {
    const enc = new TextEncoder();
    for (let n = 0; n <= c.max; n++) {
      if (hex(await crypto.subtle.digest("SHA-256", enc.encode(`${c.salt}${n}`))) === c.challenge) {
        answer = btoa(JSON.stringify({ ...c, number: n })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
        return;
      }
    }
  }
  onMount(() => {
    solving = solve(data.challenge);
  });
  async function onsubmit(e: SubmitEvent) {
    const formEl = e.currentTarget as HTMLFormElement;
    if (!solving || answer !== data.answer) return;
    e.preventDefault();
    checking = true;
    await solving;
    checking = false;
    formEl.submit();
  }
  const t = $derived(translator(data.locale));
  const errors = $derived((form?.errors ?? {}) as Record<string, string | undefined>);
  const rules = $derived((data.rules || t("rules-default")).split(/\n\s*\n/));
  const describedBy = (field: string, hint?: string) =>
    [hint, errors[field] ? `${field}-error` : undefined].filter(Boolean).join(" ") || undefined;
</script>

<svelte:head>
  <title>{t("register-title")} · {data.boardName}</title>
</svelte:head>

<h1 class="page-title">{t("register-title")}</h1>

{#if data.inviteOnly && !data.inviteValid}
  <p class="panel notice" role="status">{t("register-invite-only")}</p>
{/if}
<form method="POST" class="panel narrow form" novalidate {onsubmit}>
  <!-- `answer` is set by an effect, and effects don't run on the server: without the fallback the
       page is sent with an empty field, which fails a form sent without JavaScript or before the
       script starts (captcha.ts, NO_JS_WAIT_MS). -->
  <input type="hidden" name="captcha" value={answer || data.answer} />
  {#if form?.throttled}
    <p class="form-error" role="alert">{t("register-error-throttled", { minutes: form.throttled })}</p>
  {:else if errors.captcha}
    <p class="form-error" role="alert">{t(`register-error-captcha-${errors.captcha}`)}</p>
  {:else if errors.invite}
    <p class="form-error" role="alert">{t("register-invite-only")}</p>
  {:else if Object.keys(errors).length}
    <p class="form-error" role="alert">{t("form-has-errors")}</p>
  {/if}

  <label for="username">{t("register-username")}</label>
  <input
    id="username"
    name="username"
    autocomplete="username"
    required
    minlength="2"
    maxlength="25"
    defaultValue={form?.values?.username ?? ""}
    aria-invalid={errors.username ? "true" : undefined}
    aria-describedby={describedBy("username", "username-hint")}
  />
  <p class="hint" id="username-hint">{t("register-username-hint")}</p>
  {#if errors.username}<p class="field-error" id="username-error">{t(`username-error-${errors.username}`)}</p>{/if}

  <label for="email">{t("register-email")}</label>
  <input
    id="email"
    name="email"
    type="email"
    autocomplete="email"
    required
    defaultValue={form?.values?.email ?? ""}
    aria-invalid={errors.email ? "true" : undefined}
    aria-describedby={describedBy("email", "email-hint")}
  />
  <p class="hint" id="email-hint">{t("register-email-hint")}</p>
  {#if errors.email}<p class="field-error" id="email-error">{t(`email-error-${errors.email}`)}</p>{/if}

  <label for="password">{t("register-password")}</label>
  <input
    id="password"
    name="password"
    type="password"
    autocomplete="new-password"
    required
    minlength="10"
    aria-invalid={errors.password ? "true" : undefined}
    aria-describedby={describedBy("password", "password-hint")}
  />
  <p class="hint" id="password-hint">{t("register-password-hint")}</p>
  {#if errors.password}<p class="field-error" id="password-error">{t(`password-error-${errors.password}`)}</p>{/if}

  <!-- The profile fields the board's admins made required (#150). -->
  <FieldInputs
    fields={data.fields}
    months={data.months}
    errors={errors as Record<string, string>}
    typed={form?.typed ?? null}
    {t}
  />

  <!-- Shown in full, as phpBB2 did: no scroll box to reach by keyboard, no extra landmark. -->
  <div class="rules">
    <h2>{t("register-rules")}</h2>
    {#each rules as paragraph, i (i)}<p>{paragraph}</p>{/each}
  </div>
  <label class="check">
    <input
      type="checkbox"
      name="rules"
      required
      aria-invalid={errors.rules ? "true" : undefined}
      aria-describedby={errors.rules ? "rules-error" : undefined}
    />
    {t("register-accept-rules")}
  </label>
  {#if errors.rules}<p class="field-error" id="rules-error">{t("rules-error-required")}</p>{/if}

  {#if data.minimumAge}
    <!-- The value is the age this page shows, so the server can tell if it has changed since. -->
    <label class="check">
      <input
        type="checkbox"
        name="minimumAge"
        value={data.minimumAge}
        required
        aria-invalid={errors.minimumAge ? "true" : undefined}
        aria-describedby={errors.minimumAge ? "minimum-age-error" : undefined}
      />
      {t("register-minimum-age", { age: data.minimumAge })}
    </label>
    {#if errors.minimumAge}<p class="field-error" id="minimum-age-error">{t(`minimum-age-error-${errors.minimumAge}`, { age: data.minimumAge })}</p>{/if}
  {/if}

  <p class="muted">{t("register-privacy")} <a href="/privacy">{t("privacy-title")}</a></p>
  <button type="submit" aria-describedby={checking ? "captcha-status" : undefined}>{t("register-submit")}</button>
  <p id="captcha-status" class="muted" role="status">{checking ? t("register-captcha-checking") : ""}</p>
  <p class="muted">{t("register-have-account")} <a href="/login.php">{t("login-link")}</a></p>
</form>
