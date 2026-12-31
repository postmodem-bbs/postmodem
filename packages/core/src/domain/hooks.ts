// SPDX-License-Identifier: AGPL-3.0-or-later
// Content hooks (EXTENSION-POINTS.md §3–4, M2b slice 11): how packages take part in the core's
// posting commands without touching their code. The package host collects every enabled
// package's contributions into one ContentHooks object, which the commands receive with
// their rules; with no packages it is empty and the commands behave as before.
//
//   policy ──► before-filters ──► persist ──► in-transaction hooks ──► commit ──► events
//   (EP-5)      (EP-3: change                  (EP-3: packages' own
//               or veto)                       tables, atomically)
import type { Permissions } from "./core-permissions.ts";
import type { Repositories } from "./ports.ts";
import type { Conversation, Id, Millis, Node, Post, Topic, User } from "./types.ts";

/** A refusal a reader can understand: a message id (the package's) and its parameters. */
export interface Refusal {
  package: string;
  code: string;
  params?: Record<string, string | number>;
}

/** EP-5: what a package says about one action. `deny` wins; nothing else can widen the core. */
export type PolicyVote = { deny: Refusal } | "abstain";

export type PolicyAction = "post.edit" | "post.delete";

export interface PolicyQuestion {
  action: PolicyAction;
  perms: Permissions;
  /** The acting member (null: a guest, who can't edit or delete anyway). */
  userId: Id | null;
  node: Node;
  topic: Topic;
  post: Pick<Post, "id" | "authorId" | "createdAt">;
  /** The author's roles, for rules about whose posts are protected (loaded once per page). */
  authorIsAdmin: boolean;
  now: Millis;
}

/** EP-3 before-filter outcome: the (possibly changed) draft, or a veto. */
export type FilterResult<D> = { draft: D } | { veto: Refusal };

export interface EditDraft {
  source: string;
  subject: string;
  title: string | null;
}

/** A private message about to be sent (`pm.send`, ADR 0035). */
export interface MessageDraft {
  subject: string;
  source: string;
}

export interface DeleteContext {
  topic: Topic;
  node: Node;
  /** null: the system itself (scheduled pruning, #145). */
  actor: User | null;
  post?: Post;
}

export interface TrashRedirect {
  nodeId: Id;
  visibility: string;
}

export interface ContentHooks {
  /** EP-3: packages can redirect an authorized content deletion to a private destination. */
  beforeDelete?(event: DeleteContext, tx: Repositories): Promise<TrashRedirect | undefined>;

  /** EP-5 access filters, asked after the core's own grants allowed the action. */
  policy?(q: PolicyQuestion): PolicyVote;
  /** EP-3 before-filters on editing a post. */
  beforeUpdate?(e: {
    post: Post;
    topic: Topic;
    node: Node;
    actor: User;
    draft: EditDraft;
  }): Promise<FilterResult<EditDraft>>;
  /**
   * EP-3 before-filter on `pm.send`: `conversation` is null for a new one. A changed subject
   * counts only there; a reply has its conversation's.
   */
  beforeMessage?(e: {
    sender: User;
    recipient: User;
    conversation: Conversation | null;
    draft: MessageDraft;
  }): Promise<FilterResult<MessageDraft>>;
  /**
   * EP-3 in-transaction hooks: run in the command's transaction with repositories bound to it
   * (`tx.raw` for the package's own tables). They can't veto; throwing aborts the command.
   */
  postUpdated?(
    e: { before: Post; after: Post; topic: Topic; actor: User; now: Millis },
    tx: Repositories,
  ): Promise<void>;
}

export const NO_HOOKS: ContentHooks = {};

/** The first package that denies, if any (EXTENSION-POINTS §4: deny wins). */
export function firstDenial(
  voters: { key: string; vote: (q: PolicyQuestion) => PolicyVote }[],
  q: PolicyQuestion,
): Refusal | null {
  for (const v of voters) {
    const vote = v.vote(q);
    if (vote !== "abstain") return vote.deny;
  }
  return null;
}

/**
 * Members who administer the whole board (the core:admin role, granted board-wide to them
 * or to an approved group they're in). Access filters use it to protect admins' posts.
 */
export async function boardAdmins(repos: Repositories): Promise<Set<Id>> {
  const [roles, grants] = await Promise.all([repos.roles.all(), repos.grants.all()]);
  const adminRoles = new Set(roles.filter((r) => r.key === "core:admin").map((r) => r.id));
  const out = new Set<Id>();
  for (const g of grants) {
    if (!adminRoles.has(g.roleId) || g.nodeId !== null) continue;
    if (g.subject.type === "user") out.add(g.subject.id);
    else if (g.subject.type === "group")
      for (const m of await repos.groups.members(g.subject.id)) if (!m.pending) out.add(m.userId);
  }
  return out;
}

/** Asks the packages' access filters about one action (null: nobody objects). */
export function packageDenial(
  hooks: ContentHooks | undefined,
  q: Omit<PolicyQuestion, "authorIsAdmin">,
  admins: Set<Id>,
): Refusal | null {
  if (!hooks?.policy) return null;
  const vote = hooks.policy({ ...q, authorIsAdmin: q.post.authorId !== null && admins.has(q.post.authorId) });
  return vote === "abstain" ? null : vote.deny;
}
