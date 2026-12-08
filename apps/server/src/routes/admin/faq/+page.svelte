<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { translator } from "@postmodem/i18n";

  let { data, form } = $props();
  const t = $derived(translator(data.locale));
  const errorFor = (action: string, id?: string) =>
    form && "error" in form && form.action === action && (id === undefined || ("id" in form && form.id === id))
      ? (form.error as string)
      : null;
  const typed = $derived(form && "values" in form ? (form.values as Record<string, string>) : {});
</script>

<svelte:head><title>{t("admin-faq")} · {data.boardName}</title></svelte:head>

<h1 class="page-title">{t("admin-faq")}</h1>
<p class="muted">{t("admin-faq-intro")} <a href="/faq">{t("admin-faq-view")}</a> · <a href="/faq/bbcode">{t("bbcode-guide-title")}</a></p>
{#if form && "done" in form}<p class="panel notice" role="status">{t("admin-saved", { count: 1 })}</p>{/if}
{#if errorFor("delete") || errorFor("move")}<p class="form-error" role="alert">{t("admin-faq-error-missing")}</p>{/if}

{#snippet fields(prefix: string, entry: { question: string; answer: string; translated?: boolean } | null)}
  <label for={`${prefix}-question`}>{t("admin-faq-question")}</label>
  <input
    id={`${prefix}-question`}
    name="question"
    maxlength={data.limits.question}
    required
    value={entry?.question ?? ""}
    aria-describedby={entry?.translated ? `${prefix}-hint` : undefined}
  />
  <label for={`${prefix}-answer`}>{t("admin-faq-answer")}</label>
  <textarea
    id={`${prefix}-answer`}
    name="answer"
    rows="6"
    maxlength={data.limits.answer}
    required
    value={entry?.answer ?? ""}
    aria-describedby={`${prefix}-answer-hint`}
  ></textarea>
  <p class="muted" id={`${prefix}-answer-hint`}>{t("admin-faq-answer-hint")} <a href="/faq/bbcode">{t("bbcode-guide-title")}</a></p>
  {#if entry?.translated}<p class="muted" id={`${prefix}-hint`}>{t("admin-faq-translated-hint")}</p>{/if}
{/snippet}

{#each data.entries as e, i (e.id)}
  {@const error = errorFor("update", e.id)}
  <section class="panel" aria-label={e.question}>
    <h2>{e.question}{#if e.translated}{" "}<span class="muted">· {t("admin-faq-built-in")}</span>{/if}</h2>
    {#if error}<p class="form-error" role="alert">{t(`admin-faq-error-${error}`)}</p>{/if}
    <details open={error ? true : undefined}>
      <summary>{t("admin-faq-edit")}</summary>
      <form method="POST" action="?/update" class="form">
        <input type="hidden" name="id" value={e.id} />
        {@render fields(`faq-${e.id}`, e)}
        <div class="actions"><button type="submit">{t("posting-save")}</button></div>
      </form>
    </details>
    <div class="actions">
      {#if i > 0}
        <form method="POST" action="?/move" class="slot-form">
          <input type="hidden" name="id" value={e.id} />
          <button type="submit" name="direction" value="up" class="secondary" aria-label={t("admin-faq-move-up-named", { question: e.question })}>{t("admin-faq-move-up")}</button>
        </form>
      {/if}
      {#if i < data.entries.length - 1}
        <form method="POST" action="?/move" class="slot-form">
          <input type="hidden" name="id" value={e.id} />
          <button type="submit" name="direction" value="down" class="secondary" aria-label={t("admin-faq-move-down-named", { question: e.question })}>{t("admin-faq-move-down")}</button>
        </form>
      {/if}
      <form method="POST" action="?/delete" class="slot-form">
        <input type="hidden" name="id" value={e.id} />
        <button type="submit" class="danger" aria-label={t("admin-faq-delete-named", { question: e.question })}>{t("admin-faq-delete")}</button>
      </form>
    </div>
  </section>
{:else}
  <p class="panel muted">{t("faq-empty")}</p>
{/each}

<form method="POST" action="?/create" class="panel form narrow">
  <h2>{t("admin-faq-create")}</h2>
  {#if errorFor("create")}<p class="form-error" role="alert">{t(`admin-faq-error-${errorFor("create")}`)}</p>{/if}
  {#if data.full}
    <p class="muted">{t("admin-faq-error-full")}</p>
  {:else}
    {@render fields("new", typed.question || typed.answer ? { question: typed.question ?? "", answer: typed.answer ?? "" } : null)}
    <div class="actions"><button type="submit">{t("admin-create")}</button></div>
  {/if}
</form>

<form method="POST" action="?/restore" class="panel form narrow">
  <h2>{t("admin-faq-restore")}</h2>
  <p class="muted">{t("admin-faq-restore-hint")}</p>
  {#if errorFor("restore")}<p class="form-error" role="alert">{t("admin-faq-error-confirm")}</p>{/if}
  <label class="check"><input type="checkbox" name="confirm" /> {t("admin-faq-restore-confirm")}</label>
  <div class="actions"><button type="submit" class="danger">{t("admin-faq-restore-submit")}</button></div>
</form>
