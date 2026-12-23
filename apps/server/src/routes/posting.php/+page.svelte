<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import type { Refusal } from "@postmodem/core";
  import { translator } from "@postmodem/i18n";
  import { onMount, tick } from "svelte";
  import { browser } from "$app/env";
  import { page } from "$app/state";
  import Breadcrumbs from "#lib/components/Breadcrumbs.svelte";
  import Editor from "#lib/components/Editor.svelte";
  import { formatDateTime, isoDate } from "#lib/format.ts";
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
  // A new poll's fields stay folded until wanted, or if the form came back with something in them
  // ("Add option" without JavaScript sends back an empty row more).
  const pollStarted = $derived(
    Boolean(values.poll?.question || values.poll?.options.some((o) => o.text)) || (values.poll?.options.length ?? 0) > 2,
  );
  // Unfolded before this script started: starting it must not fold it again.
  const unfolded = browser && document.querySelector<HTMLDetailsElement>(".poll-fold")?.open === true;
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

  // Set once JavaScript runs.
  let enhanced = $state(false);
  onMount(() => (enhanced = true));
</script>

{#snippet pollFields(poll: NonNullable<typeof values.poll>)}
  <fieldset class="poll-fields">
    <legend>{t("posting-poll")}</legend>
    <input type="hidden" name="poll_fields" value="1" />
    {#if data.poll.hasVotes}
      <p class="notice" id="poll-votes-note">{t("posting-poll-moderator-note")}</p>
    {:else if !data.poll.exists}
      <p class="muted">{t("posting-poll-intro")}</p>
    {/if}
    <label for="poll-question">{t("posting-poll-question")}</label>
    <input id="poll-question" name="poll_question" maxlength="255" defaultValue={poll.question} autocomplete="off" />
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
    <input id="poll-days" name="poll_days" type="number" inputmode="numeric" min="0" max="3650" step="1" defaultValue={poll.days} aria-describedby="poll-days-hint" />
    {#if poll.daysWas !== null}<input type="hidden" name="poll_days_was" value={poll.daysWas} />{/if}
    <p class="muted" id="poll-days-hint">{t("posting-poll-days-hint")}</p>
    {#if data.poll.exists}
      <button type="submit" name="intent" value="poll-delete" class="danger">{t("posting-poll-delete")}</button>
    {/if}
  </fieldset>
{/snippet}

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
      {#if form.previewSignature}<div class="post-signature">{@html form.previewSignature}</div>{/if}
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

    <Editor
      label={t("posting-body")}
      value={values.source}
      rows={14}
      maxlength={data.maxLength}
      required
      mentions
      smilies={data.smilies}
      errorId={form?.problem ? "posting-error" : undefined}
      {t}
    />
    <fieldset class="post-options">
      <legend>{t("posting-options")}</legend>
      <input type="hidden" name="post_options" value="1" />
      <label class="check"><input type="checkbox" name="disable_bbcode" defaultChecked={!values.options.bbcode} /> {t("posting-disable-bbcode")}</label>
      <label class="check"><input type="checkbox" name="disable_smilies" defaultChecked={!values.options.smilies} /> {t("posting-disable-smilies")}</label>
      {#if data.signatures}
        <label class="check"><input type="checkbox" name="attach_sig" defaultChecked={values.options.signature} /> {t("posting-attach-signature")}</label>
      {/if}
    </fieldset>

    <div class="actions">
      <button type="submit" name="intent" value="submit">{data.mode === "editpost" ? t("posting-save") : t("posting-submit")}</button>
      <button type="submit" name="intent" value="preview" class="secondary">{t("posting-preview")}</button>
    </div>
    <!-- Below the buttons, as in phpBB2: Enter in any field submits with the first submit button,
         which must be "Post", never "Add option" or "Delete poll". -->
    {#if data.poll.editable && values.poll}
      {#if data.poll.exists}
        {@render pollFields(values.poll)}
      {:else}
        <details class="poll-fold" open={pollStarted || unfolded}>
          <summary>{t("posting-poll-start")}</summary>
          {@render pollFields(values.poll)}
        </details>
      {/if}
    {:else if data.poll.exists && data.poll.hasVotes}
      <p class="muted">{t("posting-poll-locked-note")}</p>
    {/if}
  </form>
  {#if data.review.length}
    <div class="topic-review">
      <h2 id="topic-review">{t("posting-review")}</h2>
      <!-- A box that scrolls, as phpBB2's was; the keyboard reaches it (WCAG 2.1.1). -->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div class="panel review-posts" role="region" aria-labelledby="topic-review" tabindex="0">
        {#each data.review as post (post.id)}
          <article aria-labelledby={`review-${post.id}`}>
            <p class="post-meta" id={`review-${post.id}`}>
              <strong>{post.author || t("guest")}</strong>
              <time datetime={isoDate(post.at)}>{formatDateTime(post.at, data.dates)}</time>
              {#if post.subject}<span class="post-subject">{post.subject}</span>{/if}
            </p>
            <!-- Rendered by @postmodem/markup: allow-listed, sanitised HTML (ADR 0014). -->
            <div class="post-body">{@html post.html}</div>
          </article>
        {/each}
      </div>
    </div>
  {/if}
{/if}
