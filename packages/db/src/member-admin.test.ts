// SPDX-License-Identifier: AGPL-3.0-or-later
// An admin's changes to a member (#136) on every engine: rename with registration's checks,
// a new address, switching the account off and on, each one audited.
import { type Repositories, renameMember, setMemberActive, setMemberEmail } from "@postmodem/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "./database.ts";
import { openTestDatabase, testEngines } from "./testing.ts";

describe.each(testEngines())("member admin on %s", (engine) => {
  let db: Database;
  let r: Repositories;
  beforeEach(async () => {
    db = await openTestDatabase(engine);
    await db.migrate();
    r = db.repos;
  });
  afterEach(() => db.close());

  const audit = async (action: string) => (await r.audit.recent(50)).filter((a) => a.action === action);

  it("renames with registration's checks and keeps the old name in the audit log", async () => {
    const admin = await r.users.create({ username: "Admin", email: null });
    const ola = await r.users.create({ username: "ola", email: null });
    await r.users.create({ username: "Taken", email: null });
    const opts = { disallowed: ["mod*"], actorId: admin.id };

    expect(await renameMember(r, ola.id, "x", opts)).toBe("too-short");
    expect(await renameMember(r, ola.id, "moderator", opts)).toBe("disallowed");
    expect(await renameMember(r, ola.id, "taken", opts)).toBe("taken");
    expect(await renameMember(r, ola.id, "Tаken", opts)).toBe("mixed-scripts");
    expect(await renameMember(r, ola.id, "Adm1n", opts)).toBe("taken");
    // Changing only the case of one's own name is fine; so is leaving it as it is.
    expect(await renameMember(r, ola.id, "Ola", opts)).toBeNull();
    expect(await renameMember(r, ola.id, "  Ola ", opts)).toBeNull();
    expect(await renameMember(r, ola.id, "Aleksandra  K", opts)).toBeNull();

    const renamed = (await r.users.get(ola.id))!;
    expect(renamed.username).toBe("Aleksandra K");
    expect(renamed.slug).toBe("aleksandra-k");
    expect((await audit("user.renamed")).map((a) => a.details)).toEqual([
      { from: "Ola", to: "Aleksandra K" },
      { from: "ola", to: "Ola" },
    ]);
  });

  it("refuses to rename a deleted account", async () => {
    const gone = await r.users.create({ username: "deleted-9", email: null, status: "deleted" });
    expect(await renameMember(r, gone.id, "Someone", { disallowed: [], actorId: null })).toBe("gone");
  });

  it("sets an address that no one else has, dropping a pending change", async () => {
    const tom = await r.users.create({ username: "Tom", email: "tom@example.com" });
    await r.users.create({ username: "Ann", email: "ann@example.com" });
    await r.emailTokens.create({
      userId: tom.id,
      purpose: "change-email",
      tokenHash: "h",
      targetEmail: "elsewhere@example.com",
      expiresAt: Date.now() + 60_000,
      createdAt: Date.now(),
    });

    expect(await setMemberEmail(r, tom.id, "not an address", null)).toBe("invalid");
    expect(await setMemberEmail(r, tom.id, "ANN@example.com", null)).toBe("taken");
    expect(await setMemberEmail(r, tom.id, " tom@example.org ", null)).toBeNull();
    expect((await r.users.get(tom.id))!.email).toBe("tom@example.org");
    expect(await r.emailTokens.peek("h", "change-email", Date.now())).toBeUndefined();
    expect(await audit("user.email-changed")).toHaveLength(1);
  });

  it("switches an account off and on, signing it out", async () => {
    const admin = await r.users.create({ username: "Admin", email: null });
    const tom = await r.users.create({ username: "Tom", email: null });
    const now = Date.now();
    await r.sessions.create({
      id: "s",
      userId: tom.id,
      createdAt: now,
      lastSeenAt: now,
      expiresAt: now + 60_000,
      userAgent: "",
      ip: "",
    });

    expect(await setMemberActive(r, admin.id, false, admin.id)).toBe(false);
    expect(await setMemberActive(r, tom.id, true, admin.id)).toBe(false);
    expect(await setMemberActive(r, tom.id, false, admin.id)).toBe(true);
    expect((await r.users.get(tom.id))!.status).toBe("inactive");
    expect(await r.sessions.get("s")).toBeUndefined();
    expect(await setMemberActive(r, tom.id, false, admin.id)).toBe(false);
    expect(await setMemberActive(r, tom.id, true, admin.id)).toBe(true);
    expect((await r.users.get(tom.id))!.status).toBe("active");
    expect((await audit("user.deactivated")).length + (await audit("user.reactivated")).length).toBe(2);
  });
});
