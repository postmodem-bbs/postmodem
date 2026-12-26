<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { translator } from "@postmodem/i18n";
  import Pagination from "#lib/components/Pagination.svelte";
  import { formatDateTime, isoDate } from "#lib/format.ts";
  import { links } from "#lib/links.ts";

  let { data, form } = $props();
  const t = $derived(translator(data.locale));
  const urls = $derived(links());
  const here = $derived(`/admin/forums/prune?forum=${data.forum.id}`);
  const preview = $derived(data.preview);
  const listed = $derived(preview ? `&days=${preview.days}&before=${preview.before}` : "");
  const refused = $derived(form && "values" in form ? form : null);
  const wrong = $derived(form && "errors" in form ? form.errors : null);
  const problem = $derived(form && "error" in form ? form.error : null);
  const typed = $derived(refused?.values ?? data.rule);
  const running = $derived(data.started && !problem && !!preview?.total && !preview.stopped);
</script>

<svelte:head><title>{t("admin-prune")} · {data.forum.title} · {data.boardName}</title></svelte:head>

<h1 class="page-title">{t("admin-prune")} · {data.forum.title}</h1>
<p><a href="/admin/forums">{t("admin-forums")}</a></p>
<p>{t("admin-prune-help")}</p>

<form method="GET" action="/admin/forums/prune" class="panel form narrow">
  <h2>{t("admin-prune-now")}</h2>
  <input type="hidden" name="forum" value={data.forum.id} />
  <label for="prune-days">{t("admin-prune-days")}</label>
  <input
    id="prune-days"
    name="days"
    type="number"
    min="1"
    max="36500"
    required
    value={data.asked ?? data.rule.days}
    aria-invalid={data.badDays ? "true" : undefined}
    aria-describedby={data.badDays ? "prune-days-error" : undefined}
  />
  {#if data.badDays}<p class="field-error" id="prune-days-error">{t("admin-prune-error-days")}</p>{/if}
  <div class="actions"><button type="submit">{t("admin-prune-preview")}</button></div>
</form>

{#if preview}
  <section class="panel" aria-labelledby="prune-list">
    <h2 id="prune-list">{t("admin-prune-list", { count: preview.days })}</h2>
    {#if problem && problem !== "confirm"}
      <p class="form-error" role="alert">{t(problem === "nothing" ? "admin-prune-none" : `admin-prune-error-${problem}`)}</p>
    {/if}
    {#if preview.total && preview.stopped && !problem}
      <p class="form-error" role="alert">{t("admin-prune-stopped")}</p>
    {/if}
    {#if running}
      <p class="notice" role="status">{t("admin-prune-started")} {t("admin-prune-left", { count: preview.total })}</p>
    {:else if !preview.total}
      {#if problem !== "nothing"}<p role="status">{t("admin-prune-none")}</p>{/if}
    {:else}
      <p>
        {t("admin-prune-found", { topics: t("topics-count", { count: preview.total }), posts: t("posts-count", { count: preview.posts }) })}
        {preview.destination === null ? t("admin-prune-to-deleted") : t("admin-prune-to-forum", { forum: preview.destination })}
      </p>
    {/if}
    {#if preview.total && !preview.readable}
      <p class="muted">{t("admin-prune-hidden")}</p>
    {:else if preview.total}
      <ul class="prune-list">
        {#each preview.topics as topic (topic.id)}
          <li>
            <a href={urls.topic(topic)}>{topic.title}</a>
            <span class="muted">· <time datetime={isoDate(topic.at)}>{formatDateTime(topic.at, data.dates)}</time></span>
          </li>
        {/each}
      </ul>
      <Pagination
        total={preview.total}
        perPage={preview.perPage}
        start={preview.start}
        href={(s) => `${here}${listed}${data.started ? `&to=${preview.to}&started=1` : ""}${s ? `&start=${s}` : ""}`}
        {t}
      />
    {/if}
    {#if preview.total && !running}
      <form method="POST" action={`?/prune&forum=${data.forum.id}${listed}`} class="form">
        <input type="hidden" name="days" value={preview.days} />
        <input type="hidden" name="before" value={preview.before} />
        <input type="hidden" name="to" value={preview.to} />
        <label class="check">
          <input
            type="checkbox"
            name="confirm"
            aria-invalid={problem === "confirm" ? "true" : undefined}
            aria-describedby={problem === "confirm" ? "prune-confirm-error" : undefined}
          />
          {t("admin-prune-confirm")}
        </label>
        {#if problem === "confirm"}<p class="field-error" id="prune-confirm-error" role="alert">{t("admin-prune-error-confirm")}</p>{/if}
        <div class="actions"><button type="submit" class="danger">{t("admin-prune-submit")}</button></div>
      </form>
    {/if}
  </section>
{:else if problem}
  <p class="form-error" role="alert">{t(problem === "nothing" ? "admin-prune-none" : `admin-prune-error-${problem}`)}</p>
{/if}

<form method="POST" action={`?/schedule&forum=${data.forum.id}`} class="panel form narrow" novalidate>
  <h2>{t("admin-prune-auto")}</h2>
  {#if form && "saved" in form}<p class="notice" role="status">{t("admin-saved", { count: 1 })}</p>{/if}
  <p>
    {#if data.rule.nextRunAt === null}
      {t("admin-prune-off")}
    {:else}
      {t("admin-prune-next", { date: formatDateTime(data.rule.nextRunAt, data.dates) })}
    {/if}
  </p>
  <label class="check"><input type="checkbox" name="enabled" checked={typed.enabled} /> {t("admin-prune-enabled")}</label>
  <label for="auto-days">{t("admin-prune-days")}</label>
  <input
    id="auto-days"
    name="days"
    type="number"
    min="1"
    max="36500"
    required
    value={typed.days}
    aria-invalid={wrong?.days ? "true" : undefined}
    aria-describedby={wrong?.days ? "auto-days-error" : undefined}
  />
  {#if wrong?.days}<p class="field-error" id="auto-days-error" role="alert">{t("admin-prune-error-days")}</p>{/if}
  <label for="auto-every">{t("admin-prune-every")}</label>
  <input
    id="auto-every"
    name="every"
    type="number"
    min="1"
    max="36500"
    required
    value={typed.everyDays}
    aria-invalid={wrong?.every ? "true" : undefined}
    aria-describedby={wrong?.every ? "auto-every-error" : undefined}
  />
  {#if wrong?.every}<p class="field-error" id="auto-every-error" role="alert">{t("admin-prune-error-days")}</p>{/if}
  <div class="actions"><button type="submit">{t("posting-save")}</button></div>
</form>
