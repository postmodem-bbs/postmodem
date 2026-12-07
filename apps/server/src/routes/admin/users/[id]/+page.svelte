<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { translator } from "@postmodem/i18n";
  import AvatarPanel from "#lib/components/AvatarPanel.svelte";
  import ProfileForm from "#lib/components/ProfileForm.svelte";
  import RegionalForm from "#lib/components/RegionalForm.svelte";

  let { data, form } = $props();
  const t = $derived(translator(data.locale));
  const m = $derived(data.member);
  const section = $derived(form?.section ?? null);
  const errors = $derived((form && "errors" in form ? form.errors : {}) as Record<string, string>);
  const error = $derived(form && "error" in form ? String(form.error) : null);
  const typed = $derived(form && "typed" in form ? form.typed : null);
  const saved = (name: string) => section === name && form && "saved" in form;
</script>

<svelte:head><title>{t("admin-user-edit-title", { name: m.name })} · {data.boardName}</title></svelte:head>

<h1 class="page-title">{t("admin-user-edit-title", { name: m.name })}</h1>
<p><a href={`/admin/users?q=${encodeURIComponent(m.name)}`}>{t("admin-user-back")}</a></p>

<form method="POST" action="?/account" class="panel form narrow" novalidate>
  <h2>{t("admin-user-account")}</h2>
  {#if saved("account")}<p class="notice" role="status">{t("account-saved")}</p>{/if}
  <label for="username">{t("admin-user-username")}</label>
  <input
    id="username"
    name="username"
    maxlength="25"
    required
    autocomplete="off"
    defaultValue={typed?.username ?? m.name}
    aria-invalid={errors.username ? "true" : undefined}
    aria-describedby={errors.username ? "username-error username-hint" : "username-hint"}
  />
  <p class="muted" id="username-hint">{t("admin-user-username-hint")}</p>
  {#if errors.username}
    <p class="field-error" id="username-error">{t(errors.username === "gone" ? "admin-user-error-gone" : `username-error-${errors.username}`)}</p>
  {/if}
  <label for="email">{t("admin-user-email")}</label>
  <input
    id="email"
    name="email"
    type="email"
    maxlength="254"
    autocomplete="off"
    defaultValue={typed?.email ?? m.email}
    aria-invalid={errors.email ? "true" : undefined}
    aria-describedby={errors.email ? "email-error email-hint" : "email-hint"}
  />
  <p class="muted" id="email-hint">{t("admin-user-email-hint")}</p>
  {#if errors.email}
    <p class="field-error" id="email-error">{t(errors.email === "gone" ? "admin-user-error-gone" : `email-error-${errors.email}`)}</p>
  {/if}
  <div class="actions"><button type="submit">{t("posting-save")}</button></div>
</form>

<div class="panel admin-user-status">
  <h2>{t("admin-user-status")}</h2>
  {#if saved("status")}<p class="notice" role="status">{t("account-saved")}</p>{/if}
  {#if section === "status" && error}<p class="form-error" role="alert">{t("admin-user-error-status")}</p>{/if}
  <p>{t("admin-user-status-now", { status: t(`admin-status-${m.status}`) })}</p>
  {#if m.status === "inactive"}
    <form method="POST" action="?/reactivate" class="slot-form">
      <button type="submit" class="secondary">{t("admin-user-reactivate")}</button>
    </form>
  {:else if m.status === "active" && m.self}
    <p class="muted">{t("admin-user-status-self")}</p>
  {:else if m.status === "active"}
    <form method="POST" action="?/deactivate" class="slot-form">
      <p class="muted" id="deactivate-hint">{t("admin-user-deactivate-hint")}</p>
      <button type="submit" class="danger" aria-describedby="deactivate-hint">{t("admin-user-deactivate")}</button>
    </form>
  {/if}
</div>

{#if data.ranks.length}
  <form method="POST" action="?/rank" class="panel form narrow">
    <h2>{t("admin-user-rank")}</h2>
    {#if saved("rank")}<p class="notice" role="status">{t("account-saved")}</p>{/if}
    {#if section === "rank" && error}<p class="form-error" role="alert">{t("admin-user-error-rank")}</p>{/if}
    <label for="rank">{t("admin-rank-assign-rank")}</label>
    <select id="rank" name="rank">
      <option value="none" selected={m.rankId === null}>{t("admin-rank-assign-none")}</option>
      {#each data.ranks as r (r.id)}<option value={r.id} selected={m.rankId === r.id}>{r.title}</option>{/each}
    </select>
    <div class="actions"><button type="submit">{t("admin-user-rank-submit")}</button></div>
  </form>
{/if}

<ProfileForm profile={data.profile} {form} {t} />
<RegionalForm regional={data.regional} {form} {t} />
<AvatarPanel avatar={data.avatar} {form} {t} />

{#if m.self}
  <p class="panel muted">{t("admin-user-delete-self")} <a href="/account">{t("account-title")}</a></p>
{:else}
  <form method="POST" action="?/delete" class="panel form narrow" novalidate>
    <h2>{t("admin-user-delete")}</h2>
    <p>{data.postsKept ? t("admin-user-delete-keeps-posts") : t("admin-user-delete-removes-posts")}</p>
    {#if section === "delete" && error}<p class="form-error" role="alert">{t(`admin-user-error-${error}`)}</p>{/if}
    <label class="check">
      <input type="checkbox" name="confirm" required aria-invalid={section === "delete" && error === "confirm" ? "true" : undefined} />
      {t("admin-user-delete-confirm", { name: m.name })}
    </label>
    <div class="actions"><button type="submit" class="danger">{t("admin-user-delete-submit")}</button></div>
  </form>
{/if}
