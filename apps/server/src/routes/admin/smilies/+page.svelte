<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { translator } from "@postmodem/i18n";

  let { data, form } = $props();
  const t = $derived(translator(data.locale));
  const error = $derived(form && "error" in form ? { action: form.action, code: form.error as string } : null);
  const failedId = $derived(form && "error" in form && "id" in form ? form.id : null);
  const typed = $derived(form && "values" in form ? form.values : null);
  const report = $derived(form && "report" in form ? form.report : null);
  // Shown at the top: these forms are gone, or have no place of their own for a message.
  const general = $derived(error && (error.action === "move" || error.action === "delete" || (error.action === "update" && error.code === "missing")) ? error.code : null);
</script>

<svelte:head><title>{t("admin-smilies")} · {data.boardName}</title></svelte:head>

<h1 class="page-title">{t("admin-smilies")}</h1>
<p class="muted">{t("admin-smilies-intro")}</p>
{#if report}
  <div class="panel notice" role="status">
    <p>{t("admin-smilies-imported", { added: report.added ?? 0, replaced: report.replaced ?? 0, kept: report.kept ?? 0 })}</p>
    {#if report.withoutImage}<p>{t("admin-smilies-import-without-image", { count: report.withoutImage, names: report.examples ?? "" })}</p>{/if}
    {#if report.unreadable}<p>{t("admin-smilies-import-unreadable", { count: report.unreadable })}</p>{/if}
    {#if report.full}<p>{t("admin-smilies-error-full")}</p>{/if}
  </div>
{:else if form && "done" in form}
  <p class="panel notice" role="status">{t("admin-saved", { count: 1 })}</p>
{/if}
{#if general}<p class="form-error" role="alert">{t(`admin-smilies-error-${general}`)}</p>{/if}

{#snippet fields(prefix: string, smiley: { code: string; description: string } | null, isNew: boolean)}
  <label for={`${prefix}-code`}>{t("admin-smilies-code")}</label>
  <input id={`${prefix}-code`} name="code" maxlength={data.limits.code} required autocomplete="off" value={smiley?.code ?? ""} aria-describedby={isNew ? `${prefix}-code-hint` : undefined} />
  {#if isNew}<p class="muted" id={`${prefix}-code-hint`}>{t("admin-smilies-code-hint")}</p>{/if}
  <label for={`${prefix}-description`}>{t("smilies-description")}</label>
  <input id={`${prefix}-description`} name="description" maxlength={data.limits.description} autocomplete="off" value={smiley?.description ?? ""} aria-describedby={isNew ? `${prefix}-description-hint` : undefined} />
  {#if isNew}<p class="muted" id={`${prefix}-description-hint`}>{t("admin-smilies-description-hint")}</p>{/if}
  <label for={`${prefix}-image`}>{isNew ? t("smilies-image") : t("admin-smilies-new-image")}</label>
  <input id={`${prefix}-image`} name="image" type="file" required={isNew} accept="image/png,image/gif,image/jpeg,image/webp" aria-describedby={isNew ? `${prefix}-image-hint` : undefined} />
  {#if isNew}<p class="muted" id={`${prefix}-image-hint`}>{t("admin-smilies-image-hint")}</p>{/if}
{/snippet}

{#if data.smilies.length}
  <ol class="panel smiley-admin">
    {#each data.smilies as s, i (s.id)}
      {@const failed = error?.action === "update" && failedId === s.id && !general ? error.code : null}
      <li>
        <img src={s.url} alt="" loading="lazy" />
        <div><code>{s.code}</code> {s.description}</div>
        <div class="smiley-actions">
          {#if i > 0}
            <form method="POST" action="?/move" class="slot-form">
              <input type="hidden" name="id" value={s.id} />
              <button type="submit" name="direction" value="up" class="secondary" aria-label={t("admin-smilies-move-up-named", { code: s.code })}>↑</button>
            </form>
          {/if}
          {#if i < data.smilies.length - 1}
            <form method="POST" action="?/move" class="slot-form">
              <input type="hidden" name="id" value={s.id} />
              <button type="submit" name="direction" value="down" class="secondary" aria-label={t("admin-smilies-move-down-named", { code: s.code })}>↓</button>
            </form>
          {/if}
          <form method="POST" action="?/delete" class="slot-form">
            <input type="hidden" name="id" value={s.id} />
            <button type="submit" class="danger" aria-label={t("admin-smilies-delete-named", { code: s.code })}>{t("admin-smilies-delete")}</button>
          </form>
        </div>
        <details open={failed ? true : undefined}>
          <summary aria-label={t("admin-smilies-edit-named", { code: s.code })}>{t("admin-smilies-edit")}</summary>
          {#if failed}<p class="form-error" role="alert">{t(`admin-smilies-error-${failed}`)}</p>{/if}
          <form method="POST" action="?/update" enctype="multipart/form-data" class="form narrow">
            <input type="hidden" name="id" value={s.id} />
            {@render fields(`s${s.id}`, s, false)}
            <label for={`s${s.id}-place`}>{t("admin-smilies-place")}</label>
            <input id={`s${s.id}-place`} name="place" type="number" min="1" max={data.smilies.length} required value={i + 1} />
            <div class="actions"><button type="submit">{t("posting-save")}</button></div>
          </form>
        </details>
      </li>
    {/each}
  </ol>
{:else}
  <p class="panel muted">{t("smilies-none")}</p>
{/if}

<form method="POST" action="?/create" enctype="multipart/form-data" class="panel form narrow">
  <h2>{t("admin-smilies-create")}</h2>
  {#if error?.action === "create"}<p class="form-error" role="alert">{t(`admin-smilies-error-${error.code}`)}</p>{/if}
  {#if data.full}
    <p class="muted">{t("admin-smilies-error-full")}</p>
  {:else}
    {@render fields("new", typed ?? null, true)}
    <div class="actions"><button type="submit">{t("admin-create")}</button></div>
  {/if}
</form>

{#if data.builtInMissing && !data.full}
  <form method="POST" action="?/builtIn" class="panel form narrow">
    <h2>{t("admin-smilies-built-in")}</h2>
    <p class="muted">{t("admin-smilies-built-in-hint", { count: data.builtInMissing })}</p>
    <div class="actions"><button type="submit">{t("admin-smilies-built-in-submit")}</button></div>
  </form>
{/if}

<form method="POST" action="?/import" enctype="multipart/form-data" class="panel form narrow">
  <h2>{t("admin-smilies-import")}</h2>
  {#if error?.action === "import"}<p class="form-error" role="alert">{t(`admin-smilies-error-${error.code}`)}</p>{/if}
  <label for="pack-files">{t("admin-smilies-import-files")}</label>
  <input id="pack-files" name="files" type="file" multiple required accept=".zip,.pak,.gif,.png,.jpg,.jpeg,.webp" aria-describedby="pack-files-hint" />
  <p class="muted" id="pack-files-hint">{t("admin-smilies-import-hint")}</p>
  <label class="check"><input type="checkbox" name="replace" /> {t("admin-smilies-import-replace")}</label>
  <div class="actions"><button type="submit">{t("admin-smilies-import-submit")}</button></div>
</form>

{#if data.smilies.length}
  <div class="panel narrow">
    <h2>{t("admin-smilies-export")}</h2>
    <p class="muted">{t("admin-smilies-export-hint")}</p>
    <p><a href="/admin/smilies/export" download data-sveltekit-reload>{t("admin-smilies-export-submit")}</a></p>
  </div>

  <form method="POST" action="?/deleteAll" class="panel form narrow">
    <h2>{t("admin-smilies-delete-all")}</h2>
    <p class="muted">{t("admin-smilies-delete-all-hint")}</p>
    {#if error?.action === "deleteAll"}<p class="form-error" role="alert">{t("admin-smilies-error-confirm")}</p>{/if}
    <label class="check"><input type="checkbox" name="confirm" /> {t("admin-smilies-delete-all-confirm")}</label>
    <div class="actions"><button type="submit" class="danger">{t("admin-smilies-delete-all")}</button></div>
  </form>
{/if}
