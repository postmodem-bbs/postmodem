<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- phpBB2's ready-made searches (#143): members get all three, guests the one that needs no name. -->
<script lang="ts">
  import type { Translate } from "@postmodem/i18n";
  import { SHORTCUTS, type Shortcut, shortcutHref } from "#lib/search.ts";

  let { member, current = null, t }: { member: boolean; current?: Shortcut | null; t: Translate } = $props();
  const shown = $derived(SHORTCUTS.filter((s) => member || s === "unanswered"));
</script>

<nav class="search-shortcuts" aria-label={t("search-shortcuts")}>
  <ul>
    {#each shown as s (s)}
      <li><a href={shortcutHref(s)} aria-current={s === current ? "page" : undefined}>{t(`search-${s}`)}</a></li>
    {/each}
  </ul>
</nav>
