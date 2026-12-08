// SPDX-License-Identifier: AGPL-3.0-or-later
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { type AppContext, createContext, readConfig } from "#lib/server/bootstrap.ts";
import { switchExtension } from "#lib/server/extensions.ts";
import { GET } from "./+server.ts";

const get = async (ctx: AppContext, id: string, headers: Record<string, string> = {}) =>
  GET({
    params: { id },
    locals: { ctx },
    request: new Request(`http://board/theme/${id}.css`, { headers }),
  } as unknown as Parameters<typeof GET>[0]); // only the fields the handler reads

it("serves an enabled theme with an ETag, answers a matching revalidation with 304, and hides a disabled theme", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pm-theme-css-"));
  const loaded = readConfig();
  loaded.config.dataDir = dir;
  loaded.config.databaseUrl = `sqlite://${join(dir, "board.db")}`;
  const ctx = await createContext({ loaded, migrate: true });
  try {
    const first = await get(ctx, "modern");
    expect(first.status).toBe(200);
    expect(first.headers.get("cache-control")).toBe("public, max-age=60");
    const etag = first.headers.get("etag")!;
    expect(etag).toMatch(/^"[\w-]+"$/);
    expect((await get(ctx, "modern", { "if-none-match": etag })).status).toBe(304);
    expect((await get(ctx, "modern", { "if-none-match": `W/${etag}` })).status).toBe(304);
    expect((await get(ctx, "modern", { "if-none-match": '"stale"' })).status).toBe(200);
    expect(await switchExtension(ctx, "modern", false, null)).toBe("ok");
    await expect(get(ctx, "modern", { "if-none-match": etag })).rejects.toMatchObject({ status: 404 });
  } finally {
    await ctx.db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
