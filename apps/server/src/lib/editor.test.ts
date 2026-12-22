// SPDX-License-Identifier: AGPL-3.0-or-later
import { colorClass, renderHtml, sizeClass } from "@postmodem/markup";
import { describe, expect, it } from "vitest";
import { COLORS, listed, SIZES, wrapped } from "./editor.ts";

describe("the editor's buttons", () => {
  it("wrap the selection and keep it selected", () => {
    const bold = wrapped("text", "b");
    expect(bold.text).toBe("[b]text[/b]");
    expect(bold.text.slice(bold.start, bold.end)).toBe("text");
    const red = wrapped("text", "color", "red");
    expect(red.text).toBe("[color=red]text[/color]");
    expect(red.text.slice(red.start, red.end)).toBe("text");
  });

  it("make an item of every selected line", () => {
    expect(listed("one\n\ntwo\n").text).toBe("[list]\n[*]one\n[*]two\n[/list]");
    expect(listed("one", "1").text).toBe("[list=1]\n[*]one\n[/list]");
    const empty = listed("");
    expect(empty.text).toBe("[list]\n[*]\n[/list]");
    expect(empty.text.slice(0, empty.start)).toBe("[list]\n[*]");
  });

  it("write only what the renderer shows", () => {
    for (const c of COLORS) expect(colorClass(c), c).toBe(c);
    expect(SIZES.map((s) => sizeClass(String(s)))).toEqual(["xs", "s", "m", "l", "xl"]);
    expect(renderHtml(listed("one\ntwo", "1").text, { smilies: [] })).toContain("<li>two</li>");
  });
});
