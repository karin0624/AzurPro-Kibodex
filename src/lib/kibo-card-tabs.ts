export function setupKiboCardTabs(
  details: HTMLDetailsElement,
  id: string,
  render: (panel: HTMLElement, index: number) => void,
) {
  const tabs = details.querySelectorAll<HTMLButtonElement>(
    ':scope > [role="tablist"] > [role="tab"]',
  );
  const panels = details.querySelectorAll<HTMLElement>(
    ':scope > [role="tabpanel"]',
  );
  let selected = 0;

  function showPanel() {
    const panel = panels[selected];
    if (details.open && !panel.hasChildNodes()) render(panel, selected);
  }

  function selectTab(next: number) {
    selected = next;
    for (const [index, tab] of tabs.entries()) {
      tab.setAttribute("aria-selected", String(index === next));
      tab.tabIndex = index === next ? 0 : -1;
      panels[index].hidden = index !== next;
    }
    if (details.open && !panels[selected].hasChildNodes()) {
      window.setTimeout(showPanel, 0);
    }
  }

  for (const [index, tab] of tabs.entries()) {
    const panel = panels[index];
    tab.id = `${id}-tab-${index}`;
    panel.id = `${id}-panel-${index}`;
    tab.setAttribute("aria-controls", panel.id);
    panel.setAttribute("aria-labelledby", tab.id);
    panel.tabIndex = 0;
    tab.addEventListener("click", () => selectTab(index));
    tab.addEventListener("keydown", (event) => {
      const next = {
        ArrowLeft: (index + tabs.length - 1) % tabs.length,
        ArrowRight: (index + 1) % tabs.length,
        Home: 0,
        End: tabs.length - 1,
      }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      selectTab(next);
      tabs[next].focus();
    });
  }
  selectTab(0);
  details.addEventListener("toggle", showPanel);

  return { panels, selectTab };
}
