<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import type { Refusal } from "@postmodem/core";
  import { translator } from "@postmodem/i18n";
  import { onMount, tick } from "svelte";
  import { page } from "$app/state";
  import Breadcrumbs from "#lib/components/Breadcrumbs.svelte";
  import { links } from "#lib/links.ts";

  let { data, form } = $props();
  // A package's refusal (EP-3 veto, EP-5 denial), shown in its own words.
  const refusal = $derived((form as { refusal?: Refusal | null } | null)?.refusal ?? null);
  const t = $derived(translator(data.locale));
  const urls = $derived(links());
  const values = $derived(form?.values ?? data.values);
  // The poll's rows: what the form had, at least two, plus the rows added on this page.
  let added = $state(0);
  const pollRows = $derived.by(() => {
    const rows = [...(values.poll?.options ?? [])];
    while (rows.length < 2) rows.push({ position: null, text: "" });
    for (let i = 0; i < added; i++) rows.push({ position: null, text: "" });
    return rows;
  });
  const canAddOption = $derived(pollRows.length < data.poll.maxOptions);
  async function addOption() {
    added += 1;
    await tick();
    document.getElementById(`poll-option-${pollRows.length - 1}`)?.focus();
  }
  const heading = $derived(
    data.mode === "newtopic"
      ? t("posting-new-topic")
      : data.mode === "editpost"
        ? t("posting-edit")
        : data.mode === "delete"
          ? t("posting-delete")
          : t("posting-reply"),
  );
  // Named actions keep the mode and ids in the query string (?mode=…&t=…&/submit).
  const action = (name: string) => `${page.url.search}&/${name}`;

  // BBCode toolbar: an enhancement, shown only once JavaScript runs.
  let enhanced = $state(false);
  let textarea: HTMLTextAreaElement | undefined = $state();
  onMount(() => (enhanced = true));
  const TAGS = [
    { tag: "b", label: "B" },
    { tag: "i", label: "I" },
    { tag: "u", label: "U" },
    { tag: "quote", label: "„”" },
    { tag: "code", label: "</>" },
    // Words, not "URL"/"IMG": the visible text must match the accessible name (WCAG 2.5.3).
    { tag: "url", label: null },
    { tag: "img", label: null },
  ];
  function wrap(tag: string) {
    const el = textarea;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b, value } = el;
    const open = `[${tag}]`;
    const close = `[/${tag}]`;
    el.setRangeText(`${open}${value.slice(a, b)}${close}`, a, b, "select");
    el.setSelectionRange(a + open.length, b + open.length);
    el.focus();
  }
</script>

<svelte:head>
  <title>{heading} · {data.boardName}</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<Breadcrumbs
  crumbs={[{ id: data.forum.id, ref: data.forum, title: data.forum.title }]}
  current={data.topic?.title ?? heading}
  {t}
