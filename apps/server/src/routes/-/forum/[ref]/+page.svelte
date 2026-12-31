<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { translator } from "@postmodem/i18n";
  import Breadcrumbs from "#lib/components/Breadcrumbs.svelte";
  import ForumTable from "#lib/components/ForumTable.svelte";
  import Jumpbox from "#lib/components/Jumpbox.svelte";
  import Pagination from "#lib/components/Pagination.svelte";
  import Slot from "#lib/components/Slot.svelte";
  import TopicTable from "#lib/components/TopicTable.svelte";
  import { links } from "#lib/links.ts";

  let { data } = $props();
  const t = $derived(translator(data.locale));
  const urls = $derived(links());
  const crumbs = $derived(data.breadcrumbs.slice(0, -1));
</script>

<svelte:head>
  <title>{data.forum.title} · {data.boardName}</title>
  <link rel="canonical" href={data.canonical} />
</svelte:head>

<Breadcrumbs {crumbs} current={data.forum.title} {t} />
<h1 class="page-title">{data.forum.title}</h1>
{#if data.forum.description}<p class="forum-desc">{data.forum.description}</p>{/if}

{#if data.subforums.length}
  <section aria-labelledby="subforums-title">
    <h2 id="subforums-title" class="category-title">{t("index-subforums")}</h2>
    <ForumTable rows={data.subforums} caption={t("index-subforums")} {t} dates={data.dates} />
  </section>
{/if}

{#if data.forum.kind !== "category"}
  {#if data.tools.length}<div class="topic-actions tools"><Slot items={data.tools} {t} inline /></div>{/if}
  {#if data.canCreateTopic}<div class="topic-actions"><a class="button-link" href={urls.posting.newTopic(data.forum.id)}>{t("posting-new-topic")}</a></div>{/if}
  <Pagination total={data.total} perPage={data.perPage} start={data.start} href={(s) => urls.forum(data.forum, s)} {t} />

  {#if data.topics.length}
    <TopicTable rows={data.topics} caption={data.forum.title} {t} dates={data.dates} />
  {:else}
    <p class="panel">{t("forum-no-topics")}</p>
  {/if}

  <Pagination total={data.total} perPage={data.perPage} start={data.start} href={(s) => urls.forum(data.forum, s)} {t} />
  <Jumpbox groups={data.jumpbox} current={data.forum.id} jump={urls.jump} {t} />
{/if}
