<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- Language, time zone and date format (#129). A member's own on /account, anyone's on
     /admin/users/[id] (#136); both pages have a "regional" action. -->
<script lang="ts">
  import { LANGUAGE_NAMES, type Translate } from "@postmodem/i18n";
  import type { RegionalSection } from "#lib/server/members.ts";

  let {
    regional: r,
    form,
    t,
  }: { regional: RegionalSection; form: { section?: string; saved?: boolean; errors?: Record<string, string> } | null | undefined; t: Translate } = $props();
  const rErrors = $derived(form?.section === "regional" ? (form.errors ?? {}) : {});
</script>

<form method="POST" action="?/regional" class="panel form" novalidate>
  <h2 id="regional">{t("account-regional")}</h2>
  {#if form?.section === "regional" && form.saved}<p class="notice" role="status">{t("account-saved")}</p>{/if}
  {#if Object.keys(rErrors).length}<p class="form-error" role="alert">{t("form-has-errors")}</p>{/if}
  <label for="language">{t("language-label")}</label>
  <select id="language" name="language" aria-invalid={rErrors.language ? "true" : undefined}>
    <option value="auto" selected={r.language === "auto"}>{t("account-language-auto")}</option>
    {#each r.languages as code (code)}
      <option value={code} selected={r.language === code} lang={code}>{LANGUAGE_NAMES[code]}</option>
    {/each}
  </select>
  <p class="muted" id="language-hint">{t("account-language-hint")}</p>
  <label for="timezone">{t("account-timezone")}</label>
  <select id="timezone" name="timezone" aria-describedby="timezone-hint" aria-invalid={rErrors.timezone ? "true" : undefined}>
    <option value="" selected={r.timezone === ""}>{t("account-timezone-board", { zone: r.boardTimeZone })}</option>
    {#each r.zoneGroups as g (g.region)}
      {#if g.region}
        <optgroup label={g.region}>
          {#each g.zones as zone (zone)}<option value={zone} selected={r.timezone === zone}>{zone.slice(g.region.length + 1).replaceAll("_", " ")}</option>{/each}
        </optgroup>
      {:else}
        {#each g.zones as zone (zone)}<option value={zone} selected={r.timezone === zone}>{zone}</option>{/each}
      {/if}
    {/each}
  </select>
  <p class="muted" id="timezone-hint">{t("account-timezone-hint")}</p>
  <fieldset class="choices">
    <legend>{t("account-date-format")}</legend>
    <label class="check"><input type="radio" name="dateFormat" value="board" checked={r.dateFormat === "board"} /> {t("account-date-format-board")} ({r.boardDateExample})</label>
    {#each r.dateExamples as d (d.style)}
      <label class="check"><input type="radio" name="dateFormat" value={d.style} checked={r.dateFormat === d.style} /> {d.example}</label>
    {/each}
  </fieldset>
  <div class="actions"><button type="submit">{t("posting-save")}</button></div>
</form>
