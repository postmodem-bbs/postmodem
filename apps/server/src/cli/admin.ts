// SPDX-License-Identifier: AGPL-3.0-or-later
// Board administration from the CLI until the web admin panel exists (M2): groups, forums
// and the clean-up of imported password hashes. Every change goes into the audit log.

import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  banProblem,
  banUser,
  type ExtensionKind,
  followsProfile,
  type GroupKind,
  type Id,
  type Node,
  type NodeKind,
  type Repositories,
} from "@postmodem/core";
import { type AppContext, createContext } from "../lib/server/bootstrap.ts";
import { packExtension } from "../lib/server/extension-pack.ts";
import { listExtensions, switchExtension } from "../lib/server/extensions.ts";

const DAY = 86_400_000;

/** `--name value` flags; everything else is positional. Boolean flags have no value. */
export function parseArgs(args: string[], booleans: string[] = []) {
  const flags: Record<string, string> = {};
  const rest: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (!a.startsWith("--")) rest.push(a);
    else if (booleans.includes(a.slice(2))) flags[a.slice(2)] = "true";
    else flags[a.slice(2)] = args[++i] ?? "";
  }
  return { flags, rest };
}

class Usage extends Error {}

async function withRepos(fn: (repos: Repositories, ctx: AppContext) => Promise<number>): Promise<number> {
  const ctx = await createContext({ migrate: false });
  try {
    return await fn(ctx.db.repos, ctx);
  } catch (e) {
    if (e instanceof Usage) {
      console.error(e.message);
      return 2;
    }
    throw e;
  } finally {
    await ctx.db.close();
  }
}

const audit = (repos: Repositories, action: string, targetType: string, targetId: Id, details = {}) =>
  repos.audit.append({ actorId: null, action, targetType, targetId: String(targetId), details });

async function userNamed(repos: Repositories, name: string | undefined) {
  if (!name) throw new Usage("missing user name");
  const user = await repos.users.byUsername(name);
  if (!user) throw new Usage(`no user named '${name}'`);
  return user;
}

async function groupNamed(repos: Repositories, name: string | undefined) {
  if (!name) throw new Usage("missing group name");
  const group = await repos.groups.byName(name);
  if (!group) throw new Usage(`no group named '${name}' (see: postmodem group list)`);
  return group;
}

async function nodeWithId(repos: Repositories, raw: string | undefined): Promise<Node> {
  const node = raw && /^\d+$/.test(raw) ? await repos.nodes.get(Number(raw)) : undefined;
  if (!node) throw new Usage(`no forum or category with id '${raw ?? ""}' (see: postmodem forum list)`);
  return node;
}

const GROUP_KINDS: GroupKind[] = ["open", "closed", "hidden"];
const NODE_KINDS: NodeKind[] = ["category", "forum", "link"];

export const GROUP_HELP = `  group list | members <group>
  group create <name> [--kind open|closed|hidden] [--description <text>]
  group add <group> <user> [--moderator] | remove <group> <user>
                manage user groups (phpBB2 group types; hidden groups aren't listed)`;

