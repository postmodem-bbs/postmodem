<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- The smilies under a message box (#139), as phpBB2 had them beside it. With JavaScript they
     are buttons that write the code at the cursor; without it, a list of the codes. One Tab stop,
     arrow keys inside (a toolbar), so the way from the text to "Post" stays short. -->
<script lang="ts">
  import type { Translate } from "@postmodem/i18n";
  import { tick } from "svelte";
  import { preloadData } from "$app/navigation";
  import { roving } from "#lib/roving.ts";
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
        await tick();
        bar?.querySelectorAll("button")[smilies.first.length]?.focus();
        return;
      }
    } catch {
      // Offline or refused: the page itself says why.
    }
    window.open("/smilies", "_blank", "noopener");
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
      aria-controls={textarea?.id}
      bind:this={bar}
      onmousedown={(e) => e.preventDefault()}
      {@attach roving}
    >
      {#each shown as s (s.url)}
        <button type="button" class="secondary" title={s.codes[0]} onclick={() => insert(s.codes[0]!)}><img src={s.url} alt={s.description} loading="lazy" /></button>
      {/each}
      {#if smilies.more && !all}
        <button type="button" class="secondary" onclick={showAll}>{t("smilies-more")}</button>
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
