// SPDX-License-Identifier: AGPL-3.0-or-later
// Parser for Postmodem's BBCode dialect ("bbcode-phpbb2": phpBB2's tags plus Przemo's,
// without uids). Produces an AST; never throws. Tags that aren't closed properly turn back
// into the literal text the author typed, exactly as phpBB2 left unmatched tags alone.

export type Node =
  | { type: "text"; value: string }
  | { type: "tag"; name: TagName; arg: string | null; children: Node[] };

export const TAGS = {
  b: "inline",
  i: "inline",
  u: "inline",
  color: "inline",
  size: "inline",
  url: "inline",
  email: "raw",
  img: "raw",
  code: "raw",
  quote: "block",
  list: "block",
  "*": "item",
  center: "block",
  fade: "inline",
  glow: "inline",
  shadow: "inline",
  scroll: "block",
  hide: "block",
  you: "void",
} as const;
export type TagName = keyof typeof TAGS;
const isTag = (s: string): s is TagName => Object.hasOwn(TAGS, s);

const MAX_DEPTH = 24; // deeper nesting is rendered as text (defence against pathological input)

interface Frame {
  name: TagName | "#root";
  arg: string | null;
  start: number;
  raw: string; // the opening tag as typed, for degrading to text
  children: Node[];
}

// An argument runs up to the first "]" or line break. Quotes in it are ordinary characters
// here (unquote() strips a surrounding pair). An earlier `(?:"…"|[^\]\n])*` matched the same
// strings, but its alternatives overlapped on '"': an unclosed tag full of quotes backtracked
// exponentially, and one post could stall the server (CodeQL js/redos).
const TAG_RE = /\[(\/?)(\*|[a-z]+)(?:=([^\]\n]*))?\]/gi;

function pushText(into: Node[], value: string) {
  if (!value) return;
  const last = into[into.length - 1];
  if (last?.type === "text") last.value += value;
  else into.push({ type: "text", value });
}

function unquote(arg: string | undefined): string | null {
  if (arg === undefined) return null;
  const a = arg.trim();
  return a.length >= 2 && a.startsWith('"') && a.endsWith('"') ? a.slice(1, -1) : a;
}

export function parse(source: string): Node[] {
  return parseSource(source.replace(/\r\n?/g, "\n"));
}

/** Remove parsed hide blocks while retaining the original markup around them. */
export function stripHidden(source: string): string {
  const text = source.replace(/\r\n?/g, "\n");
  const spans: Array<{ start: number; end: number }> = [];
  parseSource(text, (start, end) => spans.push({ start, end }));
  if (!spans.length) return source;

  const visible: string[] = [];
  let cursor = 0;
  for (const { start, end } of spans.sort((a, b) => a.start - b.start)) {
    if (start >= cursor) visible.push(text.slice(cursor, start));
    cursor = Math.max(cursor, end);
  }
  visible.push(text.slice(cursor));
  return visible.join("");
}

/**
 * Changes the text between the tags of a post's source, and the name in [quote="…"], leaving
 * the tags themselves alone: quoting a post applies the word censor this way (phpBB2 did too).
 */
export function mapSourceText(source: string, change: (text: string) => string): string {
  const quoted = (raw: string) =>
    raw.replace(
      /^(\[quote=)([^\]\n]*)\]$/i,
      (_, open: string, name: string) => `${open}${change(name).replace(/[\]\n]/g, "")}]`,
    );
  let out = "";
  let pos = 0;
  for (const m of source.matchAll(TAG_RE)) {
    // Anything else in brackets is text to the parser, so it is text here.
    if (!isTag(m[2]!.toLowerCase())) continue;
    out += change(source.slice(pos, m.index)) + quoted(m[0]);
    pos = m.index + m[0].length;
  }
  return out + change(source.slice(pos));
}

function parseSource(text: string, onHide?: (start: number, end: number) => void): Node[] {
  const root: Frame = { name: "#root", arg: null, start: 0, raw: "", children: [] };
  const stack: Frame[] = [root];
  const top = () => stack[stack.length - 1]!;

  /** Close frames down to (and including) index i; frames above i were never closed → text. */
  const closeTo = (i: number, keepLast: boolean) => {
    while (stack.length - 1 > i) {
      const open = stack.pop()!;
      // List items close implicitly with their list; anything else left open was never closed.
      if (open.name === "*")
        top().children.push({ type: "tag", name: "*", arg: null, children: open.children });
      else degrade(open);
    }
    const frame = stack.pop()!;
    if (keepLast)
      top().children.push({
        type: "tag",
        name: frame.name as TagName,
        arg: frame.arg,
        children: frame.children,
      });
    else degrade(frame);
  };
  /** An unclosed tag: its opening text comes back, its children stay. */
  const degrade = (frame: Frame) => {
    const into = top().children;
    pushText(into, frame.raw);
    for (const child of frame.children) {
      if (child.type === "text") pushText(into, child.value);
      else into.push(child);
    }
  };

  let pos = 0;
  TAG_RE.lastIndex = 0;
  for (let m = TAG_RE.exec(text); m; m = TAG_RE.exec(text)) {
    const [raw, slash, rawName, rawArg] = m;
    const name = rawName!.toLowerCase();
    const current = top();

    // Inside raw tags (code, img, email) only the matching close tag is special.
    if (current.name !== "#root" && TAGS[current.name] === "raw") {
      if (slash && name === current.name) {
        pushText(current.children, text.slice(pos, m.index));
        pos = m.index + raw.length;
        closeTo(stack.length - 1, true);
      }
      continue;
    }

    pushText(current.children, text.slice(pos, m.index));
    pos = m.index + raw.length;

    if (!isTag(name)) {
      pushText(current.children, raw);
      continue;
    }
    if (slash) {
      // [*] items close implicitly; a stray [/*] is text.
      const target = name === "*" ? -1 : stack.findLastIndex((f) => f.name === name);
      if (target > 0) {
        if (name === "hide") onHide?.(stack[target]!.start, pos);
        // Close any open list item on the way to its list.
        closeTo(target, true);
      } else pushText(current.children, raw);
      continue;
    }
    if (name === "you") {
      current.children.push({ type: "tag", name, arg: null, children: [] });
      continue;
    }
    if (name === "*") {
      const listIndex = stack.findLastIndex((f) => f.name === "list");
      if (listIndex < 1) {
        pushText(current.children, raw);
        continue;
      }
      // A new item ends the previous one.
      if (top().name === "*") closeTo(stack.length - 1, true);
      else if (stack.length - 1 > listIndex) {
        pushText(current.children, raw);
        continue;
      }
    }
    if (stack.length > MAX_DEPTH) {
      pushText(current.children, raw);
      continue;
    }
    stack.push({ name, arg: unquote(rawArg), start: m.index, raw, children: [] });
  }
  pushText(top().children, text.slice(pos));
  // Close open list items at the end of their list; everything else left open degrades.
  while (stack.length > 1) {
    const frame = top();
    if (frame.name === "*") closeTo(stack.length - 1, true);
    else closeTo(stack.length - 1, false);
  }
  return root.children;
}