export function groupCommand(sub: string | undefined, args: string[]): Promise<number> {
  const { flags, rest } = parseArgs(args, ["moderator"]);
  return withRepos(async (repos) => {
    switch (sub) {
      case "list": {
        for (const g of await repos.groups.all()) {
          const members = await repos.groups.members(g.id);
          console.log(`${g.id}\t${g.name}\t${g.kind}\t${members.filter((m) => !m.pending).length} members`);
        }
        return 0;
      }
      case "members": {
        const group = await groupNamed(repos, rest[0]);
        const members = await repos.groups.members(group.id);
        const users = await repos.users.getMany(members.map((m) => m.userId));
        for (const m of members) {
          const tags = [m.role === "moderator" && "moderator", m.pending && "pending"].filter(Boolean);
          console.log(
            `${users.get(m.userId)?.username ?? `#${m.userId}`}${tags.length ? ` (${tags.join(", ")})` : ""}`,
          );
        }
        return 0;
      }
      case "create": {
        const name = rest.join(" ").trim();
        const kind = (flags.kind ?? "closed") as GroupKind;
        if (!name) throw new Usage("usage: postmodem group create <name> [--kind open|closed|hidden]");
        if (!GROUP_KINDS.includes(kind)) throw new Usage(`--kind must be one of ${GROUP_KINDS.join(", ")}`);
        if (await repos.groups.byName(name)) throw new Usage(`a group named '${name}' already exists`);
        const group = await repos.groups.create({ name, kind, description: flags.description ?? "" });
        await audit(repos, "group.created", "group", group.id, { name, kind });
        console.log(`created group ${group.id} '${group.name}' (${kind})`);
        return 0;
      }
      case "add":
      case "remove": {
        const group = await groupNamed(repos, rest[0]);
        const user = await userNamed(repos, rest[1]);
        if (sub === "add") {
          const role = flags.moderator ? "moderator" : "member";
          await repos.groups.addMember({ groupId: group.id, userId: user.id, role, pending: false });
          await audit(repos, "group.member_added", "group", group.id, { userId: user.id, role });
          console.log(`${user.username} is now a ${role} of '${group.name}'`);
        } else {
          await repos.groups.removeMember(group.id, user.id);
          await audit(repos, "group.member_removed", "group", group.id, { userId: user.id });
          console.log(`${user.username} is no longer in '${group.name}'`);
        }
        return 0;
      }
    }
    throw new Usage(`usage:\n${GROUP_HELP}`);
  });
}

export const FORUM_HELP = `  forum list
  forum create <title> [--kind forum|category|link] [--parent <id>] [--description <text>]
               [--url <link target>] [--position <n>]
  forum update <id> [--title <t>] [--description <d>] [--locked true|false] [--position <n>]
  forum move <id> --parent <id|top> [--position <n>]
  forum recount [<id>]
                manage the forum tree (ids as shown by forum list); recount fixes stale
                topic/post counters for one forum or all of them`;

export function forumCommand(sub: string | undefined, args: string[]): Promise<number> {
  const { flags, rest } = parseArgs(args);
  const position = () => {
    if (flags.position === undefined) return undefined;
    if (!/^\d+$/.test(flags.position)) throw new Usage("--position must be a whole number");
    return Number(flags.position);
  };
  return withRepos(async (repos) => {
    switch (sub) {
      case "list": {
        for (const n of await repos.nodes.tree()) {
          const indent = "  ".repeat(n.depth);
          const counts = n.kind === "forum" ? `  ${n.topicCount} topics, ${n.postCount} posts` : "";
          const tags = [n.kind !== "forum" && n.kind, n.locked && "locked"].filter(Boolean);
          console.log(
            `${String(n.id).padStart(5)}  ${indent}${n.title}${tags.length ? ` [${tags.join(", ")}]` : ""}${counts}`,
          );
        }
        return 0;
      }
      case "create": {
        const title = rest.join(" ").trim();
        const kind = (flags.kind ?? "forum") as NodeKind;
        if (!title) throw new Usage(`usage:\n${FORUM_HELP}`);
        if (!NODE_KINDS.includes(kind)) throw new Usage(`--kind must be one of ${NODE_KINDS.join(", ")}`);
        if (kind === "link" && !flags.url) throw new Usage("a link needs --url");
        const parent = flags.parent ? await nodeWithId(repos, flags.parent) : null;
        if (parent?.kind === "link") throw new Usage("a link can't contain anything");
        const node = await repos.nodes.create({
          parentId: parent?.id ?? null,
          kind,
          title,
          description: flags.description ?? "",
          linkUrl: kind === "link" ? flags.url : null,
          position: position(),
        });
        await audit(repos, "node.created", "node", node.id, { title, kind, parentId: node.parentId });
        console.log(`created ${kind} ${node.id} '${node.title}'${parent ? ` in '${parent.title}'` : ""}`);
        return 0;
      }
      case "update": {
        const node = await nodeWithId(repos, rest[0]);
        const patch: Parameters<Repositories["nodes"]["update"]>[1] = {};
        if (flags.title !== undefined) patch.title = flags.title;
        if (flags.description !== undefined) patch.description = flags.description;
        if (flags.locked !== undefined) {
          if (!["true", "false"].includes(flags.locked)) throw new Usage("--locked must be true or false");
          patch.locked = flags.locked === "true";
        }
        if (flags.position !== undefined) patch.position = position();
        if (!Object.keys(patch).length) throw new Usage(`nothing to change\n${FORUM_HELP}`);
        const updated = await repos.nodes.update(node.id, patch);
        await audit(repos, "node.updated", "node", node.id, patch);
        console.log(`updated ${updated.kind} ${updated.id} '${updated.title}'`);
        return 0;
      }
      case "move": {
        const node = await nodeWithId(repos, rest[0]);
        if (!flags.parent) throw new Usage("usage: postmodem forum move <id> --parent <id|top>");
        const parent = flags.parent === "top" ? null : await nodeWithId(repos, flags.parent);
        if (parent?.kind === "link") throw new Usage("a link can't contain anything");
        try {
          await repos.nodes.move(node.id, parent?.id ?? null, position());
        } catch (e) {
          throw new Usage((e as Error).message);
        }
        await audit(repos, "node.moved", "node", node.id, { from: node.parentId, to: parent?.id ?? null });
        console.log(`moved '${node.title}' ${parent ? `into '${parent.title}'` : "to the top level"}`);
        return 0;
      }
      case "recount": {
        const nodes = rest[0] ? [await nodeWithId(repos, rest[0])] : await repos.nodes.tree();
        for (const n of nodes) {
          if (n.kind === "link") continue;
          const fresh = await repos.nodes.recount(n.id);
          if (fresh.topicCount !== n.topicCount || fresh.postCount !== n.postCount)
            console.log(
              `${n.id} '${n.title}': ${n.topicCount}→${fresh.topicCount} topics, ${n.postCount}→${fresh.postCount} posts`,
            );
        }
        console.log(`recounted ${nodes.length} node(s)`);
        return 0;
      }
    }
    throw new Usage(`usage:\n${FORUM_HELP}`);
  });
}

