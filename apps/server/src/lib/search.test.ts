// SPDX-License-Identifier: AGPL-3.0-or-later
// Search addresses (#143): what is accepted, and that a page's links lead back to it.
import { describe, expect, it } from "vitest";
import {
  parseSearch,
  SEARCH_DAYS,
  SEARCH_SORTS,
  type SearchForm,
  searchHref,
  shortcutHref,
} from "./search.ts";

const parse = (query: string) => parseSearch(new URLSearchParams(query));
const DEFAULTS: SearchForm = {
  keywords: "",
  author: "",
  forum: 0,
  match: "all",
  show: "posts",
  days: 0,
  sort: 0,
  order: "desc",
};

describe("search addresses", () => {
  it("read phpBB2's parameters", () => {
    expect(
      parse(
        "search_keywords=stara+gra&search_author=+Ola+&search_forum=7&search_terms=any&show_results=topics&search_time=30&sort_by=3&sort_dir=ASC",
      ).form,
    ).toEqual({
      keywords: "stara gra",
      author: "Ola",
      forum: 7,
      match: "any",
      show: "topics",
      days: 30,
      sort: 3,
      order: "asc",
    });
    expect(parse("").form).toEqual(DEFAULTS);
    // -1 was phpBB2's "all forums"; sid and what we don't know are ignored.
    expect(parse("search_forum=-1&sid=0123456789abcdef&search_fields=all&return_chars=200")).toEqual({
      form: DEFAULTS,
      shortcut: null,
      lastVisit: false,
      expired: false,
    });
  });

  it("fall back to the default for anything else", () => {
    const junk = [
      "",
      " ",
      "1e9",
      "NaN",
      "-1",
      "1.5",
      "0x1",
      "1;drop table posts",
      "1 or 1=1",
      "ANY",
      "asc",
      "9".repeat(400),
    ];
    for (const value of junk) {
      const v = encodeURIComponent(value);
      expect(
        parse(
          `search_forum=${v}&search_terms=${v}&show_results=${v}&search_time=${v}&sort_by=${v}&sort_dir=${v}`,
        ).form,
        value,
      ).toEqual(DEFAULTS);
    }
    for (const name of ["__proto__", "constructor", "toString"])
      expect(parse(`search_terms=${name}&sort_by=${name}&search_id=${name}`)).toMatchObject({
        form: DEFAULTS,
        shortcut: null,
        expired: true,
      });
    // The first of a repeated parameter counts.
    expect(parse("sort_by=2&sort_by=4&search_id=unanswered&search_id=1")).toMatchObject({
      form: { sort: 2 },
      shortcut: "unanswered",
    });
    expect(parse(`search_keywords=${"a".repeat(500)}`).form.keywords).toHaveLength(200);
  });

  it("tell shortcuts from old saved searches", () => {
    for (const id of ["newposts", "egosearch", "unanswered"])
      expect(parse(`search_id=${id}`)).toMatchObject({ shortcut: id, lastVisit: false, expired: false });
    expect(parse("search_id=lastvisit")).toMatchObject({ shortcut: null, lastVisit: true, expired: false });
    expect(parse("search_id=1903474214&start=15")).toMatchObject({ shortcut: null, expired: true });
    expect(parse("search_id=")).toMatchObject({ shortcut: null, expired: false });
  });

  it("go round: a link leads back to the same search", () => {
    for (const match of ["all", "any"] as const)
      for (const show of ["posts", "topics"] as const)
        for (const order of ["desc", "asc"] as const)
          for (const days of SEARCH_DAYS)
            for (const sort of SEARCH_SORTS) {
              const form = {
                keywords: 'a&b="ż" #%',
                author: "Łukasz Żółć",
                forum: 4,
                match,
                show,
                order,
                days,
                sort,
              };
              const url = new URL(searchHref(form, 50), "http://board");
              expect(parseSearch(url.searchParams).form).toEqual(form);
              expect(url.searchParams.get("start")).toBe("50");
            }
  });

  it("stay as they were for a plain search", () => {
    const form = { ...DEFAULTS, keywords: "gra", author: "Ola", forum: 4 };
    expect(searchHref(form, 25)).toBe(
      "/search.php?search_keywords=gra&search_author=Ola&search_forum=4&start=25",
    );
    expect(searchHref({ ...form, forum: 0 })).toBe("/search.php?search_keywords=gra&search_author=Ola");
    expect(shortcutHref("newposts")).toBe("/search.php?search_id=newposts");
    expect(shortcutHref("unanswered", 25)).toBe("/search.php?search_id=unanswered&start=25");
  });
});
