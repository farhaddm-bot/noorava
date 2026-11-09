/**
 * Small server-side DOM helpers for admin pages (no dependencies).
 */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function delegate(
  root: Element,
  selector: string,
  event: string,
  handler: (target: Element, e: Event) => void,
): void {
  root.addEventListener(event, (e) => {
    const target = (e.target as Element).closest(selector);
    if (target && root.contains(target)) handler(target, e);
  });
}
