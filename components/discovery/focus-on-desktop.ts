// Focus a field when it appears, but only where there is a mouse and keyboard.
// On a phone or tablet, focusing a text box throws the on-screen keyboard up
// over the question before anyone has even read it, so there we leave it alone
// and let people tap the box themselves. Module-level so the callback ref keeps
// the same identity across renders (React would otherwise refocus every render).
export function focusOnDesktop(el: HTMLElement | null) {
  if (!el || typeof window === "undefined") return;
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  el.focus({ preventScroll: true });
}
