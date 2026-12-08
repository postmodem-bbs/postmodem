<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { translator } from "@postmodem/i18n";

  let { data } = $props();
  const t = $derived(translator(data.locale));
</script>

<svelte:head><title>{t("bbcode-guide-title")} · {data.boardName}</title></svelte:head>

<h1 class="page-title">{t("bbcode-guide-title")}</h1>
<p class="muted">{t("bbcode-guide-intro")} <a href="/faq">{t("faq-title")}</a></p>
{#each data.tags as tag (tag.tag)}
  <section class="panel bbcode-tag" id={`tag-${tag.tag}`} aria-labelledby={`tag-${tag.tag}-name`}>
    <h2 id={`tag-${tag.tag}-name`}><code>[{tag.tag}]</code></h2>
    <p>{tag.description}</p>
    <dl class="bbcode-example">
      <dt>{t("bbcode-guide-you-type")}</dt>
      <dd><pre><code>{tag.source}</code></pre></dd>
      <dt>{t("bbcode-guide-you-get")}</dt>
      <dd class="post-body">{@html tag.html}</dd>
    </dl>
  </section>
{/each}
