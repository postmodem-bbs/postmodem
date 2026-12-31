<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { translator } from "@postmodem/i18n";
  import { page } from "$app/state";
  import { formatDateTime } from "#lib/format.ts";
  import { links } from "#lib/links.ts";

  let { data, form } = $props();
  const t = $derived(translator(data.locale));
  const urls = $derived(links());
  const action = (name: string) => `${page.url.search}&/${name}`;
  const title = $derived(
    t(
      {
        queue: "reports-queue-title",
        message: "reports-message-review",
        "report-message": "reports-message-title",
        report: "reports-title",
      }[data.mode],
    ),
  );
</script>

<svelte:head>
  <title>{title} · {data.boardName}</title>
  <meta name="robots" content="noindex" />
</svelte:head>

{#if data.mode === "queue"}
  <h1 class="page-title">{title}</h1>
  {#if data.messages.length}
    <section class="panel" aria-labelledby="reported-messages">
      <h2 id="reported-messages">{t("reports-message-queue")}</h2>
      <p class="muted">{t("reports-message-queue-help")}</p>
      <ul>
        {#each data.messages as m (m.id)}
          <li>
            {t("reports-by", { name: m.reporter })} · {formatDateTime(m.at, data.dates)} ·
            <a href={`/report.php?mode=message&id=${m.id}`}>{t("reports-message-open")}</a>
          </li>
        {/each}
      </ul>
    </section>
  {/if}
  {#if !data.reports.length && !data.messages.length}
    <p class="panel">{t("reports-queue-empty")}</p>
  {/if}
  <ul class="report-queue">
    {#each data.reports as r (r.id)}
      {#if form && "closed" in form && form.closed === r.id}{:else}
        <li class="panel">
          <p>
            <strong>{t("reports-by", { name: r.reporter })}</strong> · {formatDateTime(r.at, data.dates)} · {r.forum}
            {#if r.topic} · <a href={urls.topic(r.topic)}>{r.topic.title}</a>{/if}
          </p>
          <blockquote class="report-reason">{r.reason}</blockquote>
          <p class="muted">{r.author}: {r.excerpt}</p>
          <p><a href={urls.post(r.postId)}>{t("reports-view-post")}</a></p>
          <form method="POST" action={action("close")} class="form">
            <input type="hidden" name="id" value={r.id} />
            <label for={`outcome-${r.id}`}>{t("reports-outcome")} <span class="muted">({t("posting-optional")})</span></label>
            <input id={`outcome-${r.id}`} name="outcome" maxlength="500" autocomplete="off" />
            <div class="actions"><button type="submit">{t("reports-close")}</button></div>
          </form>
        </li>
      {/if}
    {/each}
  </ul>
{:else if data.mode === "message"}
  <h1 class="page-title">{title}</h1>
  <p><a href="/report.php?mode=queue">{t("reports-message-back")}</a></p>
  <div class="panel">
    <p><strong>{t("reports-by", { name: data.report.reporter })}</strong> · {formatDateTime(data.report.at, data.dates)}</p>
    <blockquote class="report-reason">{data.report.reason}</blockquote>
  </div>
  <div class="pm-thread">
    {#each data.messages as m (m.id)}
      <article class="panel pm-message" aria-label={t("pm-message-by", { name: m.author })}>
        <p class="pm-message-head">
          <strong>{m.author}</strong> <span class="muted">· {formatDateTime(m.at, data.dates)} · {m.subject}</span>
          {#if m.reported}<span class="badge pkg-badge pkg-unread">{t("reports-message-reported")}</span>{/if}
        </p>
        <!-- Rendered by @postmodem/markup: allow-listed, sanitised HTML (ADR 0014). -->
        <div class="post-body">{@html m.html}</div>
      </article>
    {/each}
  </div>
  <form method="POST" action={action("closeMessage")} class="panel form">
    <input type="hidden" name="id" value={data.report.id} />
    <label for="outcome">{t("reports-outcome")} <span class="muted">({t("posting-optional")})</span></label>
    <input id="outcome" name="outcome" maxlength="500" autocomplete="off" />
    <div class="actions"><button type="submit">{t("reports-close")}</button></div>
  </form>
{:else}
  <h1 class="page-title">{title}</h1>
  {#if data.mode === "report-message"}
    <p>{t("reports-message-help")}</p>
    <blockquote class="panel muted">{data.message.excerpt}</blockquote>
  {:else}
    <p>{t("posting-in-topic")} <a href={urls.topic(data.topic)}>{data.topic.title}</a></p>
    <blockquote class="panel muted">{data.post.excerpt}</blockquote>
  {/if}
  {#if form && "sent" in form}
    <p class="panel notice" role="status">{t("reports-sent")}</p>
  {:else if data.already}
    <p class="panel notice" role="status">{t("reports-already")}</p>
  {:else}
    <form method="POST" action={action("report")} class="panel form narrow" novalidate>
      {#if form && "error" in form}<p class="form-error" role="alert" id="report-error">{t("reports-error-reason")}</p>{/if}
      <label for="reason">{data.mode === "report-message" ? t("reports-message-reason") : t("reports-reason")}</label>
      <textarea
        id="reason"
        name="reason"
        rows="5"
        maxlength="1000"
        required
        aria-describedby={form && "error" in form ? "report-error" : undefined}>{form && "reason" in form ? form.reason : ""}</textarea>
      <div class="actions"><button type="submit">{data.mode === "report-message" ? t("reports-message-submit") : t("reports-submit")}</button></div>
    </form>
  {/if}
{/if}
