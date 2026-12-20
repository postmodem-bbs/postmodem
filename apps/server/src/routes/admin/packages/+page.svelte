<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { translator } from "@postmodem/i18n";

  let { data, form } = $props();
  const t = $derived(translator(data.locale));
</script>

<svelte:head><title>{t("admin-packages")} · {data.boardName}</title></svelte:head>

<h1 class="page-title">{t("admin-packages")}</h1>
{#if form && "saved" in form}<p class="panel notice" role="status">{t("admin-saved", { count: 1 })}</p>{/if}
<p class="muted">{t("admin-packages-profile", { profile: data.profile })}{#if data.followsProfile} {t("admin-packages-follows")}{/if}</p>
{#if form && "error" in form}<p role="alert">{t(form.error === "changed" ? "admin-extension-files-changed" : "admin-extension-switch-error")}</p>{/if}
<div class="panel">
  <table>
    <thead><tr><th scope="col">{t("admin-packages")}</th><th scope="col">{t("admin-extension-kind")}</th><th scope="col">{t("admin-extension-source")}</th><th scope="col">{t("admin-extension-status")}</th></tr></thead>
    <tbody>
      {#each data.extensions as p (`${p.kind}:${p.source}:${p.key}`)}
        {@const canDisable = !p.locked && p.enabled}
        {@const canEnable = !p.locked && (!p.enabled || p.changed) && !p.problem && !p.missing}
        <tr>
          <th scope="row">
            <strong>{p.name}</strong> <span class="muted">({p.key}, T{p.tier}, {p.version})</span>
            {#if p.description}<br />{p.description}{/if}
            {#if p.personalData}
              <br />{t(p.personalData.purpose, p.personalData.retentionDays === undefined ? undefined : { days: p.personalData.retentionDays })}
            {/if}
            {#if p.hasSettings}
              <br />{#if p.on}<a href="/admin/packages/{p.key}">{t("admin-package-settings", { name: p.name })}</a>{:else}<span class="muted">{t("admin-package-settings-kept")}</span>{/if}
            {/if}
            {#if p.privacyUnavailable}<br />{t("admin-packages-privacy-unavailable")}{/if}
          </th>
          <td>{t(`admin-extension-kind-${p.kind}`)}</td>
          <td>{t(`admin-extension-${p.source}`)}</td>
          <td>
            {#if p.on}
              {t("admin-extension-on")}
            {:else if p.enabled}
              {t(p.missing ? "admin-extension-missing" : p.changed ? "admin-extension-changed" : "admin-extension-unusable")}
            {:else}
              {t("admin-extension-off")}
            {/if}
            {#if p.problem}<br />{t(p.enabled ? "admin-extension-problem" : "admin-extension-invalid", { reason: t(`admin-extension-problem-${p.problem.code}`, { detail: p.problem.detail }) })}{/if}
            {#if canDisable || canEnable}
              <form method="POST">
                <input type="hidden" name="id" value={p.key} />
                {#if p.digest}<input type="hidden" name="digest" value={p.digest} />{/if}
                {#if canDisable}<button name="switch" value="disable">{t("admin-extension-disable")}</button>{/if}
                {#if canEnable}<button name="switch" value="enable">{t(p.changed ? "admin-extension-enable-changed" : "admin-extension-enable")}</button>{/if}
              </form>
            {/if}
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
</div>
