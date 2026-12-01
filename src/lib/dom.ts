export function requireElement<T extends HTMLElement = HTMLElement>(
  selector: string,
  root: ParentNode = document,
) {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`要素が見つかりません: ${selector}`);
  return element;
}

export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

let kiboIcons: Map<string | undefined, HTMLTemplateElement> | undefined;

export function cloneKiboIcon(name: string) {
  kiboIcons ??= new Map(
    Array.from(
      document.querySelectorAll<HTMLTemplateElement>("template[data-icon]"),
      (icon) => [icon.dataset.icon, icon],
    ),
  );
  return kiboIcons.get(name)?.content.cloneNode(true);
}
