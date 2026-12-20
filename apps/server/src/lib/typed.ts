// SPDX-License-Identifier: AGPL-3.0-or-later
// Pages work before their script has loaded (DESIGN.md §4), so on a slow connection people are
// typing by the time it starts. Svelte then sets every field it renders to the value the server
// sent, which erased what they had typed: a whole post, for instance.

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
  const { value, selectionStart, selectionEnd } = field;
  if (value === field.defaultValue) return undefined;
  return () => {
    if (field.value === value) return;
    field.value = value;
    // Null for the types without a text cursor, such as number and email.
    if (selectionStart !== null && document.activeElement === field)
      field.setSelectionRange(selectionStart, selectionEnd);
  };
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
