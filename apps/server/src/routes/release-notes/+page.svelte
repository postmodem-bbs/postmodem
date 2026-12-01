<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { translator } from "@postmodem/i18n";
  import type { Inline } from "#lib/server/release-notes.ts";

  let { data } = $props();
  const t = $derived(translator(data.locale));
  // The changelog's dates are calendar days, not moments: shown as written, in UTC.
  const day = $derived(new Intl.DateTimeFormat(data.locale, { dateStyle: "long", timeZone: "UTC" }));
  const running = $derived(data.version.replace(/^v/, ""));
</script>

{#snippet text(pieces: Inline[])}
  {#each pieces as p, i (i)}
    {#if p.kind === "code"}<code>{p.text}</code>
    {:else if p.kind === "strong"}<strong>{p.text}</strong>
    {:else if p.kind === "link"}<a href={p.href} rel="noopener">{p.text}</a>
    {:else}{p.text}{/if}
  {/each}
{/snippet}

<svelte:head><title>{t("release-notes-title")} · {data.boardName}</title></svelte:head>

<h1 class="page-title">{t("release-notes-title")}</h1>
<p>{t("release-notes-intro", { version: running })}</p>

{#each data.releases as release (release.version ?? "unreleased")}
  {@const id = release.version ? `v${release.version}` : "unreleased"}
  <section class="panel release" {id}>
    <h2>
      {release.version ?? t("release-notes-unreleased")}
      {#if release.date}<span class="release-date"><time datetime={release.date}>{day.format(new Date(release.date))}</time></span>{/if}
      {#if id === data.running}
        <span class="release-current">{t(release.version ? "release-notes-current" : "release-notes-current-build")}</span>
      {/if}
    </h2>
    {#if release.intro.length}<p>{@render text(release.intro)}</p>{/if}
    {#each release.groups as group (group.kind)}
      <h3>{t(`release-notes-kind-${group.kind.toLowerCase()}`)}</h3>
      <ul>
        {#each group.entries as entry, i (i)}<li>{@render text(entry)}</li>{/each}
      </ul>
    {/each}
  </section>
{:else}
  <p class="panel">{t("release-notes-empty")}</p>
{/each}
