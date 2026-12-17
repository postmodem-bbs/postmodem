// SPDX-License-Identifier: AGPL-3.0-or-later
// Who may write, and to which topic: the checks posting.ts and polls.ts share. Their own module
// so that neither imports the other (the dependency rules refuse cycles).

import type { Permissions } from "./core-permissions.ts";
import type { Repositories } from "./ports.ts";
import type { Id, User } from "./types.ts";

/** A title as stored: control characters become spaces, runs of space one, trimmed. */
export function cleanTitle(raw: string): string {
  const visible = [...raw]
    .map((ch) => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? " " : ch))
    .join("");
  return visible.replace(/\s+/g, " ").trim();
}

/** The poster as the rules see them: signed in and an active member. */
export function poster(user: User | null): "sign-in" | "forbidden" | null {
  if (!user) return "sign-in";
  return user.status === "active" ? null : "forbidden";
}

/** A public topic and its forum, readable by the viewer. */
export async function readableTopic(repos: Repositories, perms: Permissions, topicId: Id) {
  const topic = await repos.topics.get(topicId);
  if (topic?.visibility !== "core:public" || topic.movedToTopicId) return null;
  const node = await repos.nodes.get(topic.nodeId);
  if (!node || !perms.can("node.read", node)) return null;
  return { topic, node };
}
