<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { translator } from "@postmodem/i18n";
  import Pagination from "#lib/components/Pagination.svelte";
  import { formatDate, isoDate } from "#lib/format.ts";
  import { links } from "#lib/links.ts";

  let { data } = $props();
  const t = $derived(translator(data.locale));
  const urls = $derived(links());
  const href = (mode: string, order: string, start = 0) =>
    `/memberlist.php?mode=${encodeURIComponent(mode)}&order=${order.toUpperCase()}${start ? `&start=${start}` : ""}`;
  const sortLink = (mode: string) => href(mode, data.mode === mode && data.order === "asc" ? "desc" : mode === "posts" ? "desc" : "asc");
  // Top posters is the list by posts, most first: its header says so.
  const sorted = (mode: string) =>
    data.mode === mode || (mode === "posts" && data.mode === "topten")
      ? data.order === "asc"
        ? "ascending"
        : "descending"
      : undefined;
  const top = $derived(data.mode === "topten");
</script>

<svelte:head>
  <title>{t("members-title")} · {data.boardName}</title>
</svelte:head>

<h1 class="page-title">{t("members-title")}</h1>
<p>
  {t("users-count", { count: data.total })}
  ·
  {#if top}<a href="/memberlist.php">{t("members-all")}</a>{:else}<a href="/memberlist.php?mode=topten">{t("members-top")}</a>{/if}
</p>
<table class="forum-table">
  <caption class={top ? undefined : "visually-hidden"}>{top ? t("members-top-caption", { count: data.members.length }) : t("members-title")}</caption>
  <thead>
    <tr>
      <th scope="col" aria-sort={sorted("username")}><a href={sortLink("username")}>{t("members-name")}</a></th>
      <th scope="col" aria-sort={sorted("joined")}><a href={sortLink("joined")}>{t("post-author-joined")}</a></th>
      <th scope="col" class="num" aria-sort={sorted("posts")}><a href={sortLink("posts")}>{t("index-posts")}</a></th>
      {#each data.columns as c (c.key)}
        <th scope="col" aria-sort={sorted(c.key)}>{#if c.sortable}<a href={sortLink(c.key)}>{c.title}</a>{:else}{c.title}{/if}</th>
      {/each}
    </tr>
  </thead>
  <tbody>
    {#each data.members as m (m.ref.id)}
      <tr>
        <th scope="row"><a href={urls.user(m.ref)}>{m.name}</a></th>
        <td><time datetime={isoDate(m.joined)}>{formatDate(m.joined, data.dates)}</time></td>
        <td class="num">{m.posts}</td>
        {#each data.columns as c (c.key)}
          {@const f = m.fields[c.key]}
          <td class={f?.multiline ? "multiline" : undefined}>{#if f?.href}<a href={f.href} rel="nofollow ugc noopener">{f.text}</a>{:else}{f?.text ?? ""}{/if}</td>
        {/each}
      </tr>
    {/each}
  </tbody>
</table>
<Pagination total={data.shown} perPage={data.perPage} start={data.start} href={(s) => href(data.mode, data.order, s)} {t} />
