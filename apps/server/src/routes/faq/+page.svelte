<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { translator } from "@postmodem/i18n";

  let { data } = $props();
  const t = $derived(translator(data.locale));
</script>

<svelte:head><title>{t("faq-title")} · {data.boardName}</title></svelte:head>

<h1 class="page-title">{t("faq-title")}</h1>
<p class="muted">
  {t("faq-intro")} <a href="/faq/bbcode">{t("bbcode-guide-title")}</a>
  {#if data.canEdit}· <a href="/admin/faq">{t("faq-edit-link")}</a>{/if}
</p>
{#if data.entries.length}
  <nav class="panel faq-index" aria-labelledby="faq-questions">
    <h2 id="faq-questions">{t("faq-questions")}</h2>
    <ol>
      {#each data.entries as e (e.id)}<li><a href={`#${e.id}`}>{e.question}</a></li>{/each}
    </ol>
  </nav>
  {#each data.entries as e (e.id)}
    <section class="panel faq-entry" id={e.id} aria-labelledby={`${e.id}-q`}>
      <h2 id={`${e.id}-q`}>{e.question}</h2>
      <div class="post-body">{@html e.html}</div>
      <p class="faq-top"><a href="#main">{t("faq-back-to-top")}</a></p>
    </section>
  {/each}
{:else}
  <p class="panel muted">{t("faq-empty")}</p>
{/if}
