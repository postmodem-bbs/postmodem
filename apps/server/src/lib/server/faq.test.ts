// SPDX-License-Identifier: AGPL-3.0-or-later
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BUILT_IN_FAQ, coreSettings, type FaqEntry, faqEntries, Settings } from "@postmodem/core";
import { translator } from "@postmodem/i18n";
import { expect, it } from "vitest";
import { type AppContext, createContext, readConfig } from "./bootstrap.ts";
import { changeFaq, faqText } from "./faq.ts";

async function withBoard(fn: (ctx: AppContext) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), "pm-faq-"));
  const loaded = readConfig();
  loaded.config.dataDir = dir;
  loaded.config.databaseUrl = `sqlite://${join(dir, "board.db")}`;
  const ctx = await createContext({ loaded, migrate: true });
  try {
    await fn(ctx);
  } finally {
    await ctx.db.close();
    await rm(dir, { recursive: true, force: true });
  }
}

const localsOf = (ctx: AppContext) => ({ ctx, user: null }) as unknown as App.Locals;
const own = (id: string): FaqEntry => ({ id, key: null, question: `Question ${id}?`, answer: "Answer." });
const add = (id: string) => (entries: readonly FaqEntry[]) => ({
  entries: [...entries, own(id)],
  audit: { action: "faq.created", targetId: id },
  result: id,
});

it("shows built-in entries in each reader's language, and the board's own as typed", () => {
  const [first] = faqEntries.default;
  expect(faqText(first!, translator("en")).question).toBe("Do I need an account?");
  expect(faqText(first!, translator("pl")).question).toBe("Czy potrzebuję konta?");
  expect(faqText(own("q1"), translator("pl")).question).toBe("Question q1?");
  // Every built-in entry has its text in both languages.
  for (const locale of ["en", "pl"] as const)
    for (const key of BUILT_IN_FAQ) {
      const { question, answer } = faqText({ id: key, key, question: "", answer: "" }, translator(locale));
      expect(question).not.toBe(`faq-${key}-question`);
      expect(answer).not.toBe(`faq-${key}-answer`);
    }
});

it("changes the list as stored, not as this process last read it, with an audit entry", () =>
  withBoard(async (ctx) => {
    // Another replica adds an entry; this process hasn't re-read settings yet.
    const other = new Settings(coreSettings(), ctx.db.settingsStore());
    await other.init();
    await other.set(faqEntries, [...other.get(faqEntries), own("q1")]);
    expect(ctx.settings.get(faqEntries).some((e) => e.id === "q1")).toBe(false);

    expect(await changeFaq(localsOf(ctx), add("q2"))).toEqual({ result: "q2" });
    expect(
      ctx.settings
        .get(faqEntries)
        .map((e) => e.id)
        .slice(-2),
    ).toEqual(["q1", "q2"]);
    expect((await ctx.db.repos.audit.recent(1)).map(({ action, targetId }) => [action, targetId])).toEqual([
      ["faq.created", "q2"],
    ]);
  }));

it("writes nothing for an unchanged or refused change, and keeps concurrent changes", () =>
  withBoard(async (ctx) => {
    const locals = localsOf(ctx);
    expect(await changeFaq(locals, () => ({ unchanged: "same" }))).toEqual({ result: "same" });
    expect(await changeFaq(locals, () => ({ error: "missing", status: 404 }))).toEqual({
      error: "missing",
      status: 404,
    });
    expect(await ctx.db.repos.audit.recent(5)).toEqual([]);

    await Promise.all(["q1", "q2", "q3"].map((id) => changeFaq(locals, add(id))));
    expect(
      ctx.settings
        .get(faqEntries)
        .map((e) => e.id)
        .filter((id) => id.startsWith("q"))
        .sort(),
    ).toEqual(["q1", "q2", "q3"]);
  }));
