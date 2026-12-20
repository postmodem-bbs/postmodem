<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- Members' names for the @mention being typed (ADR 0032), in a strip over the toolbar: like a
     phone keyboard's own suggestions, it never covers or moves the text. Focus stays in the
     text box. Nothing is selected until an arrow key asks for it, so Enter still starts a line. -->
<script lang="ts">
  import type { Translate } from "@postmodem/i18n";
  import { mentionOf, type Typing, typingAt } from "#lib/mentions.ts";

  let { textarea, t }: { textarea: HTMLTextAreaElement | undefined; t: Translate } = $props();

  let names = $state<string[]>([]);
  let active = $state(-1);
  let list: HTMLElement | undefined = $state();
  let typing: Typing | null = null;
  let asked = "";
  /** The "@" whose suggestions the reader closed with Escape. */
  let dismissed = -1;
  /** The board doesn't show this reader the members. */
  let refused = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let request: AbortController | undefined;

  function close() {
    clearTimeout(timer);
    request?.abort();
    names = [];
    active = -1;
    asked = "";
    typing = null;
  }

  async function ask(query: string) {
    request?.abort();
    const mine = new AbortController();
    request = mine;
    try {
      const res = await fetch(`/mentions?q=${encodeURIComponent(query)}`, { signal: mine.signal });
      if (!res.ok) {
        refused = res.status === 403;
        return close();
      }
      const found = ((await res.json()) as { names: string[] }).names;
      if (mine.signal.aborted) return;
      names = found.filter((name) => mentionOf(name));
      active = -1;
    } catch {
      // Offline, or a newer question took over: typing goes on without suggestions.
      if (!mine.signal.aborted) close();
    }
  }

  function look(el: HTMLTextAreaElement) {
    const now = el.selectionStart === el.selectionEnd ? typingAt(el.value, el.selectionStart) : null;
    if (now?.start !== dismissed) dismissed = -1;
    if (!now || refused || dismissed !== -1) return close();
    typing = now;
    if (now.query === asked) return;
    asked = now.query;
    clearTimeout(timer);
    timer = setTimeout(() => ask(now.query), 150);
  }

  function choose(name: string) {
    const mention = mentionOf(name);
    if (!textarea || !typing || !mention) return;
    const { value, selectionEnd } = textarea;
    // The closing quote, if the author has typed both already.
    const end = value[typing.start + 1] === '"' && value[selectionEnd] === '"' ? selectionEnd + 1 : selectionEnd;
    textarea.setRangeText(/^\s/.test(value.slice(end)) ? mention : `${mention} `, typing.start, end, "end");
    close();
    textarea.focus();
  }

  function onkeydown(e: KeyboardEvent) {
    if (!names.length || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const from = active === -1 && e.key === "ArrowUp" ? 0 : active;
      active = (from + (e.key === "ArrowDown" ? 1 : -1) + names.length) % names.length;
    } else if ((e.key === "Enter" || e.key === "Tab") && active !== -1) choose(names[active]!);
    else if (e.key === "Escape") {
      dismissed = typing?.start ?? -1;
      close();
    } else return;
    e.preventDefault();
  }

  $effect(() => {
    const el = textarea;
    if (!el) return;
    const listening = new AbortController();
    const { signal } = listening;
    el.addEventListener("input", () => look(el), { signal });
    // The cursor moved without typing.
    el.addEventListener("click", () => look(el), { signal });
    el.addEventListener("keyup", (e) => /^(Arrow(Left|Right)|Home|End)$/.test(e.key) && look(el), { signal });
    el.addEventListener("keydown", onkeydown, { signal });
    el.addEventListener("blur", close, { signal });
    el.setAttribute("aria-autocomplete", "list");
    return () => {
      listening.abort();
      close();
    };
  });

  $effect(() => {
    if (names.length) textarea?.setAttribute("aria-controls", "mention-list");
    else textarea?.removeAttribute("aria-controls");
    if (active === -1) textarea?.removeAttribute("aria-activedescendant");
    else {
      textarea?.setAttribute("aria-activedescendant", `mention-${active}`);
      list?.children[active]?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  });
</script>

{#if names.length}
  <!-- The keyboard works from the text box (aria-activedescendant), as a combobox's does. -->
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus -->
  <div
    class="mention-list"
    id="mention-list"
    role="listbox"
    tabindex="-1"
    aria-label={t("posting-mention-list")}
    bind:this={list}
    onmousedown={(e) => e.preventDefault()}
  >
    {#each names as name, i (name)}
      <div role="option" tabindex="-1" id={`mention-${i}`} aria-selected={i === active} onclick={() => choose(name)}>{name}</div>
    {/each}
  </div>
{/if}
<p class="visually-hidden" aria-live="polite">{names.length ? t("posting-mention-count", { count: names.length }) : ""}</p>
