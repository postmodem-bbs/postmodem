<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { translator } from "@postmodem/i18n";
  import OnlineName from "#lib/components/OnlineName.svelte";
  import OnlineSummary from "#lib/components/OnlineSummary.svelte";
  import Pagination from "#lib/components/Pagination.svelte";
  import { formatDateTime, isoDate } from "#lib/format.ts";
  import { links } from "#lib/links.ts";

  let { data } = $props();
  const t = $derived(translator(data.locale));
  const urls = $derived(links());
  /** General pages are called what their own headings and links call them. */
  const PAGES = {
    index: "nav-index",
    search: "nav-search",
    members: "members-title",
    groups: "nav-groups",
    faq: "nav-faq",
    profile: "online-place-profile",
    online: "online-place-online",
    elsewhere: "online-place-elsewhere",
  } as const;
</script>

<svelte:head>
  <title>{t("online-title")} · {data.boardName}</title>
</svelte:head>

<h1 class="page-title">{t("online-title")}</h1>
<OnlineSummary counts={data.counts} {t} dates={data.dates} />
{#if data.members.length}
  <table class="board-table online-table">
    <caption class="visually-hidden">{t("online-caption")}</caption>
    <thead>
      <tr>
        <th scope="col">{t("members-name")}</th>
        <th scope="col">{t("online-last-activity")}</th>
        <th scope="col">{t("online-location")}</th>
      </tr>
    </thead>
    <tbody>
      {#each data.members as m (m.ref.id)}
        <tr>
          <th scope="row"><OnlineName user={m} {t} /></th>
          <td><time datetime={isoDate(m.at)}>{formatDateTime(m.at, data.dates)}</time></td>
          <td>
            {#if m.place.kind === "forum"}<a href={urls.forum(m.place.ref)}>{m.place.title}</a>
            {:else if m.place.kind === "topic"}<a href={urls.topic(m.place.ref)}>{m.place.title}</a>
            {:else}{t(PAGES[m.place.kind])}{/if}
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{:else}
  <p>{t("online-nobody")}</p>
{/if}
<Pagination
  total={data.listed}
  perPage={data.perPage}
  start={data.start}
  href={(s) => (s ? `/viewonline.php?start=${s}` : "/viewonline.php")}
  {t}
/>
