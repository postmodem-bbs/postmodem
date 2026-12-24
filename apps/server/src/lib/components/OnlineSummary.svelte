<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- Who's online in numbers, and the record (#142): on the index and on /viewonline.php. The index
     puts the names between the two: after the record they would read as those who set it. -->
<script lang="ts">
  import type { Translate } from "@postmodem/i18n";
  import type { Snippet } from "svelte";
  import { type DateFormat, formatDateTime, isoDate } from "#lib/format.ts";
  import type { OnlineCounts } from "#lib/server/board.ts";

  let {
    counts,
    t,
    dates,
    children,
  }: { counts: OnlineCounts; t: Translate; dates: DateFormat; children?: Snippet } = $props();
</script>

<p class="online-counts">
  {t("online-summary", {
    minutes: counts.minutes,
    total: t("online-total", { count: counts.total }),
    members: t("online-members", { count: counts.members }),
    hidden: t("online-hidden-count", { count: counts.hidden }),
    guests: t("online-guests", { count: counts.guests }),
  })}
</p>
{@render children?.()}
{#if counts.record}
  <p class="online-record">
    {t("online-record", { count: counts.record.total })}
    (<time datetime={isoDate(counts.record.at)}>{formatDateTime(counts.record.at, dates)}</time>)
  </p>
{/if}