export const USER_EXPIRE_HELP = `  user expire-legacy-passwords --inactive-months <n> [--dry-run]
                delete imported phpBB2/phpass password hashes of accounts that haven't
                signed in for n months (or ever); they sign in again via a password reset`;

/** M1 risk table: unsalted MD5 hashes shouldn't sit in the database for years. */
export function expireLegacyPasswords(args: string[]): Promise<number> {
  const { flags } = parseArgs(args, ["dry-run"]);
  return withRepos(async (repos) => {
    const months = Number(flags["inactive-months"]);
    if (!Number.isInteger(months) || months < 1) throw new Usage(`usage:\n${USER_EXPIRE_HELP}`);
    const before = Date.now() - months * 30 * DAY;
    const stale = await repos.credentials.legacyUnusedSince(before);
    const bySchemes = Object.entries(Object.groupBy(stale, (s) => s.scheme))
      .map(([scheme, rows]) => `${rows!.length} ${scheme}`)
      .join(", ");
    if (flags["dry-run"]) {
      console.log(`would expire ${stale.length} legacy password(s)${bySchemes ? ` (${bySchemes})` : ""}`);
      return 0;
    }
    await repos.transaction(async (r) => {
      for (const s of stale) await r.credentials.remove(s.userId);
      await r.audit.append({
        actorId: null,
        action: "credentials.legacy_expired",
        targetType: "board",
        targetId: "",
        details: { count: stale.length, inactiveMonths: months },
      });
    });
    console.log(`expired ${stale.length} legacy password(s)${bySchemes ? ` (${bySchemes})` : ""}`);
    return 0;
  });
}

export const BAN_HELP = `  ban list
  ban user <name> | ip <pattern> | email <pattern> [--reason <text>] [--days <n>]
  ban remove <id>
                phpBB2's banlist: * wildcards (192.168.*, *@spam.example); a banned
                member is signed out everywhere; --days makes the ban expire`;

