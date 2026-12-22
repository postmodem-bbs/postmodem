<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- The smilies under a message box (#139), as phpBB2 had them beside it. With JavaScript they
     are buttons that write the code at the cursor; without it, a list of the codes. One Tab stop,
     arrow keys inside (a toolbar), so the way from the text to "Post" stays short. -->
<script lang="ts">
  import type { Translate } from "@postmodem/i18n";
  import { preloadData } from "$app/navigation";
  import { type EditorSmilies, type ShownSmiley, spacedSmiley } from "#lib/smilies.ts";

  let {
    smilies,
    textarea,
    enhanced,
    t,
  }: { smilies: EditorSmilies; textarea: HTMLTextAreaElement | undefined; enhanced: boolean; t: Translate } = $props();

  /** Every smiley, once "More smilies" has fetched them. */
  let all = $state<ShownSmiley[] | null>(null);
  let bar: HTMLElement | undefined = $state();
  /** The button that Tab reaches. */
  let current = $state(0);
  const shown = $derived(all ?? smilies.first);

  function insert(code: string) {
    if (!textarea) return;
    // After a selection, never over it.
    const { value, selectionEnd: at } = textarea;
    textarea.setRangeText(spacedSmiley(value.slice(0, at), code, value.slice(at)), at, at, "end");
    textarea.focus();
  }

  async function showAll() {
    try {
      const page = await preloadData("/smilies");
      if (page.type === "loaded" && page.status === 200) {
        all = (page.data as { smilies: ShownSmiley[] }).smilies;
        // "More" is gone: the first of what it brought takes its place.
        focus(smilies.first.length);
        return;
      }
    } catch {
      // Offline or refused: the page itself says why.
    }
    window.open("/smilies", "_blank", "noopener");
  }

  function focus(index: number) {
    current = index;
    // After the new buttons are there.
    requestAnimationFrame(() => bar?.querySelectorAll("button")[index]?.focus());
  }

  function onkeydown(e: KeyboardEvent) {
    const last = shown.length - 1 + (smilies.more && !all ? 1 : 0);
    const next = { ArrowRight: current + 1, ArrowLeft: current - 1, Home: 0, End: last }[e.key];
    if (next === undefined || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    focus(next > last ? 0 : next < 0 ? last : next);
  }
</script>

{#if smilies.first.length}
  {#if enhanced}
    <!-- Pressing a button leaves the cursor in the text, as in the toolbar above it. -->
    <div
      class="smilies"
      class:all={all !== null}
      role="toolbar"
      tabindex="-1"
      aria-label={t("smilies-title")}
      aria-controls="source"
      bind:this={bar}
      {onkeydown}
      onmousedown={(e) => e.preventDefault()}
    >
      {#each shown as s, i (s.url)}
        <button type="button" class="secondary" tabindex={i === current ? 0 : -1} title={s.codes[0]} onfocus={() => (current = i)} onclick={() => insert(s.codes[0]!)}><img src={s.url} alt={s.description} loading="lazy" /></button>
      {/each}
      {#if smilies.more && !all}
        <button type="button" class="secondary" tabindex={current === shown.length ? 0 : -1} onfocus={() => (current = shown.length)} onclick={showAll}>{t("smilies-more")}</button>
      {/if}
    </div>
  {:else}
    <ul class="smilies" aria-label={t("smilies-title")}>
      {#each smilies.first as s (s.url)}
        <li><img src={s.url} alt={s.description} /> <code>{s.codes[0]}</code></li>
      {/each}
      {#if smilies.more}<li><a href="/smilies" target="_blank">{t("smilies-more")}</a></li>{/if}
    </ul>
  {/if}
{/if}
