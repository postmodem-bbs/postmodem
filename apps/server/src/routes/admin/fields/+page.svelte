<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { translator } from "@postmodem/i18n";

  let { data, form } = $props();
  const t = $derived(translator(data.locale));
  const errorFor = (action: string, id?: number) =>
    form && "error" in form && form.action === action && (id === undefined || ("id" in form && form.id === id))
      ? (form.error as string)
      : null;
  type Field = (typeof data.fields)[number];
</script>

<svelte:head><title>{t("admin-fields")} · {data.boardName}</title></svelte:head>

<h1 class="page-title">{t("admin-fields")}</h1>
<p class="muted">{t("admin-fields-intro")}</p>
{#if form && "done" in form}<p class="panel notice" role="status">{t("admin-saved", { count: 1 })}</p>{/if}

{#snippet definition(prefix: string, f: Field | null)}
  <label for={`${prefix}-title`}>{t("admin-field-title")}</label>
  <input
    id={`${prefix}-title`}
    name="title"
    maxlength={data.limits.title}
    required
    value={f?.title ?? ""}
    aria-describedby={f?.translated ? `${prefix}-title-hint` : undefined}
  />
  {#if f?.translated}<p class="muted" id={`${prefix}-title-hint`}>{t("admin-field-translated-hint")}</p>{/if}
  {#if !f}
    <label for={`${prefix}-type`}>{t("admin-field-type")}</label>
    <select id={`${prefix}-type`} name="type" aria-describedby={`${prefix}-type-hint`}>
      {#each data.types as type (type)}<option value={type}>{t(`admin-field-type-${type}`)}</option>{/each}
    </select>
    <p class="muted" id={`${prefix}-type-hint`}>{t("admin-field-type-hint")}</p>
  {/if}
  <label for={`${prefix}-help`}>{t("admin-field-help")}</label>
  <input id={`${prefix}-help`} name="help" maxlength={data.limits.help} value={f?.help ?? ""} />
  {#if !f || f.type === "select"}
    <label for={`${prefix}-options`}>{t("admin-field-options")}</label>
    <textarea id={`${prefix}-options`} name="options" rows="4" aria-describedby={`${prefix}-options-hint`}>{f?.options.join("\n") ?? ""}</textarea>
    <p class="muted" id={`${prefix}-options-hint`}>{t("admin-field-options-hint")}</p>
  {/if}
  {#if !f || ["text", "textarea", "link", "number"].includes(f.type)}
    <div class="field-limits">
      <span><label for={`${prefix}-min`}>{t("admin-field-min")}</label> <input id={`${prefix}-min`} name="min" inputmode="numeric" size="8" value={f?.min ?? ""} /></span>
      <span><label for={`${prefix}-max`}>{t("admin-field-max")}</label> <input id={`${prefix}-max`} name="max" inputmode="numeric" size="8" value={f?.max ?? ""} /></span>
    </div>
    <p class="muted">{t("admin-field-limits-hint")}</p>
  {/if}
  <fieldset class="choices">
    <legend>{t("admin-field-visibility")}</legend>
    {#each data.visibility as v (v)}
      <label class="check"><input type="radio" name="visibility" value={v} checked={(f?.visibility ?? "everyone") === v} /> {t(`admin-field-visibility-${v}`)}</label>
    {/each}
  </fieldset>
  <fieldset class="choices">
    <legend>{t("admin-field-editable")}</legend>
    {#each data.editors as e (e)}
      <label class="check"><input type="radio" name="editable" value={e} checked={(f?.editable ?? "member") === e} /> {t(`admin-field-editable-${e}`)}</label>
    {/each}
  </fieldset>
  <label class="check"><input type="checkbox" name="required" checked={f?.required ?? false} aria-describedby={`${prefix}-required-hint`} /> {t("admin-field-required")}</label>
  <p class="muted" id={`${prefix}-required-hint`}>{t("admin-field-required-hint")}</p>
  <fieldset class="choices">
    <legend>{t("admin-field-placements")}</legend>
    {#each data.placements as p (p)}
      <label class="check"><input type="checkbox" name="placements" value={p} checked={f ? f.placements.includes(p) : p === "profile"} /> {t(`admin-field-placement-${p}`)}</label>
    {/each}
  </fieldset>
{/snippet}

{#each data.fields as f, i (f.id)}
  {@const error = errorFor("update", f.id)}
  {@const deleteError = errorFor("delete", f.id)}
  <section class="panel" aria-label={f.title}>
    <h2>{f.title} <span class="muted">· {t(`admin-field-type-${f.type}`)}{#if f.required} · {t("admin-field-required-short")}{/if}</span></h2>
    {#if error}<p class="form-error" role="alert">{t(`admin-field-error-${error}`)}</p>{/if}
    <details open={error ? true : undefined}>
      <summary>{t("admin-field-edit")}</summary>
      <form method="POST" action="?/update" class="form">
        <input type="hidden" name="id" value={f.id} />
        {@render definition(`field-${f.id}`, f)}
        <div class="actions"><button type="submit">{t("posting-save")}</button></div>
      </form>
    </details>
    <div class="field-admin-actions">
      {#if i > 0}
        <form method="POST" action="?/move" class="slot-form">
          <input type="hidden" name="id" value={f.id} /><input type="hidden" name="direction" value="up" />
          <button type="submit" aria-label={t("admin-field-move-up-named", { field: f.title })}>{t("admin-field-move-up")}</button>
        </form>
      {/if}
      {#if i < data.fields.length - 1}
        <form method="POST" action="?/move" class="slot-form">
          <input type="hidden" name="id" value={f.id} /><input type="hidden" name="direction" value="down" />
          <button type="submit" aria-label={t("admin-field-move-down-named", { field: f.title })}>{t("admin-field-move-down")}</button>
        </form>
      {/if}
    </div>
    <details open={deleteError ? true : undefined}>
      <summary>{t("admin-field-delete")}</summary>
      <form method="POST" action="?/delete" class="form">
        <input type="hidden" name="id" value={f.id} />
        {#if deleteError}<p class="form-error" role="alert">{t(`admin-field-error-${deleteError}`)}</p>{/if}
        <label class="check"><input type="checkbox" name="confirm" required /> {t("admin-field-delete-confirm")}</label>
        <div class="actions"><button type="submit" class="danger" aria-label={t("admin-field-delete-named", { field: f.title })}>{t("admin-field-delete")}</button></div>
      </form>
    </details>
  </section>
{:else}
  <p class="panel muted">{t("admin-fields-none")}</p>
{/each}

<form method="POST" action="?/create" class="panel form narrow">
  <h2>{t("admin-field-create")}</h2>
  {#if errorFor("create")}<p class="form-error" role="alert">{t(`admin-field-error-${errorFor("create")}`)}</p>{/if}
  {@render definition("new", null)}
  <div class="actions"><button type="submit">{t("admin-create")}</button></div>
</form>
