<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- A member's profile fields (#150) inside a <dl>: the profile's facts or a post's author card. -->
<script lang="ts">
  import type { ShownField } from "#lib/server/profile-fields.ts";

  let { fields }: { fields: ShownField[] } = $props();
</script>

{#each fields as f (f.key)}
  <div>
    <dt>{f.title}</dt>
    <dd class={f.multiline ? "multiline" : undefined}>
      {#if f.href}<a href={f.href} rel="nofollow ugc noopener">{f.text}</a>{:else}{f.text}{/if}
    </dd>
  </div>
{/each}
