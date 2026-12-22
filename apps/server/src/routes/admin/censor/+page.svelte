<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { translator } from "@postmodem/i18n";

  let { data, form } = $props();
  const t = $derived(translator(data.locale));
  const errorFor = (action: string, id?: string) =>
    form && "error" in form && form.action === action && (id === undefined || ("id" in form && form.id === id))
      ? (form.error as string)
      : null;
  const typed = $derived((form && "values" in form ? form.values : undefined) ?? null);
  // An entry that went missing meanwhile has no section of its own to show its error in.
  const missing = $derived(errorFor("delete") ?? (errorFor("update") === "missing" ? "missing" : null));
</script>

<svelte:head><title>{t("admin-censor")} · {data.boardName}</title></svelte:head>

<h1 class="page-title">{t("admin-censor")}</h1>
<p class="muted">{t("admin-censor-intro")}</p>
{#if form && "done" in form}<p class="panel notice" role="status">{t("admin-saved", { count: 1 })}</p>{/if}
{#if missing}<p class="form-error" role="alert">{t("admin-censor-error-missing")}</p>{/if}

{#snippet fields(prefix: string, entry: { word: string; replacement: string } | null)}
  <label for={`${prefix}-word`}>{t("admin-censor-word")}</label>
  <input
    id={`${prefix}-word`}
    name="word"
    maxlength={data.limits.word}
    required
    value={entry?.word ?? ""}
    aria-describedby="censor-word-hint"
  />
  <label for={`${prefix}-replacement`}>{t("admin-censor-replacement")}</label>
  <input
    id={`${prefix}-replacement`}
    name="replacement"
    maxlength={data.limits.replacement}
    required
    value={entry?.replacement ?? ""}
  />
{/snippet}

<form method="POST" action="?/create" class="panel form narrow">
  <h2>{t("admin-censor-create")}</h2>
  {#if errorFor("create")}<p class="form-error" role="alert">{t(`admin-censor-error-${errorFor("create")}`)}</p>{/if}
  <p class="muted" id="censor-word-hint">{t("admin-censor-word-hint")}</p>
  {#if data.full}
    <p class="muted">{t("admin-censor-error-full")}</p>
  {:else}
    {@render fields("new", errorFor("create") ? typed : null)}
    <div class="actions"><button type="submit">{t("admin-create")}</button></div>
  {/if}
</form>

{#each data.words as w, i (w.word)}
  {@const error = errorFor("update", w.word)}
  <section class="panel" aria-label={w.word}>
    <h2>{w.word} → {w.replacement}</h2>
    {#if error}<p class="form-error" role="alert">{t(`admin-censor-error-${error}`)}</p>{/if}
    <details open={error ? true : undefined}>
      <summary>{t("admin-censor-edit")}</summary>
      <form method="POST" action="?/update" class="form">
        <input type="hidden" name="id" value={w.word} />
        {@render fields(`censor-${i}`, error ? typed : w)}
        <div class="actions"><button type="submit">{t("posting-save")}</button></div>
      </form>
    </details>
    <div class="actions">
      <form method="POST" action="?/delete" class="slot-form">
        <input type="hidden" name="id" value={w.word} />
        <button type="submit" class="danger" aria-label={t("admin-censor-delete-named", { word: w.word })}>{t("admin-censor-delete")}</button>
      </form>
    </div>
  </section>
{:else}
  <p class="panel muted">{t("admin-censor-empty")}</p>
{/each}
