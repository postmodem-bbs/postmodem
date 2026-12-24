<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- A member who is online; the hidden ones (#134) are marked in text, not only in italics. -->
<script lang="ts">
  import type { Translate } from "@postmodem/i18n";
  import { links } from "#lib/links.ts";
  import type { UserRef } from "#lib/urls.ts";

  let { user, t }: { user: { ref: UserRef; name: string; hidden: boolean }; t: Translate } = $props();
  const urls = $derived(links());
</script>

<a href={urls.user(user.ref)}>{#if user.hidden}<em>{user.name}</em><span class="visually-hidden">{` (${t("online-hidden")})`}</span>{:else}{user.name}{/if}</a>