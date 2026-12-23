<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { translator } from "@postmodem/i18n";
  import Pagination from "#lib/components/Pagination.svelte";
  import { links } from "#lib/links.ts";

  let { data, form } = $props();
  const t = $derived(translator(data.locale));
  const urls = $derived(links());
  const group = $derived(data.group);
  const title = $derived(group ? group.name : t("groups-title"));
  const href = (id: number, start = 0) => `/groupcp.php?g=${id}${start ? `&start=${start}` : ""}`;
  const action = (name: string) => `${href(group!.id, group!.start)}&/${name}`;
</script>

<svelte:head>
  <title>{title} · {data.boardName}</title>
</svelte:head>

{#snippet act(name: string, user: { ref: { id: number }; name: string }, label: string, full: string)}
  <form method="POST" action={action(name)} class="slot-form inline">
    <input type="hidden" name="user" value={user.ref.id} />
    <button type="submit" class="link-button" aria-label={full}>{label}</button>
  </form>
{/snippet}

{#if group}
  <nav class="breadcrumbs" aria-label={t("breadcrumb-label")}>
    <ol>
      <li><a href="/groupcp.php">{t("groups-title")}</a></li>
      <li aria-current="page">{group.name}</li>
    </ol>
  </nav>
{/if}
<h1 class="page-title">{title}</h1>

{#if form && "done" in form && form.done}
  <p class="panel notice" role="status">{t(`groups-done-${form.done}`, { name: form.name ?? "" })}</p>
{:else if form && "error" in form && form.error}
  <p class="form-error" role="alert">{t(`groups-error-${form.error}`)}</p>
{/if}

{#if group}
  <section class="panel">
    {#if group.description}<p>{group.description}</p>{/if}
    <p class="muted">{t(`groups-kind-${group.kind}`)}</p>
    {#if group.mine}
      <p>{t(`groups-mine-${group.mine}`)}</p>
      <form method="POST" action={action("leave")}>
        <div class="actions"><button type="submit">{t(group.mine === "pending" ? "groups-withdraw" : "groups-leave")}</button></div>
      </form>
    {:else if group.kind !== "hidden"}
      {#if data.user}
        <form method="POST" action={action("join")}>
          <div class="actions"><button type="submit">{t(group.kind === "open" ? "groups-join" : "groups-request")}</button></div>
        </form>
      {:else}
        <p><a href={`/login.php?redirect=${encodeURIComponent(href(group.id))}`}>{t("groups-sign-in")}</a></p>
      {/if}
    {/if}
  </section>

  {#if group.manages}
    <section class="panel">
      <h2>{t("groups-requests")}</h2>
      <ul class="group-people">
        {#each group.requests as m (m.ref.id)}
          <li>
            <a href={urls.user(m.ref)}>{m.name}</a>
            {@render act("accept", m, t("groups-accept"), t("groups-accept-name", { name: m.name }))}
            {@render act("refuse", m, t("groups-refuse"), t("groups-refuse-name", { name: m.name }))}
          </li>
        {:else}
          <li class="muted">{t("groups-no-requests")}</li>
        {/each}
      </ul>
      {#if group.moreRequests > 0}<p class="muted">{t("groups-more-requests", { count: group.moreRequests })}</p>{/if}
    </section>
  {/if}

  <section class="panel">
    <h2>{t("groups-moderators")}</h2>
    <ul class="group-people">
      {#each group.moderators as m (m.ref.id)}
        <li>
          <a href={urls.user(m.ref)}>{m.name}</a>
          {#if group.manages && group.removesModerators}
            {@render act("remove", m, t("groups-remove"), t("groups-remove-name", { name: m.name }))}
          {/if}
        </li>
      {:else}
        <li class="muted">{t("groups-no-moderators")}</li>
      {/each}
    </ul>
  </section>

  <section class="panel">
    <h2>{t("groups-members")}</h2>
    <ul class="group-people">
      {#each group.members as m (m.ref.id)}
        <li>
          <a href={urls.user(m.ref)}>{m.name}</a>
          {#if group.manages}
            {@render act("remove", m, t("groups-remove"), t("groups-remove-name", { name: m.name }))}
          {/if}
        </li>
      {:else}
        <li class="muted">{t("groups-no-members")}</li>
      {/each}
    </ul>
    <Pagination total={group.total} perPage={group.perPage} start={group.start} href={(s) => href(group.id, s)} {t} />
    {#if group.manages}
      <form method="POST" action={action("add")} class="form">
        <label for="group-add">{t("groups-add")}</label>
        <input
          id="group-add"
          name="username"
          required
          maxlength="100"
          autocomplete="off"
          defaultValue={form && "username" in form ? (form.username ?? "") : ""}
        />
        <div class="actions"><button type="submit">{t("groups-add-button")}</button></div>
      </form>
    {/if}
  </section>
{:else if data.groups?.length}
  <table class="board-table">
    <caption class="visually-hidden">{t("groups-title")}</caption>
    <thead>
      <tr>
        <th scope="col">{t("groups-name")}</th>
        <th scope="col">{t("groups-kind")}</th>
        <th scope="col" class="num">{t("groups-members")}</th>
        <th scope="col">{t("groups-you")}</th>
      </tr>
    </thead>
    <tbody>
      {#each data.groups as g (g.id)}
        <tr>
          <th scope="row">
            <a href={href(g.id)}>{g.name}</a>
            {#if g.description}<div class="muted group-about">{g.description}</div>{/if}
          </th>
          <td>{t(`admin-group-kind-${g.kind}`)}</td>
          <td class="num" data-label={`${t("groups-members")}: `}>{g.members}</td>
          <td>
            {g.mine ? t(`groups-status-${g.mine}`) : "—"}
            {#if g.requests}<div><a href={href(g.id)}>{t("groups-waiting", { count: g.requests })}</a></div>{/if}
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{:else}
  <p class="panel">{t("groups-none")}</p>
{/if}
