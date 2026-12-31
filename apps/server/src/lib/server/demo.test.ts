// SPDX-License-Identifier: AGPL-3.0-or-later
// The demo seed (#163): the base board keeps the IDs the e2e suite opens, and the feature tour
// has something for each visible feature.
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { authenticate, VISIT_GAP_MS } from "@postmodem/core";
import { reportsStore } from "@postmodem/modules";
import { afterEach, describe, expect, it } from "vitest";
import { type AppContext, createContext } from "./bootstrap.ts";
import { DEMO_PASSWORD, seedDemo } from "./demo.ts";
import {
  RELEASE_NOTES,
  TOUR_FORUMS,
  TOUR_GALLERY,
  TOUR_MEMBERS,
  TOUR_ONLINE_RECORD,
  TOUR_RANK,
  TOUR_TOPICS,
} from "./demo-content.ts";
import { demoFiles } from "./demo-setup.ts";
import { RELEASES } from "./release-notes.ts";
import { uploadsDir } from "./uploads.ts";

describe("demo seed", () => {
  const saved = { ...process.env };
  let ctx: AppContext | undefined;
  afterEach(async () => {
    await ctx?.db.close();
    ctx = undefined;
    process.env = { ...saved };
  });
  async function seeded() {
    process.env.POSTMODEM_DATA_DIR = mkdtempSync(join(tmpdir(), "pm-seed-"));
    process.env.POSTMODEM_LOG_LEVEL = "error";
    ctx = await createContext({ migrate: true });
    const result = await seedDemo(ctx.db.repos, Date.now(), "en", demoFiles(ctx));
    return { c: ctx, repos: ctx.db.repos, result };
  }

  it("keeps the base board's IDs, which the e2e suite opens directly", async () => {
    const { repos } = await seeded();
    expect((await repos.topics.get(1))?.title).toBe("Witamy na forum Postmodem!");
    expect((await repos.topics.get(3))?.title).toBe("Wasze pierwsze komputery");
    const hydepark = (await repos.nodes.tree()).find((n) => n.title === "Hydepark");
    expect(hydepark?.id).toBe(4);
    // 25 topics a page: Hydepark's second page is part of the fixture.
    expect(hydepark?.topicCount).toBe(33);
    expect((await repos.nodes.tree()).find((n) => n.title === "Gry retro")?.id).toBe(5);
    expect((await repos.nodes.tree()).find((n) => n.title === "Komputery")?.id).toBe(6);
  });

  it("adds the feature tour: forums, members with avatars and ranks, a ban, a pending and a switched-off member", async () => {
    const { c, repos, result } = await seeded();
    const titles = (await repos.nodes.tree()).map((n) => n.title);
    for (const f of TOUR_FORUMS) expect(titles).toContain(f.title);
    expect(result.forums).toBe(9 + TOUR_FORUMS.length);

    const kasia = (await repos.users.byUsername("Kasia"))!;
    expect(kasia.avatar).toMatch(/^upload\/[0-9a-f]+\.png$/);
    expect(existsSync(join(uploadsDir(c.config.dataDir), "avatars", kasia.avatar!))).toBe(true);
    expect(kasia.signatureSource).not.toBe("");
    expect((await repos.ranks.get(kasia.rankId!))?.title).toBe(TOUR_RANK);
    expect((await authenticate(repos, "Kasia", DEMO_PASSWORD)).ok).toBe(true);

    // Who's online (#142): a record, in the past.
    const now = Date.now();
    const { record } = await repos.online.summary(now, now);
    expect(record?.total).toBe(TOUR_ONLINE_RECORD);
    expect(record!.at).toBeLessThan(now);

    const mika = (await repos.users.byUsername("Mika"))!;
    expect(mika.avatar).toBe(`gallery/${TOUR_GALLERY.category}/${TOUR_GALLERY.images[0]}.png`);

    const banned = TOUR_MEMBERS.find((m) => m.banned)!;
    const spammer = (await repos.users.byUsername(banned.username))!;
    expect(
      (await repos.bans.active(Date.now())).some((b) => b.kind === "user" && b.value === String(spammer.id)),
    ).toBe(true);

    const pending = TOUR_MEMBERS.find((m) => m.status === "pending")!;
    expect((await repos.users.byUsername(pending.username))?.status).toBe("pending");
    const inactive = TOUR_MEMBERS.find((m) => m.status === "inactive")!;
    expect((await repos.users.byUsername(inactive.username))?.status).toBe("inactive");
  });

  it("adds a poll, a locked topic, watches, private messages and an open report", async () => {
    const { repos } = await seeded();
    const tree = await repos.nodes.tree();
    const tour = tree.filter((n) => TOUR_FORUMS.some((f) => f.title === n.title));
    const topics = (
      await Promise.all(tour.map((f) => repos.topics.listByNode(f.id, { page: 1, perPage: 50 })))
    ).flatMap((p) => p.items);
    expect(topics.map((t) => t.title).sort()).toEqual(TOUR_TOPICS.map((t) => t.title).sort());
    expect(topics.find((t) => TOUR_TOPICS.find((x) => x.locked)?.title === t.title)?.locked).toBe(true);
    const pollTopic = topics.find((t) => TOUR_TOPICS.find((x) => x.poll)?.title === t.title)!;
    expect(await repos.polls.forTopic(pollTopic.id)).toBeTruthy();

    const kasia = (await repos.users.byUsername("Kasia"))!;
    const intro = topics.find((t) => t.title === "Cześć, jestem Kasia!")!;
    expect(await repos.watches.isWatching(kasia.id, intro.id)).toBe(true);
    const admin = (await repos.users.byUsername("Admin"))!;
    expect((await repos.messages.unreadCount(admin.id)) > 0).toBe(true);
    const page = { page: 1, perPage: 10 };
    // To Admin, Tom's answered one, the board's; and one put away.
    const inbox = (await repos.messages.list(kasia.id, false, page)).items;
    expect(inbox.map((c) => c.conversation.board)).toEqual([false, false, true]);
    expect((await repos.messages.list(kasia.id, true, page)).items.length).toBe(1);
    // One of hers is waiting to be read, so it can be edited.
    expect(inbox.some((c) => c.last?.senderId === kasia.id && c.last.readAt === null)).toBe(true);

    expect((await reportsStore(repos.raw).open()).length).toBe(1);
  });

  it("has something new for Kasia's next visit, and a topic nobody answered (#143)", async () => {
    const { repos } = await seeded();
    const topic = TOUR_TOPICS.find((t) => t.newFor)!;
    const kasia = (await repos.users.byUsername("Kasia"))!;
    const visit = await repos.users.seen(kasia.id, Date.now(), VISIT_GAP_MS);
    const forums = (await repos.nodes.tree()).map((n) => n.id);
    const fresh = await repos.topics.activeSince(forums, visit!.lastVisitAt!, 100);
    expect(fresh.at(-1)?.title).toBe(topic.title);
    expect((await repos.topics.unanswered(forums, 100)).map((t) => t.title)).toContain(topic.title);
  });

  it("posts a thread per released version in the Release notes forum, newest on top", async () => {
    const { repos } = await seeded();
    const forum = (await repos.nodes.tree()).find((n) => n.title === RELEASE_NOTES.forum)!;
    const { items } = await repos.topics.listByNode(forum.id, { page: 1, perPage: 50 });
    const released = RELEASES.filter((r) => r.version);
    expect(items.map((t) => t.title)).toEqual(released.map((r) => RELEASE_NOTES.title(r.version!, r.date!)));
    const author = await repos.users.byUsername(RELEASE_NOTES.author);
    expect(author?.postCount).toBe(released.length);
    expect((await authenticate(repos, RELEASE_NOTES.author, DEMO_PASSWORD)).ok).toBe(false);
  });
});
