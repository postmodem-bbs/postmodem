// SPDX-License-Identifier: AGPL-3.0-or-later
// Pages work before their script has loaded (DESIGN.md §4), so on a slow connection people are
// typing by the time it starts. Svelte then sets every field it renders to the value the server
// sent, which erased what they had typed: a whole post, for instance. It also deselects the text
// of the field they are in, so a number typed over a selected 0 was added to it instead.

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

/** Not typed by anyone: hidden values, buttons, and files (which scripts may not set). */
const SKIP = new Set(["hidden", "file", "submit", "button", "reset", "image"]);

/** Puts back what the reader changed in a field, or undefined if it is as the server sent it. */
function restorer(field: Field): (() => void) | undefined {
  if (field instanceof HTMLSelectElement) {
    const { options, selectedIndex } = field;
    // With no option marked, the browser itself selects the first one.
    const sent = Math.max(
      0,
      [...options].findLastIndex((o) => o.defaultSelected),
    );
    return selectedIndex === sent ? undefined : () => (field.selectedIndex = selectedIndex);
  }
  if (field.type === "checkbox" || field.type === "radio") {
    const { checked, defaultChecked } = field as HTMLInputElement;
    return checked === defaultChecked ? undefined : () => ((field as HTMLInputElement).checked = checked);
  }
  const { value } = field;
  const select = document.activeElement === field ? selectionRestorer(field) : undefined;
  if (value === field.defaultValue && !select) return undefined;
  return () => {
    if (field.value !== value) field.value = value;
    // Svelte sets the fields once more in a microtask it has already queued (its
    // remove_input_defaults), so the selection waits for that. No typing can come in between.
    if (select) queueMicrotask(() => document.activeElement === field && select());
  };
}

/** Puts the cursor or the selection back in the field the reader is in. */
function selectionRestorer(field: HTMLInputElement | HTMLTextAreaElement): (() => void) | undefined {
  const { value, selectionStart, selectionEnd, selectionDirection } = field;
  if (selectionStart !== null)
    return () => field.setSelectionRange(selectionStart, selectionEnd, selectionDirection ?? undefined);
  // Number and email fields don't say what is selected. The page's selection does, except in
  // Firefox; only "all of it" (what Tab selects) can be put back.
  return value && document.getSelection()?.toString() === value ? () => field.select() : undefined;
}

/** Call before the page is hydrated; the returned function, called after, puts the changes back. */
export function keepTyped(): () => void {
  const changed = [...document.querySelectorAll<Field>("input, textarea, select")]
    .filter((field) => !SKIP.has(field.type))
    .map(restorer);
  return () => {
    for (const restore of changed) restore?.();
  };
}
