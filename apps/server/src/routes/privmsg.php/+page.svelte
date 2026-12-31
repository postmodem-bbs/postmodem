<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- Private messages as conversations (ADR 0035): the list and the archive, one conversation, and
     the form that starts one. -->
<script lang="ts">
  import type { Refusal } from "@postmodem/core";
  import { translator } from "@postmodem/i18n";
  import { page } from "$app/state";
  import Editor from "#lib/components/Editor.svelte";
  import Conversation from "./Conversation.svelte";
  import ConversationList from "./ConversationList.svelte";

  /** What an action sent back; which parts depends on the form. */
  interface Answer {
    form?: "new" | "reply" | "edit" | "withdraw";
    values?: { to?: string; subject?: string; source?: string };
    preview?: string;
    problem?: string;
    seconds?: number;
    refusal?: Refusal | null;
    withdraw?: number;
    remove?: string[];
    other?: string;
    board?: boolean;
  }

  let { data, form } = $props();
  const t = $derived(translator(data.locale));
  const answer = $derived((form ?? {}) as Answer);
  // Named actions keep the query, so a refused form comes back on the page it was sent from. Only
  // the first one in an address counts, so the previous action goes, and so does its notice.
  const action = $derived((name: string) => {
    const query = [...page.url.searchParams]
      .filter(([key]) => !key.startsWith("/") && !["done", "undo", "newer"].includes(key))
      .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}&`)
      .join("");
    return `?${query}/${name}`;
  });
  const problem = $derived.by(() => {
    const { problem: code, refusal } = answer;
    if (!code) return null;
    if (code === "refused" && refusal) return t(`${refusal.package}-${refusal.code}`, refusal.params ?? {});
    const name = data.mode === "read" ? data.conversation.other : "";
    if (code === "read") return t(answer.form === "withdraw" ? "pm-error-read-withdraw" : "pm-error-read", { name });
    return t(`pm-error-${code}`, { seconds: answer.seconds ?? 0 });
  });
  const title = $derived(data.mode === "read" ? data.conversation.subject : t("pm-title"));
</script>

<svelte:head>
  <title>{title} · {data.boardName}</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<h1 class="page-title">{title}</h1>
<nav class="pm-folders" aria-label={t("pm-title")}>
  <a href="/privmsg.php?folder=inbox" aria-current={data.mode === "list" && data.folder === "inbox" ? "page" : undefined}>{t("pm-inbox")}</a>
  <a href="/privmsg.php?folder=savebox" aria-current={data.mode === "list" && data.folder === "archive" ? "page" : undefined}>{t("pm-archive")}</a>
  <a class="button-link" href="/privmsg.php?mode=post" aria-current={data.mode === "post" ? "page" : undefined}>{t("pm-new")}</a>
</nav>

{#if data.notice}
  <div class="panel notice pm-notice" role="status">
    {#if data.notice.done}<span>{t(`pm-done-${data.notice.done}`)}</span>{/if}
    {#if data.notice.newer}<span>{t("pm-done-newer")}</span>{/if}
    {#if data.notice.undo.length}
      <form method="POST" action={action("unarchive")} class="slot-form inline">
        {#each data.notice.undo as shown (shown)}<input type="hidden" name="c" value={shown} />{/each}
        {#if data.mode === "list"}
          <input type="hidden" name="folder" value={data.folder} />
          <input type="hidden" name="start" value={data.start} />
        {/if}
        <button type="submit" class="link-button">{t("pm-undo")}</button>
      </form>
    {/if}
  </div>
{/if}
{#if problem}<p class="form-error" role="alert" id="pm-error">{problem}</p>{/if}

{#if answer.remove}
  <!-- Asked on a page of its own making: it works without JavaScript. -->
  <form method="POST" action={action("delete")} class="panel form pm-confirm">
    <p>
      {answer.remove.length > 1
        ? t("pm-delete-ask-many", { count: answer.remove.length })
        : answer.board || !answer.other
          ? t("pm-delete-ask-board")
          : t("pm-delete-ask", { name: answer.other })}
    </p>
    {#each answer.remove as shown (shown)}<input type="hidden" name="c" value={shown} />{/each}
    {#if data.mode === "list"}
      <input type="hidden" name="folder" value={data.folder} />
      <input type="hidden" name="start" value={data.start} />
    {:else if data.mode === "read" && data.conversation.archived}
      <input type="hidden" name="folder" value="savebox" />
    {/if}
    <div class="actions">
      <button type="submit" name="confirm" value="yes" class="danger">{t("pm-delete")}</button>
      <a href={`/privmsg.php${action("").slice(0, -1)}`}>{t("pm-cancel")}</a>
    </div>
  </form>
{/if}

{#if data.mode === "list"}
  <ConversationList {data} {t} {action} />
{:else if data.mode === "read"}
  <Conversation {data} {t} {action} {answer} />
{:else}
  {#if answer.preview}
    <div class="panel preview">
      <h2>{t("posting-preview")}</h2>
      <!-- Rendered by @postmodem/markup: allow-listed, sanitised HTML (ADR 0014). -->
      <div class="post-body">{@html answer.preview}</div>
    </div>
  {/if}
  <form method="POST" action={action("send")} class="panel form posting" novalidate>
    <label for="to">{t("pm-to")}</label>
    <input id="to" name="to" required autocomplete="off" defaultValue={answer.values?.to ?? data.to} />
    <label for="subject">{t("pm-subject")}</label>
    <input id="subject" name="subject" maxlength="100" required autocomplete="off" defaultValue={answer.values?.subject ?? ""} />
    <Editor
      label={t("posting-body")}
      value={answer.values?.source ?? ""}
      rows={12}
      maxlength={data.maxLength}
      required
      smilies={data.smilies}
      errorId={problem ? "pm-error" : undefined}
      {t}
    />
    <div class="actions">
      <button type="submit" name="intent" value="submit">{t("pm-send")}</button>
      <button type="submit" name="intent" value="preview" class="secondary">{t("posting-preview")}</button>
    </div>
  </form>
{/if}
