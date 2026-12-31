<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { translator } from "@postmodem/i18n";
  import Pagination from "#lib/components/Pagination.svelte";
  import SearchShortcuts from "#lib/components/SearchShortcuts.svelte";
  import TopicTable from "#lib/components/TopicTable.svelte";
  import { formatDateTime, isoDate } from "#lib/format.ts";
  import { links } from "#lib/links.ts";
  import { SEARCH_DAYS, SEARCH_SORTS, searchHref, shortcutHref } from "#lib/search.ts";

  let { data } = $props();
  const t = $derived(translator(data.locale));
  const urls = $derived(links());
  const title = $derived(data.shortcut ? t(`search-${data.shortcut}`) : t("search-title"));
  const href = $derived((start: number) =>
    data.shortcut ? shortcutHref(data.shortcut, start) : searchHref(data.form, start),
  );
  const found = $derived.by(() => {
    if (!data.results) return "";
    const { topics, total, more } = data.results;
    if (more === "posts") return t("search-found-more", { count: data.limit });
    if (more === "topics") return t("search-found-more-topics", { count: data.limit });
    const count = t(topics ? "search-found-topics" : "search-found", { count: total });
    return more === "post-topics" ? `${count} ${t("search-more-topics", { count: data.limit })}` : count;
  });
  // "Counted from { $date }.", with the date as a <time>.
  const since = $derived(t("search-new-since", { date: "\n" }).split("\n"));
</script>

<svelte:head>
  <title>{title} · {data.boardName}</title>
  {#if data.results || data.problem}<meta name="robots" content="noindex" />{/if}
</svelte:head>

<h1 class="page-title">{title}</h1>
<SearchShortcuts member={!!data.user} current={data.shortcut} {t} />

{#if data.shortcut}
  {#if data.since !== null}
    <p class="muted">{since[0]}<time datetime={isoDate(data.since)}>{formatDateTime(data.since, data.dates)}</time>{since[1]}</p>
  {/if}
{:else}
  <form method="GET" action="/search.php" class="panel form search-form" role="search">
    <label for="search_keywords">{t("search-keywords")}</label>
    <input id="search_keywords" name="search_keywords" type="search" maxlength="200" defaultValue={data.form.keywords} aria-describedby="search-hint" />
    <p class="muted" id="search-hint">{t("search-hint")}</p>
    <label for="search_author">{t("search-author")} <span class="muted">({t("posting-optional")})</span></label>
    <input id="search_author" name="search_author" maxlength="100" defaultValue={data.form.author} autocomplete="off" />
    <label for="search_forum">{t("search-forum")}</label>
    <select id="search_forum" name="search_forum">
      <option value="">{t("search-all-forums")}</option>
      {#each data.forums as f (f.id)}<option value={f.id} selected={data.form.forum === f.id}>{f.title}</option>{/each}
    </select>
    <fieldset class="search-options">
      <legend>{t("search-options")}</legend>
      <div>
        <label for="search_terms">{t("search-terms")}</label>
        <select id="search_terms" name="search_terms">
          {#each ["all", "any"] as v (v)}<option value={v} selected={data.form.match === v}>{t(`search-terms-${v}`)}</option>{/each}
        </select>
      </div>
      <div>
        <label for="search_time">{t("search-time")}</label>
        <select id="search_time" name="search_time">
          {#each SEARCH_DAYS as v (v)}<option value={v} selected={data.form.days === v}>{t(`search-time-${v}`)}</option>{/each}
        </select>
      </div>
      <div>
        <label for="show_results">{t("search-show")}</label>
        <select id="show_results" name="show_results">
          {#each ["posts", "topics"] as v (v)}<option value={v} selected={data.form.show === v}>{t(`search-show-${v}`)}</option>{/each}
        </select>
      </div>
      <div>
        <label for="sort_by">{t("search-sort")}</label>
        <select id="sort_by" name="sort_by">
          {#each SEARCH_SORTS as v (v)}<option value={v} selected={data.form.sort === v}>{t(`search-sort-${v}`)}</option>{/each}
        </select>
      </div>
      <div>
        <label for="sort_dir">{t("search-order")}</label>
        <select id="sort_dir" name="sort_dir">
          {#each ["desc", "asc"] as v (v)}<option value={v.toUpperCase()} selected={data.form.order === v}>{t(`search-order-${v}`)}</option>{/each}
        </select>
      </div>
    </fieldset>
    <div class="actions"><button type="submit">{t("search-submit")}</button></div>
  </form>
{/if}

{#if data.problem}
  <p class="form-error" role="alert">{t(`search-error-${data.problem}`, { seconds: data.seconds })}</p>
{:else if data.results}
  {@const { posts, topics, total, start, perPage } = data.results}
  <p role="status">{found}</p>
  {#if posts?.length}
    <ol class="search-results">
      {#each posts as r (r.postId)}
        <li class="panel">
          <p>
            <a class="topic-title" href={urls.post(r.postId)}>{r.topic.title}</a>
            <span class="muted"> · <a href={urls.forum(r.forum)}>{r.forum.title}</a></span>
          </p>
          <p class="muted">{r.author || t("guest")} · <time datetime={isoDate(r.at)}>{formatDateTime(r.at, data.dates)}</time></p>
          {#if r.subject}<p class="result-subject">{r.subject}</p>{/if}
          <p>{r.excerpt}</p>
        </li>
      {/each}
    </ol>
  {:else if topics?.length}
    <TopicTable rows={topics} caption={title} forums dates={data.dates} {t} />
  {/if}
  <Pagination {total} {perPage} {start} {href} {t} />
{/if}
{#if data.shortcut}<p><a href="/search.php">{t("search-by-words")}</a></p>{/if}
