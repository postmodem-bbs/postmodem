<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- Topics in a table: a forum's page, and search results shown as topics, with their forum (#143). -->
<script lang="ts">
  import type { Translate } from "@postmodem/i18n";
  import { type DateFormat, formatDateTime, isoDate } from "#lib/format.ts";
  import { links } from "#lib/links.ts";
  import type { TopicRow } from "#lib/server/board.ts";
  import type { NodeRef } from "#lib/urls.ts";

  let {
    rows,
    caption,
    forums = false,
    dates,
    t,
  }: {
    rows: (TopicRow & { forum?: NodeRef & { title: string } })[];
    caption: string;
    /** Shows each topic's forum in a column of its own. */
    forums?: boolean;
    dates: DateFormat;
    t: Translate;
  } = $props();
  const urls = $derived(links());
  const badge = (type: string) =>
    type === "announcement" ? t("topic-announcement") : type === "sticky" ? t("topic-sticky") : null;
</script>

<table class="board-table topics">
  <caption class="visually-hidden">{caption}</caption>
  <thead>
    <tr>
      <th scope="col">{t("forum-topic")}</th>
      {#if forums}<th scope="col">{t("index-forum")}</th>{/if}
      <th scope="col">{t("forum-author")}</th>
      <th scope="col" class="num">{t("forum-replies")}</th>
      <th scope="col" class="num">{t("forum-views")}</th>
      <th scope="col">{t("index-last-post")}</th>
    </tr>
  </thead>
  <tbody>
    {#each rows as topic (topic.id)}
      <tr class={topic.extras.classes.join(" ")} class:highlight={topic.type === "announcement" || topic.type === "sticky"}>
        <th scope="row">
          {#if badge(topic.type)}<span class="badge">{badge(topic.type)}</span>{/if}
          {#if topic.locked}<span class="badge muted-badge">{t("topic-locked")}</span>{/if}
          <!-- phpBB2's "Poll:" before the title (#137). -->
          {#if topic.poll && !topic.movedTo}<span class="badge">{t("topic-poll")}</span>{/if}
          {#if topic.movedTo}
            <span class="badge muted-badge">{t("topic-moved")}</span>
            <a href={urls.topic(topic.movedTo)}>{topic.title}</a>
          {:else}
            <a class="topic-title" href={urls.topic(topic.ref)}>{topic.title}</a>
            {#each topic.extras.badges as b (b.key)}<span class={`badge pkg-badge pkg-${b.key}`}>{t(b.label)}</span>{/each}
          {/if}
        </th>
        {#if forums}<td>{#if topic.forum}<a href={urls.forum(topic.forum)}>{topic.forum.title}</a>{/if}</td>{/if}
        <td>{topic.author || t("guest")}</td>
        <td class="num">{topic.replyCount}</td>
        <td class="num">{topic.viewCount}</td>
        <td class="last-post">
          {#if topic.lastPost}
            <a href={urls.post(topic.lastPost.postId)}>
              <time datetime={isoDate(topic.lastPost.at)}>{formatDateTime(topic.lastPost.at, dates)}</time>
            </a><br />
            <span class="muted">{t("by-author", { name: topic.lastPost.author || t("guest") })}</span>
          {/if}
        </td>
      </tr>
    {/each}
  </tbody>
</table>
