// SPDX-License-Identifier: AGPL-3.0-or-later
// Backup and restore round trip on SQLite (M2 slice 9).
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { backup, restore } from "./backup.ts";
import { createContext } from "./bootstrap.ts";

const saved = { ...process.env };
afterEach(() => {
  process.env = { ...saved };
});

it("backs up a running board and restores it, keeping what it replaced", async () => {
  const dataDir = mkdtempSync(join(tmpdir(), "pm-backup-"));
  process.env.POSTMODEM_DATA_DIR = dataDir;
  process.env.POSTMODEM_LOG_LEVEL = "error";
  let ctx = await createContext({ migrate: true });
  await ctx.db.repos.nodes.create({ parentId: null, kind: "forum", title: "Before" });
  await ctx.db.repos.online.raiseRecord(12, 1000);
  mkdirSync(join(dataDir, "uploads", "smilies"), { recursive: true });
  writeFileSync(join(dataDir, "uploads", "smilies", "a.gif"), "GIF");
  mkdirSync(join(dataDir, "extensions"), { recursive: true });
  writeFileSync(join(dataDir, "extensions", "my-theme.pmext"), "PK");
  const dir = await backup(ctx);
  expect(JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"))).toMatchObject({
    format: 1,
    dialect: "sqlite",
  });
  await expect(backup(ctx, dir)).rejects.toThrow(/already holds/);

  await ctx.db.repos.nodes.create({ parentId: null, kind: "forum", title: "After" });
  writeFileSync(join(dataDir, "uploads", "smilies", "b.gif"), "GIF");
  writeFileSync(join(dataDir, "extensions", "later.pmext"), "PK");
  await ctx.db.close();

  await restore(dataDir, ctx.config.databaseUrl, dir);
  ctx = await createContext({ migrate: true });
  expect((await ctx.db.repos.nodes.tree()).map((n) => n.title)).toEqual(["Before"]);
  // Most users ever online (#142).
  expect((await ctx.db.repos.online.summary(0, 1)).record).toEqual({ total: 12, at: 1000 });
  expect(existsSync(join(dataDir, "uploads", "smilies", "a.gif"))).toBe(true);
  expect(existsSync(join(dataDir, "uploads", "smilies", "b.gif"))).toBe(false);
  expect(existsSync(join(dataDir, "uploads.before-restore", "smilies", "b.gif"))).toBe(true);
  // Installed extensions come back too (AGENTS.md: whatever an admin installs under /data).
  expect(readdirSync(join(dataDir, "extensions"))).toEqual(["my-theme.pmext"]);
  expect(existsSync(join(dataDir, "extensions.before-restore", "later.pmext"))).toBe(true);
  await ctx.db.close();
  await expect(restore(dataDir, "postgres://x/y", dir)).rejects.toThrow(/pg_restore/);
});

it("cleans up a failed snapshot and can retry the same destination", async () => {
  const dataDir = mkdtempSync(join(tmpdir(), "pm-backup-failure-"));
  process.env.POSTMODEM_DATA_DIR = dataDir;
  process.env.POSTMODEM_LOG_LEVEL = "error";
  const ctx = await createContext({ migrate: true });
  try {
    const target = join(dataDir, "backups", "retry");
    const failed = {
      ...ctx,
      db: {
        ...ctx.db,
        async backupTo(file: string) {
          writeFileSync(file, "partial database");
          throw new Error("snapshot failed");
        },
      },
    };
    await expect(backup(failed, target)).rejects.toThrow("snapshot failed");
    expect(readdirSync(join(dataDir, "backups"))).toEqual([]);
    mkdirSync(target);
    await expect(backup(ctx, target)).resolves.toBe(target);
    expect(existsSync(join(target, "manifest.json"))).toBe(true);
  } finally {
    await ctx.db.close();
  }
});
