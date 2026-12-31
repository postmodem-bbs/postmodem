<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import Slot from "#lib/components/Slot.svelte";
  import "../layers.css";
  import { LANGUAGE_NAMES, SUPPORTED, translator } from "@postmodem/i18n";
  import { onMount } from "svelte";
  import { browser } from "$app/env";
  import { page } from "$app/state";
  import { follow } from "#lib/live.ts";
  import { keepTyped } from "#lib/typed.ts";

  let { data, children } = $props();
  const t = $derived(translator(data.locale));

  // This runs just before the page the server sent is hydrated, and onMount just after.
  if (browser) onMount(keepTyped());

  // Live header counts: a new private message, or a change in the reports queue (the server
  // drops subscriptions this reader may not have, so asking for the queue is harmless). They
  // aren't fetched with invalidate(): if that fails, SvelteKit loads the whole page again, and
  // in Safari leaving the page makes it fail, so the reload took the place of the post being sent.
  // A page that marks messages read sends its own count: the layout's was made at the same time.
  let counts = $derived({
    unreadMessages: page.data.unreadMessages ?? data.unreadMessages,
    headerBadges: data.headerBadges,
  });
  let request: AbortController | undefined;
  async function refresh() {
    request?.abort();
    request = new AbortController();
    try {
      const res = await fetch("/x/header", { signal: request.signal });
      if (res.ok) counts = await res.json();
    } catch {
      // The counts stay as they were until the next change or page.
    }
  }
  $effect(() => {
    const id = data.user?.id;
    if (!id) return;
    const stops = [follow("core.user", id, refresh), follow("reports.queue", null, refresh)];
    return () => {
      for (const stop of stops) stop();
      request?.abort();
    };
  });
</script>

<a class="skip-link" href="#main">{t("skip-to-content")}</a>

<header class="site-header">
  <div class="wrap">
    <a class="board-name" href="/">{data.boardName}</a>
    <nav aria-label={t("nav-label")}>
      <ul>
        <li><a href="/" aria-current={page.url.pathname === "/" ? "page" : undefined}>{t("nav-index")}</a></li>
        <li><a href="/search.php" aria-current={page.url.pathname === "/search.php" ? "page" : undefined}>{t("nav-search")}</a></li>
        <li><a href="/memberlist.php" aria-current={page.url.pathname === "/memberlist.php" ? "page" : undefined}>{t("nav-members")}</a></li>
        <li><a href="/groupcp.php" aria-current={page.url.pathname === "/groupcp.php" ? "page" : undefined}>{t("nav-groups")}</a></li>
        <li><a href="/faq" aria-current={page.url.pathname === "/faq" ? "page" : undefined}>{t("nav-faq")}</a></li>
      </ul>
    </nav>
    <div class="account">
      {#if data.user}
        <a href="/account" aria-current={page.url.pathname === "/account" ? "page" : undefined}>{t("signed-in-as", { name: data.user.username })}</a>
        <a href="/privmsg.php" class="slot-link" aria-current={page.url.pathname === "/privmsg.php" ? "page" : undefined}
          >{t("pm-header")}{#if counts.unreadMessages}{" "}<span class="count">{counts.unreadMessages}</span>{/if}</a
        >
        <Slot items={counts.headerBadges} {t} />
        {#if data.isAdmin}<a href="/admin">{t("admin-link")}</a>{/if}
        <form method="POST" action="/login.php?/logout">
          <button type="submit" class="link-button">{t("logout")}</button>
        </form>
      {:else}
        <a
          href={`/login.php?redirect=${encodeURIComponent(data.returnTo)}`}
          aria-current={page.url.pathname === "/login.php" ? "page" : undefined}>{t("login-link")}</a
        >
        {#if data.registrationOpen}
          <a href="/register" aria-current={page.url.pathname === "/register" ? "page" : undefined}
            >{t("register-link")}</a
          >
        {/if}
      {/if}
    </div>
  </div>
</header>

<main id="main" class="wrap" tabindex="-1">
  {#if data.missingFields.length}
    <p class="panel notice fields-reminder">
      {t("fields-reminder", { fields: data.missingFields.join(", "), count: data.missingFields.length })}
      <a href="/account#profile">{t("fields-reminder-link")}</a>
    </p>
  {/if}
  {@render children()}
</main>

<footer class="site-footer">
  <div class="wrap footer-grid">
    <p>
      {t("footer-powered", { product: "Postmodem", version: data.version })} ·
      <a href={data.sourceUrl} rel="noopener">{t("footer-source")}</a> ·
      <a href="https://www.gnu.org/licenses/agpl-3.0.html" rel="noopener license">{t("footer-licence")}</a> ·
      <a href="/privacy">{t("privacy-link")}</a> ·
      <a href="/release-notes">{t("release-notes-link")}</a>
    </p>

    <form method="POST" action="/preferences" class="prefs">
      <input type="hidden" name="returnTo" value={data.returnTo} />
      <label>
        {t("language-label")}
        <select name="lang">
          {#each SUPPORTED as code (code)}
            <option value={code} selected={code === data.locale} lang={code}>{LANGUAGE_NAMES[code]}</option>
          {/each}
        </select>
      </label>
      <label>
        {t("theme-label")}
        <select name="boardTheme">
          {#if !data.theme}<option value="" selected>{t("theme-unavailable")}</option>{/if}
          <option value="board" selected={data.theme === "board"}>{t("theme-board-default")}</option>
          {#each data.availableThemes as theme (theme.id)}
            <option value={theme.id} selected={data.theme === theme.id}>{theme.name}</option>
          {/each}
        </select>
      </label>
      <label>
        {t("colour-scheme-label")}
        <select name="theme">
          <option value="system" selected={data.colorScheme === "system"}>{t("theme-system")}</option>
          <option value="light" selected={data.colorScheme === "light"}>{t("theme-light")}</option>
          <option value="dark" selected={data.colorScheme === "dark"}>{t("theme-dark")}</option>
        </select>
      </label>
      <button type="submit" class="secondary">OK</button>
    </form>
  </div>
</footer>
