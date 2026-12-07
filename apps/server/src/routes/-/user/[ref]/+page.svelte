<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { translator } from "@postmodem/i18n";
  import { NO_AVATAR } from "#lib/avatar.ts";
  import Breadcrumbs from "#lib/components/Breadcrumbs.svelte";
  import { formatDate, isoDate } from "#lib/format.ts";
  import { links } from "#lib/links.ts";

  let { data } = $props();
  const t = $derived(translator(data.locale));
  const p = $derived(data.profile);
  const c = $derived(data.contact);
  const urls = $derived(links());
  const number = (n: number, digits: number) =>
    new Intl.NumberFormat(data.locale, { maximumFractionDigits: digits }).format(n);
</script>

<svelte:head>
  <title>{t("profile-title", { name: p.username })} · {data.boardName}</title>
  <link rel="canonical" href={data.canonical} />
</svelte:head>

<Breadcrumbs crumbs={[]} current={p.username} {t} />
<h1 class="page-title">{t("profile-title", { name: p.username })}</h1>

<div class="panel profile">
  <!-- phpBB2's viewprofile: the avatar, the name and the rank on one side, the facts on the
       other. A member without an avatar gets the grey silhouette, which says nothing (alt=""). -->
  <div class="profile-card">
    <img
      class="avatar"
      src={p.avatar ?? NO_AVATAR}
      alt={p.avatar ? t("profile-avatar", { name: p.username }) : ""}
      width="80"
      height="80"
      referrerpolicy="no-referrer"
    />
    <p class="profile-name">{p.username}</p>
    {#if p.rank}
      <p class="rank">{p.rank.title}{#if p.rank.image}<img src={p.rank.image} alt="" referrerpolicy="no-referrer" />{/if}</p>
    {/if}
    {#if p.online}<p class="online-now">{t(p.onlineHidden ? "profile-online-hidden" : "profile-online")}</p>{/if}
  </div>
  <dl class="profile-facts">
    <div><dt>{t("post-author-joined")}</dt><dd><time datetime={isoDate(p.joined)}>{formatDate(p.joined, data.dates)}</time></dd></div>
    {#if p.lastSeen}
      <div><dt>{t("profile-last-seen")}</dt><dd><time datetime={isoDate(p.lastSeen)}>{formatDate(p.lastSeen, data.dates)}</time></dd></div>
    {/if}
    <div>
      <dt>{t("index-posts")}</dt>
      <dd>
        {p.posts}
        {#if p.posts > 0}
          <span class="muted">· {t("profile-post-stats", { share: number(p.postStats.share, 1), perDay: number(p.postStats.perDay, 2) })}</span>
        {/if}
      </dd>
    </div>
    {#if p.location}<div><dt>{t("post-author-from")}</dt><dd>{p.location}</dd></div>{/if}
    {#if p.website}
      <div><dt>{t("profile-website")}</dt><dd><a href={p.website} rel="nofollow ugc noopener">{p.website}</a></dd></div>
    {/if}
  </dl>
</div>

<div class="panel contact">
  <h2>{t("profile-contact", { name: p.username })}</h2>
  <ul>
    {#if !c.self && c.message}
      <li><a href={`/privmsg.php?mode=post&u=${encodeURIComponent(p.username)}`}>{t("profile-send-message")}</a></li>
    {/if}
    {#if !c.self && c.email}<li><a href={`/email/${p.id}`}>{t("profile-send-email")}</a></li>{/if}
    <li><a href={`/search.php?search_author=${encodeURIComponent(p.username)}`}>{t("profile-find-posts", { name: p.username })}</a></li>
  </ul>
</div>

{#if p.signature}
  <div class="panel">
    <h2>{t("account-signature")}</h2>
    <!-- Rendered by @postmodem/markup: allow-listed, sanitised HTML (ADR 0014). -->
    <div class="post-signature">{@html p.signature}</div>
  </div>
{/if}

<div class="panel recent">
  <h2>{t("profile-recent-topics")}</h2>
  {#if data.recentTopics.length}
    <ul class="recent-topics">
      {#each data.recentTopics as topic (topic.ref.id)}
        <li>
          <a href={urls.topic(topic.ref)}>{topic.title}</a>
          <span class="muted">· {topic.forum} · <time datetime={isoDate(topic.at)}>{formatDate(topic.at, data.dates)}</time></span>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="muted">{t("profile-no-topics")}</p>
  {/if}
</div>
