<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { translator } from "@postmodem/i18n";

  let { data, form } = $props();
  const t = $derived(translator(data.locale));
  const id = (key: string) => key.replace(/\./g, "-");
  const errors = $derived<string[]>(form?.errors ?? []);
  const typed = $derived<Record<string, string>>(form?.typed ?? {});
  /** Optional help under a field: the translator returns the id of a message that doesn't exist. */
  const help = (key: string) => {
    const message = `setting-${id(key)}-help`;
    const text = t(message);
    return text === message ? "" : text;
  };
  const describedBy = (key: string) =>
    [help(key) && `${id(key)}-help`, errors.includes(key) && `${id(key)}-error`].filter(Boolean).join(" ") || undefined;
</script>

<svelte:head><title>{t("admin-package-settings", { name: data.name })} · {data.boardName}</title></svelte:head>

<h1 class="page-title">{t("admin-package-settings", { name: data.name })}</h1>
<p><a href="/admin/packages">{t("admin-package-settings-back")}</a></p>
<p class="muted">{data.description}</p>
{#if form && "saved" in form}<p class="panel notice" role="status">{t("admin-saved", { count: form.saved ?? 0 })}</p>{/if}
{#if errors.length}<p class="form-error" role="alert">{t("form-has-errors")}</p>{/if}

<form method="POST" class="panel form admin-form" novalidate>
  {#each data.fields as f (f.key)}
    {@const name = id(f.key)}
    {@const invalid = errors.includes(f.key) ? "true" : undefined}
    {#if f.type === "boolean"}
      <label class="check"><input type="checkbox" name={f.key} checked={f.value === true} aria-describedby={describedBy(f.key)} /> {t(`setting-${name}`)}</label>
    {:else}
      <label for={name}>{t(`setting-${name}`)}</label>
      {#if f.type === "select"}
        <select id={name} name={f.key} aria-describedby={describedBy(f.key)}>
          {#each f.options as o (o)}<option value={o} selected={f.value === o}>{t(`setting-${name}-${o}`)}</option>{/each}
        </select>
      {:else if f.type === "number"}
        <input id={name} name={f.key} type="number" min={f.min} max={f.max} step={f.whole ? 1 : "any"} value={typed[f.key] ?? f.value} aria-invalid={invalid} aria-describedby={describedBy(f.key)} />
      {:else}
        <input id={name} name={f.key} type="text" maxlength={f.maxLength} value={typed[f.key] ?? f.value} aria-invalid={invalid} aria-describedby={describedBy(f.key)} />
      {/if}
    {/if}
    {#if help(f.key)}<p class="hint" id="{name}-help">{help(f.key)}</p>{/if}
    {#if invalid}<p class="field-error" id="{name}-error">{f.type === "number" && f.min !== undefined && f.max !== undefined ? t("admin-invalid-number", { min: f.min, max: f.max }) : t("admin-invalid-value")}</p>{/if}
  {/each}
  <div class="actions"><button type="submit">{t("posting-save")}</button></div>
</form>
