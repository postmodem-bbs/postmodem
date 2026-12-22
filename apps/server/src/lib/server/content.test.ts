// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CensorWord, Settings } from "@postmodem/core";
import { openTestDatabase } from "@postmodem/db/testing";
import { RENDER_VERSION } from "@postmodem/markup";
import { describe, expect, it } from "vitest";
import { boardCensor } from "./censor.ts";
import { createRenderer } from "./content.ts";
import { boardSmilies } from "./smilies.ts";

describe("post renderer", () => {
  it("renders stale posts once, caches them, and fills holes per reader", async () => {
    const db = await openTestDatabase("sqlite");
    await db.migrate();
    const r = db.repos;
    await r.smilies.create({ code: ":-)", image: "icon_smile.gif", emotion: "Smile", position: 1 });
    const forum = await r.nodes.create({ parentId: null, kind: "forum", title: "F" });
    const topic = await r.topics.create({ nodeId: forum.id, title: "T", authorId: null });
    const post = await r.posts.create({
      topicId: topic.id,
      authorId: null,
      source: "[b]Cześć[/b] [you] :-) [hide]tajne[/hide]",
      format: "bbcode-phpbb2",
    });

    const renderer = createRenderer(r);
    const html = (await renderer.render([post])).get(post.id)!;
    expect(html).toContain("<strong>Cześć</strong>");
    expect(html).toContain('class="smiley"');
    expect(html).not.toContain("tajne");

    const cached = (await r.posts.get(post.id))!;
    expect(cached.renderVersion).toBe(RENDER_VERSION);
    // A cached post is returned as stored.
    const stored = cached.rendered!.replace("Cześć", "Cached");
    const again = await renderer.render([{ ...cached, rendered: stored }]);
    expect(again.get(post.id)).toBe(html.replace("Cześć", "Cached"));

    const messages = { guest: "gość", hiddenContent: "Ta treść jest ukryta." };
    expect(renderer.forReader(html, "Ala", messages)).toContain('<span class="bb-you">Ala</span>');
    expect(renderer.forReader(html, null, messages)).toContain(
      '<p class="bb-hidden">Ta treść jest ukryta.</p>',
    );
    await db.close();
  });
  it("links mentioned members, found with one query for the whole page (ADR 0032)", async () => {
    const db = await openTestDatabase("sqlite");
    try {
      await db.migrate();
      const r = db.repos;
      const forum = await r.nodes.create({ parentId: null, kind: "forum", title: "F" });
      const topic = await r.topics.create({ nodeId: forum.id, title: "T", authorId: null });
      const ola = await r.users.create({ username: "Ola", email: null });
      await r.users.create({ username: "Waiting", email: null, status: "pending" });
      const create = (source: string) =>
        r.posts.create({ topicId: topic.id, authorId: null, format: "bbcode-phpbb2", source });
      const posts = [await create("@ola and @Waiting"), await create("@Nobody, @Ola"), await create("none")];
      let queries = 0;
      const users = {
        ...r.users,
        byUsernames(names: string[]) {
          queries++;
          return r.users.byUsernames(names);
        },
      };
      const renderer = createRenderer({ ...r, users });
      const html = await renderer.render(posts);
      const link = (name: string) =>
        `<a class="bb-mention" href="/profile.php?mode=viewprofile&#38;u=${ola.id}">@${name}</a>`;
      expect(html.get(posts[0]!.id)).toBe(`${link("ola")} and @Waiting`);
      expect(html.get(posts[1]!.id)).toBe(`@Nobody, ${link("Ola")}`);
      expect(queries).toBe(1);
      // Cached, or without names: nobody is looked up.
      await renderer.render([(await r.posts.get(posts[0]!.id))!]);
      await renderer.render([posts[2]!]);
      expect(queries).toBe(1);
      // Only posts have mentions; signatures and messages use the same preview.
      expect(await renderer.preview("@Ola")).toBe("@Ola");
      expect(await renderer.preview("@Ola", undefined, { mentions: true })).toBe(link("Ola"));
      // The word censor leaves a member's linked name alone, and covers everything else (#138).
      const words: CensorWord[] = [
        { word: "ola", replacement: "x" },
        { word: "nobody", replacement: "y" },
      ];
      const settings = { get: () => words } as unknown as Settings;
      const censored = createRenderer(r, new Map(), boardCensor(settings));
      const source = "ola: @Ola, @Nobody";
      expect(await censored.preview(source, undefined, { mentions: true })).toBe(`x: ${link("Ola")}, @y`);
      const post = await create(source);
      expect((await censored.render([post])).get(post.id)).toBe(`x: ${link("Ola")}, @y`);
    } finally {
      await db.close();
    }
  });
  it("resolves nested hide fragments only for permitted topic readers", async () => {
    const db = await openTestDatabase("sqlite");
    try {
      await db.migrate();
      const r = db.repos;
      const forum = await r.nodes.create({ parentId: null, kind: "forum", title: "F" });
      const topic = await r.topics.create({ nodeId: forum.id, title: "T", authorId: null });
      const create = (source: string) =>
        r.posts.create({ topicId: topic.id, authorId: null, format: "bbcode-phpbb2", source });
      const first = await create("outside [hide]secret [hide][b]nested[/b][/hide] tail[/hide]");
      const second = await create("[hide]another secret[/hide]");
      const key = "hide-until-reply:hidden";
      const renderer = createRenderer(r, new Map([["hide", key]]));
      let resolutions = 0;
      const unlocked = await renderer.render([first, second], async (keys) => {
        resolutions++;
        expect([...keys]).toEqual([key]);
        return keys;
      });
      expect(resolutions).toBe(1);
      expect(unlocked.get(first.id)).toContain("secret <strong>nested</strong> tail");
      expect(unlocked.get(second.id)).toContain("another secret");

      const cached = (await r.posts.get(first.id))!;
      expect(cached.renderVersion).toBe(RENDER_VERSION);
      const locked = (await renderer.render([cached])).get(first.id)!;
      expect(locked).toBe("outside <!--pm-hole:hide-->");
      expect((await createRenderer(r).render([cached])).get(first.id)).toBe(locked);
      expect(await renderer.preview(first.source)).toBe(locked);
    } finally {
      await db.close();
    }
  });

  it("renders again when the smilies change, but not when they only move (#139)", async () => {
    const db = await openTestDatabase("sqlite");
    try {
      await db.migrate();
      const r = db.repos;
      const forum = await r.nodes.create({ parentId: null, kind: "forum", title: "F" });
      const topic = await r.topics.create({ nodeId: forum.id, title: "T", authorId: null });
      const { id } = await r.posts.create({
        topicId: topic.id,
        authorId: null,
        format: "bbcode-phpbb2",
        source: "hi :x:",
      });
      const smilies = boardSmilies(r);
      const renderer = createRenderer(r, undefined, undefined, smilies);
      const read = async () => (await renderer.render([(await r.posts.get(id))!])).get(id)!;
      const img = (alt: string) => `hi <img class="smiley" src="/smilies/x.gif" alt="${alt}" title="${alt}">`;
      expect(await read()).toBe("hi :x:");
      const x = await r.smilies.create({ code: ":x:", image: "x.gif", emotion: "Kiss", position: 0 });
      await r.smilies.create({ code: ":y:", image: "y.gif", emotion: "", position: 1 });
      await smilies.reload();
      expect(await read()).toBe(img("Kiss"));
      const cached = (await r.posts.get(id))!.rendered;
      await r.smilies.update(x.id, { position: 2 });
      await smilies.reload();
      expect(smilies.list.map((s) => s.code)).toEqual([":y:", ":x:"]);
      expect(await read()).toBe(img("Kiss"));
      expect((await r.posts.get(id))!.rendered).toBe(cached);
      await r.smilies.update(x.id, { emotion: "Angry" });
      await smilies.reload();
      expect(await read()).toBe(img("Angry"));
      await r.smilies.deleteAll();
      await smilies.reload();
      expect(await read()).toBe("hi :x:");
    } finally {
      await db.close();
    }
  });

  it("renders again when the word censor's list changes, and not otherwise (#138)", async () => {
    const db = await openTestDatabase("sqlite");
    try {
      await db.migrate();
      const r = db.repos;
      const forum = await r.nodes.create({ parentId: null, kind: "forum", title: "F" });
      const topic = await r.topics.create({ nodeId: forum.id, title: "T", authorId: null });
      const post = await r.posts.create({
        topicId: topic.id,
        authorId: null,
        format: "bbcode-phpbb2",
        source: "darn [hide]darn[/hide]",
      });
      let words: CensorWord[] = [];
      // As settings refreshes do, every read brings a new array.
      const settings = { get: () => structuredClone(words) } as unknown as Settings;
      const key = "hide-until-reply:hidden";
      for (const tags of [new Map<string, string>(), new Map([["hide", key]])]) {
        words = [];
        const renderer = createRenderer(r, tags, boardCensor(settings));
        const read = async () =>
          (await renderer.render([(await r.posts.get(post.id))!], async (keys) => keys)).get(post.id)!;
        const hidden = (text: string) => (tags.size ? text : "<!--pm-hole:hide-->");
        expect(await read()).toBe(`darn ${hidden("darn")}`);
        words = [{ word: "darn", replacement: "x" }];
        expect(await read()).toBe(`x ${hidden("x")}`);
        const cached = (await r.posts.get(post.id))!.rendered;
        expect(await read()).toBe(`x ${hidden("x")}`);
        expect((await r.posts.get(post.id))!.rendered).toBe(cached);
        words = [{ word: "darn", replacement: "y" }];
        expect(await read()).toBe(`y ${hidden("y")}`);
        expect(await renderer.preview("darn")).toBe("y");
        // An emptied list brings the original back: the stored text never changed.
        words = [];
        expect(await read()).toBe(`darn ${hidden("darn")}`);
      }
    } finally {
      await db.close();
    }
  });
});
