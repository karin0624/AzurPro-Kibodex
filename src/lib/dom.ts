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

export function closeDialogOnBackdrop(dialog: HTMLDialogElement) {
  if ("closedBy" in HTMLDialogElement.prototype) return;

  let backdropPointer: number | undefined;
  function isOutside({ clientX, clientY }: PointerEvent) {
    const { left, top, right, bottom } = dialog.getBoundingClientRect();
    return (
      clientX < left || clientX > right || clientY < top || clientY > bottom
    );
  }
  dialog.addEventListener("pointerdown", (event) => {
    backdropPointer =
      event.button === 0 && isOutside(event) ? event.pointerId : undefined;
  });
  dialog.addEventListener("pointerup", (event) => {
    if (event.pointerId === backdropPointer && isOutside(event)) dialog.close();
  });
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

export function requireKiboIcon(name: string) {
  const icon = cloneKiboIcon(name);
  if (!icon) throw new Error(`アイコンが見つかりません: ${name}`);
  return icon;
}
