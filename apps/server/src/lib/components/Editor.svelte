<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- The one editor (#228), for posts, private messages, quick reply and signatures: phpBB2's
     formatting buttons, names after "@" (posts only, ADR 0032), the text box, the smilies and
     the hint. Without JavaScript it is a plain text box with the list of smiley codes. -->
<script lang="ts">
  import type { Translate } from "@postmodem/i18n";
  import { onMount } from "svelte";
  import { COLORS, type Edit, listed, SIZES, wrapped } from "#lib/editor.ts";
  import { roving } from "#lib/roving.ts";
  import type { EditorSmilies } from "#lib/smilies.ts";
  import MentionSuggestions from "./MentionSuggestions.svelte";
  import SmileyPicker from "./SmileyPicker.svelte";

  let {
    id = "source",
    name = "source",
    label,
    value,
    rows,
    maxlength,
    required = false,
    mentions = false,
    smilies = null,
    invalid = false,
    errorId,
    t,
  }: {
    id?: string;
    name?: string;
    label: string;
    value: string;
    rows: number;
    maxlength?: number;
    required?: boolean;
    /** Names after "@" are links here. */
    mentions?: boolean;
    smilies?: EditorSmilies | null;
    invalid?: boolean;
    /** The element that says what is wrong with the text, while something is. */
    errorId?: string;
    t: Translate;
  } = $props();

  let enhanced = $state(false);
  let textarea: HTMLTextAreaElement | undefined = $state();
  onMount(() => (enhanced = true));

  // Words where there is no sign everyone knows: the visible text must match the accessible
  // name (WCAG 2.5.3).
  const BUTTONS: { key: string; sign?: string; edit: (selected: string) => Edit }[] = [
    { key: "b", sign: "B", edit: (s) => wrapped(s, "b") },
    { key: "i", sign: "I", edit: (s) => wrapped(s, "i") },
    { key: "u", sign: "U", edit: (s) => wrapped(s, "u") },
    { key: "quote", sign: "„”", edit: (s) => wrapped(s, "quote") },
    { key: "code", sign: "</>", edit: (s) => wrapped(s, "code") },
    { key: "url", edit: (s) => wrapped(s, "url") },
    { key: "img", edit: (s) => wrapped(s, "img") },
    { key: "list", edit: (s) => listed(s) },
    { key: "list-numbered", edit: (s) => listed(s, "1") },
  ];
  // Rows of buttons and not <select>s, as phpBB2 had: an arrow key in a closed <select> would
  // already write a tag (WCAG 3.2.2).
  const CHOICES = [
    { key: "color", values: COLORS },
    { key: "size", values: SIZES },
  ] as const;
  let opened = $state<"color" | "size" | null>(null);
  const choices = $derived(CHOICES.find((c) => c.key === opened));
  const toggles: Record<string, HTMLButtonElement> = $state({});

  function write(edit: (selected: string) => Edit) {
    if (!textarea) return;
    const { selectionStart: a, selectionEnd: b, value: text } = textarea;
    const { text: written, start, end } = edit(text.slice(a, b));
    textarea.setRangeText(written, a, b, "end");
    textarea.setSelectionRange(a + start, a + end);
    opened = null;
    textarea.focus();
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.key !== "Escape" || !opened) return;
    e.preventDefault();
    toggles[opened]?.focus();
    opened = null;
  }
  // Pressing a button leaves the cursor in the text, so a phone's keyboard stays open.
  const keepCursor = (e: MouseEvent) => e.preventDefault();
</script>

<label for={id}>{label}</label>
<div class="editor">
  {#if enhanced}
    <!-- It stays in view while a long text scrolls. -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="editor-bar" {onkeydown}>
      <div class="toolbar" role="toolbar" tabindex="-1" aria-label={t("posting-toolbar")} aria-controls={id} onmousedown={keepCursor} {@attach roving}>
        {#each BUTTONS as b (b.key)}
          <button type="button" class="secondary" onclick={() => write(b.edit)} aria-label={b.sign ? t(`posting-tag-${b.key}`) : undefined}>{b.sign ?? t(`posting-tag-${b.key}`)}</button>
        {/each}
        {#each CHOICES as c (c.key)}
          <button
            type="button"
            class="secondary"
            aria-expanded={opened === c.key}
            aria-controls={opened === c.key ? `${id}-choices` : undefined}
            bind:this={toggles[c.key]}
            onclick={() => (opened = opened === c.key ? null : c.key)}>{t(`posting-tag-${c.key}`)}</button>
        {/each}
      </div>
      {#if choices}
        {#key choices.key}
          <div class="toolbar choices" id={`${id}-choices`} role="toolbar" tabindex="-1" aria-label={t(`posting-tag-${choices.key}`)} aria-controls={id} onmousedown={keepCursor} {@attach roving}>
            {#each choices.values as v (v)}
              <button type="button" class="secondary" onclick={() => write((s) => wrapped(s, choices.key, v))}>{#if choices.key === "color"}<span class={`swatch bb-color bb-color-${v}`} aria-hidden="true"></span> {/if}{t(`posting-${choices.key}-${v}`)}</button>
            {/each}
          </div>
        {/key}
      {/if}
      {#if mentions}<MentionSuggestions {textarea} {t} />{/if}
    </div>
  {/if}
  <textarea
    {id}
    {name}
    {rows}
    {required}
    {maxlength}
    bind:this={textarea}
    aria-invalid={invalid ? "true" : undefined}
    aria-describedby={errorId ? `${errorId} ${id}-hint` : `${id}-hint`}>{value}</textarea>
</div>
{#if smilies}<SmileyPicker {smilies} {textarea} {enhanced} {t} />{/if}
<p class="muted" id={`${id}-hint`}>{t("posting-bbcode-hint")}{#if mentions}{" "}{t("posting-mention-hint")}{/if} <a href="/faq/bbcode" target="_blank">{t("posting-bbcode-guide")}</a></p>