/>
<h1 class="page-title">{heading}</h1>
{#if data.topic && data.mode !== "delete"}<p class="muted">{t("posting-in-topic")} <a href={urls.topic(data.topic)}>{data.topic.title}</a></p>{/if}

{#if form?.problem}
  <p class="form-error" role="alert" id="posting-error">
    {#if form.problem === "refused" && refusal}
      {t(`${refusal.package}-${refusal.code}`, refusal.params ?? {})}
    {:else}
      {t(`posting-error-${form.problem}`, { seconds: form.waitSeconds ?? 0, max: data.poll.maxOptions })}
    {/if}
  </p>
{/if}

{#if data.mode === "delete"}
  <form method="POST" action={action("delete")} class="panel narrow actions">
    <p>{t("posting-delete-confirm")}</p>
    <button type="submit" class="danger">{t("posting-delete-submit")}</button>
    <a href={data.postId ? urls.post(data.postId) : "/"}>{t("posting-cancel")}</a>
  </form>
{:else}
  {#if form?.preview}
    <div class="panel preview">
      <h2>{t("posting-preview")}</h2>
      <!-- Rendered by @postmodem/markup: allow-listed, sanitised HTML (ADR 0014). -->
      <div class="post-body">{@html form.preview}</div>
    </div>
  {/if}

  <form method="POST" action={action("submit")} class="panel form posting" novalidate>
    {#if data.editsTitle}
      <label for="title">{t("posting-title")}</label>
      <input id="title" name="title" maxlength="100" required defaultValue={values.title} autocomplete="off" />
    {:else}
      <label for="subject">{t("posting-subject")} <span class="muted">({t("posting-optional")})</span></label>
      <input id="subject" name="subject" maxlength="100" defaultValue={values.subject} autocomplete="off" />
    {/if}
    {#if data.types.length > 1}
      <label for="type">{t("posting-type")}</label>
      <select id="type" name="type">
        {#each data.types as type (type)}
          <option value={type} selected={values.type === type}>{t(`posting-type-${type}`)}</option>
        {/each}
      </select>
    {/if}

    <label for="source">{t("posting-body")}</label>
    {#if enhanced}
      <div class="toolbar" role="toolbar" aria-label={t("posting-toolbar")} aria-controls="source">
        {#each TAGS as b (b.tag)}
          <button type="button" class="secondary" onclick={() => wrap(b.tag)} aria-label={b.label ? t(`posting-tag-${b.tag}`) : undefined}>{b.label ?? t(`posting-tag-${b.tag}`)}</button>
        {/each}
      </div>
    {/if}
    <textarea
      id="source"
      name="source"
      rows="14"
      required
      maxlength={data.maxLength}
      bind:this={textarea}
      aria-describedby={form?.problem ? "posting-error source-hint" : "source-hint"}
    >{values.source}</textarea>
    <p class="muted" id="source-hint">{t("posting-bbcode-hint")} {t("posting-mention-hint")} <a href="/faq/bbcode" target="_blank">{t("posting-bbcode-guide")}</a></p>


    <div class="actions">
      <button type="submit" name="intent" value="submit">{data.mode === "editpost" ? t("posting-save") : t("posting-submit")}</button>
      <button type="submit" name="intent" value="preview" class="secondary">{t("posting-preview")}</button>
    </div>
    <!-- Below the buttons, as in phpBB2: Enter in any field submits with the first submit button,
         which must be "Post", never "Add option" or "Delete poll". -->
    {#if data.poll.editable && values.poll}
      <fieldset class="poll-fields">
        <legend>{t("posting-poll")}</legend>
        <input type="hidden" name="poll_fields" value="1" />
        {#if data.poll.hasVotes}
          <p class="notice" id="poll-votes-note">{t("posting-poll-moderator-note")}</p>
        {:else if !data.poll.exists}
          <p class="muted">{t("posting-poll-intro")}</p>
        {/if}
        <label for="poll-question">{t("posting-poll-question")}</label>
        <input id="poll-question" name="poll_question" maxlength="255" defaultValue={values.poll.question} autocomplete="off" />
        <p class="muted" id="poll-options-hint">{t("posting-poll-options-hint", { max: data.poll.maxOptions })}</p>
        <ol class="poll-option-rows">
          {#each pollRows as option, i (i)}
            <li>
              <label for={`poll-option-${i}`}>{t("posting-poll-option", { n: i + 1 })}</label>
              <input
                id={`poll-option-${i}`}
                name="poll_option"
                maxlength="255"
                defaultValue={option.text}
                autocomplete="off"
                aria-describedby="poll-options-hint"
              />
              <input type="hidden" name="poll_position" value={option.position ?? ""} />
            </li>
          {/each}
        </ol>
        {#if canAddOption}
          {#if enhanced}
            <button type="button" class="secondary" onclick={addOption}>{t("posting-poll-add")}</button>
          {:else}
            <button type="submit" name="intent" value="poll-add" class="secondary" formnovalidate>{t("posting-poll-add")}</button>
          {/if}
        {/if}
        <label for="poll-days">{t("posting-poll-days")}</label>
        <input id="poll-days" name="poll_days" type="number" inputmode="numeric" min="0" max="3650" step="1" defaultValue={values.poll.days} aria-describedby="poll-days-hint" />
        {#if values.poll.daysWas !== null}<input type="hidden" name="poll_days_was" value={values.poll.daysWas} />{/if}
        <p class="muted" id="poll-days-hint">{t("posting-poll-days-hint")}</p>
        {#if data.poll.exists}
          <button type="submit" name="intent" value="poll-delete" class="danger">{t("posting-poll-delete")}</button>
        {/if}
      </fieldset>
    {:else if data.poll.exists && data.poll.hasVotes}
      <p class="muted">{t("posting-poll-locked-note")}</p>
    {/if}
  </form>
{/if}
