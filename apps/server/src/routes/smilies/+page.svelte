<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { translator } from "@postmodem/i18n";

  let { data } = $props();
  const t = $derived(translator(data.locale));
</script>

<svelte:head><title>{t("smilies-title")} · {data.boardName}</title></svelte:head>

<h1 class="page-title">{t("smilies-title")}</h1>
<p class="muted">{t("smilies-intro")}</p>
{#if data.smilies.length}
  <table class="forum-table smiley-table">
    <thead>
      <tr>
        <th scope="col">{t("smilies-image")}</th>
        <th scope="col">{t("smilies-codes")}</th>
        <th scope="col">{t("smilies-description")}</th>
      </tr>
    </thead>
    <tbody>
      {#each data.smilies as s (s.url)}
        <tr>
          <!-- Described by the row's last cell. -->
          <td><img src={s.url} alt="" loading="lazy" /></td>
          <td>{#each s.codes as code, i (code)}{i ? " " : ""}<code>{code}</code>{/each}</td>
          <td>{s.description}</td>
        </tr>
      {/each}
    </tbody>
  </table>
{:else}
  <p class="panel muted">{t("smilies-none")}</p>
{/if}
