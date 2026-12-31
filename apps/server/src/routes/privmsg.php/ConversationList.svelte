<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- The inbox or the archive (ADR 0035): conversations by their latest message, with boxes to
     tick for archiving or deleting several at once. -->
<script lang="ts">
  import type { Translate } from "@postmodem/i18n";
  import { onMount } from "svelte";
  import Pagination from "#lib/components/Pagination.svelte";
  import { formatDateTime, isoDate } from "#lib/format.ts";
  import type { PageData } from "./$types";

  let {
    data,
    t,
    action,
  }: { data: Extract<PageData, { mode: "list" }>; t: Translate; action: (name: string) => string } = $props();

  let form: HTMLFormElement | undefined = $state();
  // Ticking them all takes JavaScript, so its box is there only with it.
  let enhanced = $state(false);
  onMount(() => (enhanced = true));
  function tickAll(e: Event & { currentTarget: HTMLInputElement }) {
    for (const box of form?.querySelectorAll<HTMLInputElement>("input[name=c]") ?? [])
      box.checked = e.currentTarget.checked;
  }
  const folder = $derived(data.folder === "archive" ? "savebox" : "inbox");
</script>

{#if !data.conversations.length}
  <p class="panel">{data.folder === "archive" ? t("pm-empty-archive") : t("pm-empty")}</p>
{:else}
  <form method="POST" bind:this={form} action={action(data.folder === "archive" ? "unarchive" : "archive")}>
    <input type="hidden" name="folder" value={data.folder} />
    <input type="hidden" name="start" value={data.start} />
    <div class="pm-bar">
      {#if enhanced}<label><input type="checkbox" onchange={tickAll} /> {t("pm-tick-all")}</label>{/if}
      <button type="submit" class="secondary">{data.folder === "archive" ? t("pm-unarchive") : t("pm-archive-do")}</button>
      <button type="submit" class="secondary" formaction={action("delete")}>{t("pm-delete")}</button>
    </div>
    <table class="board-table pm-list">
      <caption class="visually-hidden">{data.folder === "archive" ? t("pm-archive") : t("pm-inbox")}</caption>
      <thead>
        <tr>
          <th scope="col"><span class="visually-hidden">{t("pm-tick")}</span></th>
          <th scope="col">{t("pm-with")}</th>
          <th scope="col">{t("pm-conversation")}</th>
          <th scope="col">{t("pm-latest")}</th>
        </tr>
      </thead>
      <tbody>
        {#each data.conversations as c (c.id)}
          <tr class={c.unread ? "pm-unread" : ""}>
            <td class="pm-tick">
              <label><input type="checkbox" name="c" value={c.shown} /><span class="visually-hidden">{t("pm-tick-one", { subject: c.subject, name: c.other })}</span></label>
            </td>
            <td class="pm-with">{c.other}</td>
            <th scope="row">
              <a href={c.href}>{c.subject}</a>
              {#if c.unread}<span class="badge pkg-badge pkg-unread">{t("unread-new")}</span>{/if}
              {#if c.waiting}<span class="badge muted-badge">{t("pm-not-read")}</span>{/if}
              {#if c.snippet}<p class="pm-snippet">{c.mine ? t("pm-you-wrote", { text: c.snippet }) : c.snippet}</p>{/if}
            </th>
            <td class="pm-latest"><time datetime={isoDate(c.at)}>{formatDateTime(c.at, data.dates)}</time></td>
          </tr>
        {/each}
      </tbody>
    </table>
  </form>
  <Pagination total={data.total} perPage={data.perPage} start={data.start} href={(s) => `/privmsg.php?folder=${folder}${s ? `&start=${s}` : ""}`} {t} />
{/if}
