<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- The board's own profile fields (#150) on a form: an input for each the viewer may change,
     the value as text for one only staff may change. A date is a day and a month list and a
     four-digit year, with what others see of it, so it works without JavaScript. -->
<script lang="ts">
  import type { Translate } from "@postmodem/i18n";
  import type { FieldInput } from "#lib/server/profile-fields.ts";

  let {
    fields,
    months,
    errors,
    typed,
    t,
  }: {
    fields: FieldInput[];
    months: string[];
    errors: Record<string, string>;
    /** What was typed, when saving failed: it wins over the stored values. */
    typed: Record<string, string> | null;
    t: Translate;
  } = $props();

  const id = (key: string) => `field-${key.replace(/\./g, "-")}`;
  const text = (f: FieldInput) => (typed ? (typed[f.key] ?? "") : f.value == null ? "" : String(f.value));
  type DateParts = { day: string; month: string; year: string; showDay: boolean; showYear: boolean };
  const date = (f: FieldInput): DateParts => {
    if (typed)
      return {
        day: typed[`${f.key}.day`] ?? "",
        month: typed[`${f.key}.month`] ?? "",
        year: typed[`${f.key}.year`] ?? "",
        showDay: typed[`${f.key}.showDay`] === "on",
        showYear: typed[`${f.key}.showYear`] === "on",
      };
    const v = f.value as { day: number; month: number; year: number | null; showDay: boolean; showYear: boolean } | null;
    return v
      ? { day: String(v.day), month: String(v.month), year: v.year === null ? "" : String(v.year), showDay: v.showDay, showYear: v.showYear }
      : { day: "", month: "", year: "", showDay: true, showYear: false };
  };
  const problem = (f: FieldInput) =>
    errors[f.key] ? t(`field-error-${errors[f.key]}`, { min: f.min ?? 0, max: f.max ?? 0 }) : "";
  const describedBy = (f: FieldInput) =>
    [errors[f.key] ? `${id(f.key)}-error` : "", f.help ? `${id(f.key)}-help` : ""].filter(Boolean).join(" ") || undefined;
</script>

{#each fields as f (f.key)}
  {#if !f.editable}
    <div class="field-readonly">
      <span class="field-label">{f.title}</span>
      <span>{f.shown}</span>
      <p class="hint">{t("field-staff-only")}</p>
    </div>
  {:else if f.type === "date"}
    {@const d = date(f)}
    <fieldset class="field-date" aria-describedby={describedBy(f)}>
      <legend>{f.title}{#if f.required} <span class="muted">{t("field-required")}</span>{/if}</legend>
      <div class="date-parts">
        <span>
          <label for="{id(f.key)}-day">{t("field-date-day")}</label>
          <select id="{id(f.key)}-day" name="{f.key}.day" required={f.required || undefined} aria-invalid={errors[f.key] ? "true" : undefined}>
            <option value="">—</option>
            {#each Array.from({ length: 31 }, (_, i) => String(i + 1)) as day (day)}
              <option value={day} selected={d.day === day}>{day}</option>
            {/each}
          </select>
        </span>
        <span>
          <label for="{id(f.key)}-month">{t("field-date-month")}</label>
          <select id="{id(f.key)}-month" name="{f.key}.month" required={f.required || undefined} aria-invalid={errors[f.key] ? "true" : undefined}>
            <option value="">—</option>
            {#each months as name, i (i)}
              <option value={String(i + 1)} selected={d.month === String(i + 1)}>{name}</option>
            {/each}
          </select>
        </span>
        <span>
          <label for="{id(f.key)}-year">{t("field-date-year")}</label>
          <input
            id="{id(f.key)}-year"
            name="{f.key}.year"
            inputmode="numeric"
            pattern="[0-9]{4}"
            maxlength="4"
            size="4"
            defaultValue={d.year}
            aria-invalid={errors[f.key] ? "true" : undefined}
          />
        </span>
      </div>
      <label class="check"><input type="checkbox" name="{f.key}.showDay" checked={d.showDay} /> {t("field-date-show-day")}</label>
      <label class="check"><input type="checkbox" name="{f.key}.showYear" checked={d.showYear} /> {t("field-date-show-year")}</label>
      {#if f.help}<p class="hint" id="{id(f.key)}-help">{f.help}</p>{/if}
      {#if errors[f.key]}<p class="field-error" id="{id(f.key)}-error">{problem(f)}</p>{/if}
    </fieldset>
  {:else}
    <label for={id(f.key)}>{f.title}{#if f.required} <span class="muted">{t("field-required")}</span>{/if}</label>
    {#if f.type === "textarea"}
      <textarea
        id={id(f.key)}
        name={f.key}
        required={f.required || undefined}
        rows="3"
        maxlength={f.max ?? 2000}
        aria-invalid={errors[f.key] ? "true" : undefined}
        aria-describedby={describedBy(f)}>{text(f)}</textarea>
    {:else if f.type === "select"}
      <select id={id(f.key)} name={f.key} required={f.required || undefined} aria-invalid={errors[f.key] ? "true" : undefined} aria-describedby={describedBy(f)}>
        <option value="">—</option>
        {#each f.options as option (option)}
          <option value={option} selected={text(f) === option}>{option}</option>
        {/each}
      </select>
    {:else}
      <input
        id={id(f.key)}
        name={f.key}
        required={f.required || undefined}
        type={f.type === "link" ? "url" : "text"}
        inputmode={f.type === "number" ? "numeric" : undefined}
        maxlength={f.type === "number" ? undefined : (f.max ?? 255)}
        defaultValue={text(f)}
        autocomplete={f.key === "custom.from" ? "address-level2" : f.type === "link" ? "url" : "off"}
        aria-invalid={errors[f.key] ? "true" : undefined}
        aria-describedby={describedBy(f)}
      />
    {/if}
    {#if f.help}<p class="hint" id="{id(f.key)}-help">{f.help}</p>{/if}
    {#if errors[f.key]}<p class="field-error" id="{id(f.key)}-error">{problem(f)}</p>{/if}
  {/if}
{/each}
