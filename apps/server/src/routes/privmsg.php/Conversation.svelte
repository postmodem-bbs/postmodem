<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- One conversation (ADR 0035): its messages, oldest first, and the reply form. A message the
     other member hasn't read yet can still be edited or withdrawn by its author. -->
<script lang="ts">
  import type { Translate } from "@postmodem/i18n";
  import Editor from "#lib/components/Editor.svelte";
  import Pagination from "#lib/components/Pagination.svelte";
  import Slot from "#lib/components/Slot.svelte";
  import { formatDateTime, isoDate } from "#lib/format.ts";
  import { links } from "#lib/links.ts";
  import type { PageData } from "./$types";

  let {
    data,
    t,
    action,
    answer,
  }: {
    data: Extract<PageData, { mode: "read" }>;
    t: Translate;
    action: (name: string) => string;
    answer: {
      form?: string;
      values?: { subject?: string; source?: string };
      preview?: string;
      problem?: string;
      withdraw?: number;
    };
  } = $props();

  const urls = $derived(links());
  const c = $derived(data.conversation);
  const replying = $derived(answer.form === "reply" ? answer : null);
  const editing = $derived(answer.form === "edit" ? answer : null);
  const errorId = $derived(answer.problem ? "pm-error" : undefined);
</script>

{#snippet preview(html: string)}
  <div class="panel preview">
    <h2>{t("posting-preview")}</h2>
    <!-- Rendered by @postmodem/markup: allow-listed, sanitised HTML (ADR 0014). -->
    <div class="post-body">{@html html}</div>
  </div>
{/snippet}

<div class="pm-head">
  <p>
    {#if c.board}{t("pm-from-board", { board: c.other })}{:else}{t("pm-with")}: {#if c.otherRef}<a href={urls.user(c.otherRef)}>{c.other}</a>{:else}{c.other}{/if}{/if}
    {#if c.archived}<span class="badge muted-badge">{t("pm-archived")}</span>{/if}
  </p>
  <form method="POST" action={action(c.archived ? "unarchive" : "archive")} class="pm-bar">
    <input type="hidden" name="c" value={c.shown} />
    <input type="hidden" name="folder" value={c.archived ? "savebox" : "inbox"} />
    <button type="submit" class="secondary">{c.archived ? t("pm-unarchive") : t("pm-archive-do")}</button>
    <button type="submit" class="secondary" formaction={action("delete")}>{t("pm-delete")}</button>
  </form>
</div>

{#if data.late && !answer.problem}<p class="panel notice" role="status">{t("pm-late", { name: c.other })}</p>{/if}

<div class="pm-thread">
  {#each data.messages as m (m.id)}
    <article class="panel pm-message" id={`m${m.id}`} aria-label={t("pm-message-by", { name: m.author })}>
      <p class="pm-message-head">
        <strong>{m.author}</strong>{#if m.mine}{" "}<span class="muted">{t("pm-you")}</span>{/if}
        <span class="muted">
          · <time datetime={isoDate(m.at)}>{formatDateTime(m.at, data.dates)}</time>
          {#if m.editedAt}· {t("pm-edited", { date: formatDateTime(m.editedAt, data.dates) })}{/if}
        </span>
        {#if m.fresh}<span class="badge pkg-badge pkg-unread">{t("unread-new")}</span>{/if}
        {#if m.mine && !c.board}<span class="badge muted-badge">{m.read ? t("pm-read") : t("pm-not-read")}</span>{/if}
      </p>
      {#if data.editing?.id === m.id}
        {#if editing?.preview}{@render preview(editing.preview)}{/if}
        <form method="POST" action={action("edit")} class="form posting" novalidate>
          <input type="hidden" name="p" value={m.id} />
          {#if data.editing.subject !== null}
            <label for="edit-subject">{t("pm-subject")}</label>
            <input id="edit-subject" name="subject" maxlength="100" required autocomplete="off" defaultValue={editing?.values?.subject ?? data.editing.subject} />
          {/if}
          <Editor
            id="edit-source"
            label={t("pm-edit-body")}
            value={editing?.values?.source ?? data.editing.source}
            rows={8}
            maxlength={data.maxLength}
            required
            smilies={data.smilies}
            errorId={editing ? errorId : undefined}
            {t}
          />
          <div class="actions">
            <button type="submit" name="intent" value="submit">{t("pm-save")}</button>
            <button type="submit" name="intent" value="preview" class="secondary">{t("posting-preview")}</button>
            <a href={`/privmsg.php?mode=read&p=${m.id}#m${m.id}`}>{t("pm-cancel")}</a>
          </div>
        </form>
      {:else}
        <!-- Rendered by @postmodem/markup: allow-listed, sanitised HTML (ADR 0014). -->
        <div class="post-body">{@html m.html}</div>
        {#if answer.withdraw === m.id && m.canWithdraw}
          <form method="POST" action={action("withdraw")} class="form pm-confirm">
            <p>{t("pm-withdraw-ask", { name: c.other })}</p>
            <input type="hidden" name="p" value={m.id} />
            <input type="hidden" name="start" value={data.start} />
            <div class="actions">
              <button type="submit" name="confirm" value="yes" class="danger">{t("pm-withdraw")}</button>
              <a href={`/privmsg.php?mode=read&p=${m.id}#m${m.id}`}>{t("pm-cancel")}</a>
            </div>
          </form>
        {:else}
          <div class="pm-actions">
            {#if m.canEdit}<a href={`/privmsg.php?mode=edit&p=${m.id}#m${m.id}`}>{t("pm-edit")}</a>{/if}
            {#if m.canWithdraw}
              <form method="POST" action={action("withdraw")} class="slot-form inline">
                <input type="hidden" name="p" value={m.id} />
                <button type="submit" class="link-button">{t("pm-withdraw")}</button>
              </form>
            {/if}
            {#if !data.noReply}<a href={`/privmsg.php?mode=quote&p=${m.id}#reply`}>{t("pm-quote")}</a>{/if}
            <Slot items={m.slot} {t} inline />
          </div>
        {/if}
      {/if}
    </article>
  {/each}
</div>
<Pagination total={data.total} perPage={data.perPage} start={data.start} href={(s) => `/privmsg.php?mode=read&c=${c.id}${s ? `&start=${s}` : ""}`} {t} />

{#if data.noReply}
  <p class="panel" id="reply">{t(`pm-no-reply-${data.noReply}`)}</p>
  {#if replying?.values?.source}
    <!-- They typed something that can't go anywhere: at least they can copy it. -->
    <p class="panel pm-kept">{replying.values.source}</p>
  {/if}
{:else}
  {#if replying?.preview}{@render preview(replying.preview)}{/if}
  <form method="POST" action={action("reply")} class="panel form posting" id="reply" novalidate>
    <h2>{t("pm-reply-to", { name: c.other })}</h2>
    <input type="hidden" name="c" value={c.id} />
    <Editor
      label={t("posting-body")}
      value={replying?.values?.source ?? data.quote}
      rows={8}
      maxlength={data.maxLength}
      required
      smilies={data.smilies}
      errorId={replying ? errorId : undefined}
      {t}
    />
    <div class="actions">
      <button type="submit" name="intent" value="submit">{t("pm-send")}</button>
      <button type="submit" name="intent" value="preview" class="secondary">{t("posting-preview")}</button>
    </div>
  </form>
{/if}