export function banCommand(sub: string | undefined, args: string[]): Promise<number> {
  const { flags, rest } = parseArgs(args);
  return withRepos(async (repos) => {
    const now = Date.now();
    switch (sub) {
      case "list": {
        const bans = await repos.bans.active(now);
        const users = await repos.users.getMany(
          bans.filter((b) => b.kind === "user").map((b) => Number(b.value)),
        );
        for (const b of bans) {
          const who = b.kind === "user" ? (users.get(Number(b.value))?.username ?? `#${b.value}`) : b.value;
          const until = b.expiresAt ? ` until ${new Date(b.expiresAt).toISOString().slice(0, 10)}` : "";
          console.log(`${b.id}\t${b.kind}\t${who}${until}${b.reason ? `\t${b.reason}` : ""}`);
        }
        if (!bans.length) console.log("no active bans");
        return 0;
      }
      case "user":
      case "ip":
      case "email": {
        const reason = (flags.reason ?? "").slice(0, 500);
        const days = flags.days === undefined ? null : Number(flags.days);
        if (days !== null && (!Number.isInteger(days) || days < 1))
          throw new Usage("--days must be a whole number of days");
        const expiresAt = days === null ? null : now + days * DAY;
        if (sub === "user") {
          const user = await userNamed(repos, rest[0]);
          const ban = await banUser(repos, null, user.id, { reason, expiresAt });
          if (!ban) throw new Usage(`can't ban '${user.username}'`);
          console.log(`banned ${user.username} (ban ${ban.id})`);
          return 0;
        }
        const value = (rest[0] ?? "").trim();
        const problem = banProblem(sub, value);
        if (problem) throw new Usage(`not a valid ${sub} pattern: '${value}'`);
        const ban = await repos.bans.create({ kind: sub, value, reason, createdBy: null, expiresAt });
        await audit(repos, "ban.created", "ban", ban.id, { kind: sub, value, reason });
        console.log(`banned ${sub} ${value} (ban ${ban.id})`);
        return 0;
      }
      case "remove": {
        if (!rest[0] || !/^\d+$/.test(rest[0])) throw new Usage("usage: postmodem ban remove <id>");
        await repos.bans.remove(Number(rest[0]));
        await audit(repos, "ban.removed", "ban", Number(rest[0]));
        console.log(`removed ban ${rest[0]}; running servers apply it within 15 s`);
        return 0;
      }
    }
    throw new Usage(`usage:\n${BAN_HELP}`);
  });
}

export const EXT_HELP = `  ext list | enable <id> | disable <id>
                installed extensions (packages and themes) and which are on; packages
                follow POSTMODEM_PROFILE until the first change; running servers apply a
                change within a few seconds
  ext pack <dir>... [--out <dir>]
                checks each bundle directory as a board would and writes <id>.pmext
                (default: the current directory); needs no board`;

export const PACKAGES_HELP = `  packages list | enable <key> | disable <key>
                deprecated: the same as \`ext\`, limited to packages; will be removed`;

/**
 * One word for an extension's state: on, off, or enabled but unusable on this server because
 * its files are missing, changed since it was enabled, or fail a check.
 */
function extensionState(entry: { on: boolean; enabled: boolean; missing: boolean; changed: boolean }) {
  if (entry.on) return "on";
  if (!entry.enabled) return "off";
  return entry.missing ? "missing" : entry.changed ? "changed" : "invalid";
}

/** `postmodem ext`: lists and switches extensions of the given kinds (every kind by default). */
export async function extCommand(
  sub: string | undefined,
  args: string[],
  kinds: ExtensionKind[] = ["package", "theme"],
): Promise<number> {
  if (sub === "pack" && kinds.includes("theme")) return packCommand(args);
  const ctx = await createContext({ migrate: true });
  try {
    const entries = listExtensions(ctx).filter((entry) => kinds.includes(entry.kind));
    if (sub === "list") {
      for (const entry of entries)
        console.log(
          `${extensionState(entry).padEnd(7)}  ${entry.key.padEnd(18)} T${entry.tier}  ${entry.kind}  ${entry.source}  ${entry.problem ? `invalid: ${entry.problem.code}${entry.problem.detail && ` (${entry.problem.detail})`}` : entry.description}`,
        );
      console.log(
        `\nprofile: ${ctx.config.profile}${followsProfile(ctx.settings) ? " (the enabled set follows it)" : ""}`,
      );
      return 0;
    }
    const key = args[0];
    if ((sub === "enable" || sub === "disable") && key) {
      const result = entries.some((entry) => entry.key === key)
        ? await switchExtension(ctx, key, sub === "enable", null)
        : "unknown";
      if (result !== "ok") {
        console.error(
          result === "locked"
            ? `'${key}' is locked and stays on (see: postmodem ext list)`
            : result === "unavailable"
              ? `'${key}' is missing here or invalid and can't be enabled (see: postmodem ext list)`
              : `no ${kinds.length === 1 ? kinds[0] : "extension"} '${key}' (see: postmodem ext list)`,
        );
        return 2;
      }
      console.log(`${key} ${sub}d`);
      return 0;
    }
    console.error(`usage:\n${EXT_HELP}`);
    return 2;
  } finally {
    await ctx.db.close();
  }
}

