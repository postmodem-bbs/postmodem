// SPDX-License-Identifier: AGPL-3.0-or-later
// One Tab stop for a toolbar's buttons, arrow keys between them (the WAI-ARIA toolbar pattern),
// so the way from the text to "Post" stays short.

/** Attach to a `role="toolbar"` element: `{@attach roving}`. */
export function roving(bar: HTMLElement) {
  const buttons = () => [...bar.querySelectorAll("button")];
  let current: HTMLButtonElement | undefined;
  const reach = (button: HTMLButtonElement | undefined) => {
    current = button;
    for (const b of buttons()) b.tabIndex = b === button ? 0 : -1;
  };
  const refresh = () => reach(current && bar.contains(current) ? current : buttons()[0]);
  refresh();
  // Buttons come and go ("More smilies").
  const changes = new MutationObserver(refresh);
  changes.observe(bar, { childList: true, subtree: true });

  const listening = new AbortController();
  const { signal } = listening;
  bar.addEventListener(
    "focusin",
    (e) => {
      if (e.target instanceof HTMLButtonElement) reach(e.target);
    },
    { signal },
  );
  bar.addEventListener(
    "keydown",
    (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const all = buttons();
      const at = all.indexOf(e.target as HTMLButtonElement);
      if (at === -1) return;
      const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: all.length - 1 }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      all[(next + all.length) % all.length]!.focus();
    },
    { signal },
  );
  return () => {
    changes.disconnect();
    listening.abort();
  };
}
