<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!--
  The jump-to-forum box (#147): a labelled select with categories as option groups and a Go
  button. Choosing a forum doesn't navigate by itself (WCAG 3.2.2, on input): the button does,
  as a plain GET form, so it works without JavaScript.
-->
<script lang="ts">
  import type { Translate } from "@postmodem/i18n";
  import type { JumpGroup, JumpOption } from "#lib/jumpbox.ts";
  import type { Urls } from "#lib/urls.ts";

  let { groups, current, jump, t }: { groups: JumpGroup[]; current: number; jump: Urls["jump"]; t: Translate } =
    $props();
  // Sub-forums are indented with dashes: option text can't be styled, and spaces are collapsed.
  const label = (o: JumpOption) => `${"– ".repeat(o.depth)}${o.title}`;
</script>

{#snippet options(list: JumpOption[])}
  {#each list as o (o.id)}<option value={o.id} selected={o.id === current}>{label(o)}</option>{/each}
{/snippet}

{#if groups.length}
  <form class="jumpbox" method="get" action={jump.action}>
    <label for="jumpbox">{t("jumpbox-label")}</label>
    <select id="jumpbox" name={jump.param}>
      {#each groups as g (g.label)}
        {#if g.label === null}{@render options(g.options)}{:else}<optgroup label={g.label}>{@render options(g.options)}</optgroup>{/if}
      {/each}
    </select>
    <button type="submit" class="secondary">{t("jumpbox-go")}</button>
  </form>
{/if}