/**
 * `postmodem ext pack`: bundle directories to `.pmext` files (CONTAINERS.md §5.4). Reads no
 * config and opens no database, so CI and authors run it from a checkout. Nothing is written
 * unless every bundle passes.
 */
function packCommand(args: string[]): number {
  const { flags, rest } = parseArgs(args);
  if (!rest.length || flags.out === "") {
    console.error(`usage:\n${EXT_HELP}`);
    return 2;
  }
  const results = rest.map((dir) => ({ dir, ...packExtension(dir) }));
  const failed = results.filter(({ problem }) => problem);
  for (const { dir, problem } of failed)
    console.error(`${dir}: ${problem!.code}${problem!.detail ? ` (${problem!.detail})` : ""}`);
  if (failed.length) return 1;
  const out = flags.out ?? ".";
  mkdirSync(out, { recursive: true });
  for (const { packed } of results) {
    writeFileSync(join(out, `${packed!.id}.pmext`), packed!.bytes);
    console.log(`${packed!.id}.pmext  ${packed!.version}  ${packed!.digest}`);
  }
  return 0;
}

/** `postmodem packages`: deprecated alias of `postmodem ext`, for packages only. */
export function packagesCommand(sub: string | undefined, args: string[]): Promise<number> {
  console.error("`postmodem packages` is deprecated and will be removed; use `postmodem ext`");
  return extCommand(sub, args, ["package"]);
}

export const INVITE_HELP = `  invite create [--uses <n>] [--days <n>] [--note <text>] | list | revoke <id>
                invite links for invite-only registration (core.registration.inviteOnly);
                the code is shown once, only its hash is stored`;

export function inviteCommand(sub: string | undefined, args: string[]): Promise<number> {
  const { flags, rest } = parseArgs(args);
  return withRepos(async (repos, ctx) => {
    const now = Date.now();
    switch (sub) {
      case "create": {
        const uses = flags.uses === undefined ? 1 : Number(flags.uses);
        const days = flags.days === undefined ? 14 : Number(flags.days);
        if (!Number.isInteger(uses) || uses < 1 || uses > 10_000) throw new Usage("--uses must be 1–10000");
        if (!Number.isInteger(days) || days < 1 || days > 365) throw new Usage("--days must be 1–365");
        const code = randomBytes(18).toString("base64url");
        const invite = await repos.invites.create({
          codeHash: createHash("sha256").update(code).digest("hex"),
          createdBy: null,
          expiresAt: now + days * DAY,
          usesLeft: uses,
          note: (flags.note ?? "").slice(0, 200),
        });
        await audit(repos, "invite.created", "invite", invite.id, { uses, days });
        console.log(`invite ${invite.id}: ${uses} use(s), valid ${days} day(s)`);
        console.log(new URL(`/register?invite=${code}`, ctx.config.publicUrl).href);
        return 0;
      }
      case "list": {
        const all = await repos.invites.list();
        for (const i of all)
          console.log(
            `${i.id}\t${i.usesLeft} left\t${i.expiresAt ? `until ${new Date(i.expiresAt).toISOString().slice(0, 10)}` : "no expiry"}${i.expiresAt && i.expiresAt < now ? " (expired)" : ""}${i.note ? `\t${i.note}` : ""}`,
          );
        if (!all.length) console.log("no invites");
        return 0;
      }
      case "revoke": {
        if (!rest[0] || !/^\d+$/.test(rest[0])) throw new Usage("usage: postmodem invite revoke <id>");
        await repos.invites.remove(Number(rest[0]));
        await audit(repos, "invite.revoked", "invite", Number(rest[0]));
        console.log(`revoked invite ${rest[0]}`);
        return 0;
      }
    }
    throw new Usage(`usage:\n${INVITE_HELP}`);
  });
}
