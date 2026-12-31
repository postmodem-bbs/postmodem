<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { translator } from "@postmodem/i18n";
  import { formatDateTime, isoDate } from "#lib/format.ts";

  let { data, form } = $props();
  const t = $derived(translator(data.locale));
  const confirm = $derived(form && form.step === "confirm" ? form : null);
  const values = $derived(form?.values ?? { to: data.everyone, subject: "", body: "" });
  const problem = $derived(form && "error" in form ? form.error : null);
  const seconds = $derived(form && "seconds" in form ? (form.seconds ?? 0) : 0);
  /** The field an error is about; the rest is said above the form. */
  const at = $derived(
    problem?.startsWith("subject") ? "subject" : problem?.startsWith("body") ? "body" : problem === "group" || problem === "nobody" ? "to" : null,
  );
  const people = (count: number) => t("admin-mail-people", { count });
</script>

<svelte:head><title>{t("admin-mail")} · {data.boardName}</title></svelte:head>

{#snippet message()}
  <input type="hidden" name="to" value={values.to} />
  <input type="hidden" name="subject" value={values.subject} />
  <input type="hidden" name="body" value={values.body} />
{/snippet}
{#snippet fault(id: string)}
  {#if problem}<p class="field-error" {id} role="alert">{t(`admin-mail-error-${problem}`, { seconds })}</p>{/if}
{/snippet}

<h1 class="page-title">{t("admin-mail")}</h1>
{#if data.mailIsLogged}<p class="panel notice">{t("admin-mail-logged")}</p>{/if}

{#if confirm}
  <section class="panel" aria-labelledby="mail-check">
    <h2 id="mail-check">{t("admin-mail-check")}</h2>
    {#if "tested" in confirm}<p class="notice" role="status">{t("admin-mail-tested")}</p>{/if}
    {#if problem === "count" || problem === "running" || problem === "no-address" || problem === "test-limit"}
      {@render fault("mail-problem")}
    {/if}
    <p>
      {confirm.group === null ? t("admin-mail-to-everyone") : t("admin-mail-to-group", { group: confirm.group })}
      <strong class="mail-count">{people(confirm.recipients)}</strong>
    </p>
    <p class="muted">{t("admin-mail-who")}</p>
    <h3 id="mail-sample">{confirm.sample.subject}</h3>
    <!-- svelte-ignore a11y_no_noninteractive_tabindex (a long message scrolls) -->
    <pre class="mail-text" tabindex="0" role="region" aria-labelledby="mail-sample">{confirm.sample.text}</pre>
    <form method="POST" action="?/test" class="form">
      {@render message()}
      <input type="hidden" name="token" value={confirm.token} />
      <div class="actions">
        <button type="submit">{t("admin-mail-test")}</button>
        <button type="submit" formaction="?/edit">{t("admin-mail-edit")}</button>
      </div>
    </form>
  </section>
  <form method="POST" action="?/send" class="panel form narrow" autocomplete="off">
    <h2>{t("admin-mail-confirm-title")}</h2>
    {@render message()}
    <input type="hidden" name="token" value={confirm.token} />
    <input type="hidden" name="recipients" value={confirm.recipients} />
    <label class="check">
      <input
        type="checkbox"
        name="confirm"
        aria-invalid={problem === "confirm" ? "true" : undefined}
        aria-describedby={problem === "confirm" ? "mail-confirm-error" : undefined}
      />
      {t("admin-mail-confirm", { people: people(confirm.recipients) })}
    </label>
    {#if problem === "confirm"}{@render fault("mail-confirm-error")}{/if}
    <label for="mail-password">{t("admin-mail-password")}</label>
    <input
      id="mail-password"
      name="password"
      type="password"
      autocomplete="current-password"
      required
      aria-invalid={problem === "password" ? "true" : undefined}
      aria-describedby={problem === "password" || problem === "throttled" ? "mail-password-error" : undefined}
    />
    {#if problem === "password" || problem === "throttled"}{@render fault("mail-password-error")}{/if}
    <div class="actions"><button type="submit" class="danger">{t("admin-mail-send")}</button></div>
  </form>
{:else}
  <p>{t("admin-mail-help", { rate: data.perMinute })}</p>
  {#if data.running !== null}<p class="panel notice">{t("admin-mail-one-at-a-time")}</p>{/if}
  <form method="POST" action="?/preview" class="panel form" novalidate>
    <h2>{t("admin-mail-write")}</h2>
    <label for="mail-to">{t("admin-mail-to")}</label>
    <select
      id="mail-to"
      name="to"
      value={values.to}
      aria-invalid={at === "to" ? "true" : undefined}
      aria-describedby={at === "to" ? "mail-to-error" : undefined}
    >
      <option value={data.everyone}>{t("admin-mail-everyone")}</option>
      {#each data.groups as g (g.id)}<option value={String(g.id)}>{t("admin-mail-group", { group: g.name })}</option>{/each}
    </select>
    {#if at === "to"}{@render fault("mail-to-error")}{/if}
    <label for="mail-subject">{t("admin-mail-subject")}</label>
    <input
      id="mail-subject"
      name="subject"
      required
      maxlength="100"
      value={values.subject}
      aria-invalid={at === "subject" ? "true" : undefined}
      aria-describedby={at === "subject" ? "mail-subject-error" : undefined}
    />
    {#if at === "subject"}{@render fault("mail-subject-error")}{/if}
    <label for="mail-body">{t("admin-mail-body")}</label>
    <textarea
      id="mail-body"
      name="body"
      rows="12"
      required
      defaultValue={values.body}
      aria-invalid={at === "body" ? "true" : undefined}
      aria-describedby={at === "body" ? "mail-body-error mail-body-help" : "mail-body-help"}
    ></textarea>
    {#if at === "body"}{@render fault("mail-body-error")}{/if}
    <p class="muted" id="mail-body-help">{t("admin-mail-body-help")}</p>
    <div class="actions"><button type="submit">{t("admin-mail-preview")}</button></div>
  </form>

  <h2>{t("admin-mail-sent-title")}</h2>
  {#each data.mailings as m (m.id)}
    <section class="panel mail-sent" aria-labelledby={`mailing-${m.id}`}>
      <h3 id={`mailing-${m.id}`}>{m.subject}</h3>
      <p class="muted">
        <time datetime={isoDate(m.at)}>{formatDateTime(m.at, data.dates)}</time>
        · {m.author ?? t("deleted-user")}
        · {m.everyone ? t("admin-mail-everyone") : m.group === null ? t("admin-mail-group-gone") : t("admin-mail-group", { group: m.group })}
      </p>
      <p>
        <strong>{t(`admin-mail-status-${m.status}`)}</strong>{#if m.reason}{" "}{t(`admin-mail-stopped-${m.reason}`)}{/if}
        {#if m.paused}{t("admin-mail-paused")}{/if}
      </p>
      <p>
        {t("admin-mail-progress", { sent: m.sent, people: people(m.recipients) })}
        {#if m.failed}{t("admin-mail-failed", { count: m.failed })}{/if}
        {#if m.unclear}{t("admin-mail-unclear", { count: m.unclear })}{/if}
      </p>
      {#if m.status === "sending"}
        <p class="muted">{t("admin-mail-reload")}</p>
        <form method="POST" action="?/stop">
          <input type="hidden" name="id" value={m.id} />
          <button type="submit" class="danger">{t("admin-mail-stop")}</button>
          <span class="muted">{t("admin-mail-stop-help")}</span>
        </form>
      {/if}
      <details>
        <summary>{t("admin-mail-body")}</summary>
        <pre class="mail-text">{m.body}</pre>
      </details>
    </section>
  {:else}
    <p class="muted">{t("admin-mail-none")}</p>
  {/each}
{/if}
