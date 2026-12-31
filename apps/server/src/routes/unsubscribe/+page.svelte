<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { translator } from "@postmodem/i18n";

  let { data, form } = $props();
  const t = $derived(translator(data.locale));
</script>

<svelte:head>
  <title>{t("unsubscribe-title")} · {data.boardName}</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<h1 class="page-title">{t("unsubscribe-title")}</h1>

<div class="panel narrow">
  {#if form?.done}
    <p role="status">{t("unsubscribe-done", { board: data.boardName })}</p>
    <p>{t("unsubscribe-again")} <a href="/account">{t("account-title")}</a></p>
  {:else if data.valid}
    <form method="POST" class="form">
      <p>{t("unsubscribe-text", { board: data.boardName })}</p>
      <button type="submit">{t("unsubscribe-submit")}</button>
    </form>
  {:else}
    <p class="form-error" role="alert">{t("unsubscribe-invalid")}</p>
    <p><a href="/account">{t("account-title")}</a></p>
  {/if}
</div>
