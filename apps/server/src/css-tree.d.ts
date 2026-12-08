// SPDX-License-Identifier: AGPL-3.0-or-later
// Types for the css-tree entry points theme-css.ts imports. They leave out the lexer and its
// CSS syntax data, which the parser, generator and walker don't need.
declare module "css-tree/parser" {
  import { parse } from "css-tree";
  export default parse;
}
declare module "css-tree/generator" {
  import { generate } from "css-tree";
  export default generate;
}
declare module "css-tree/walker" {
  import { walk } from "css-tree";
  export default walk;
}
