export interface AtomRule {
  readonly selector: string;
  readonly classes: readonly string[];
}

export interface AtomMount {
  refresh(): void;
  destroy(): void;
}

export function mountAtoms(root: Document | HTMLElement, rules: readonly AtomRule[]): AtomMount {
  const doc = "defaultView" in root ? root : root.ownerDocument;
  const view = doc.defaultView;
  if (view === null) return { refresh() {}, destroy() {} };
  const apply = (element: Element, rule: AtomRule): void => {
    for (const name of rule.classes) if (!element.classList.contains(name)) element.classList.add(name);
  };
  const scan = (node: Document | Element): void => {
    for (const rule of rules) {
      if (node instanceof view.Element && node.matches(rule.selector)) apply(node, rule);
      for (const element of node.querySelectorAll(rule.selector)) apply(element, rule);
    }
  };
  scan(root);
  const observer = new view.MutationObserver(mutations => {
    for (const mutation of mutations) {
      if (mutation.type === "attributes" && mutation.target instanceof view.Element) scan(mutation.target);
      for (const node of mutation.addedNodes) if (node instanceof view.Element) scan(node);
    }
  });
  observer.observe(root, { childList: true, subtree: true, attributes: true,
    attributeFilter: ["class", "data-state", "data-tone", "aria-selected", "aria-checked", "disabled", "hidden"] });
  return { refresh: () => scan(root), destroy: () => observer.disconnect() };
}
