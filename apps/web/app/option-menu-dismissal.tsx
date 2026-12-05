"use client";

import { useEffect } from "react";

export function OptionMenuDismissal() {
  useEffect(() => {
    const openMenus = "details[data-option-menu][open]";

    function dismiss(event: MouseEvent) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (
        target instanceof HTMLDialogElement &&
        target.hasAttribute("data-option-dialog")
      ) {
        const bounds = target.getBoundingClientRect();
        if (
          event.clientX < bounds.left ||
          event.clientX >= bounds.right ||
          event.clientY < bounds.top ||
          event.clientY >= bounds.bottom
        ) {
          target.close();
        }
      }
      for (const menu of document.querySelectorAll<HTMLDetailsElement>(
        openMenus,
      )) {
        const inside = menu.contains(target);
        if (inside && !target.closest("a[href], [data-menu-action]")) continue;
        menu.open = false;
        if (inside) menu.querySelector("summary")?.focus();
      }
    }

    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape" || !(event.target instanceof Element)) return;
      const menu = event.target.closest<HTMLDetailsElement>(openMenus);
      if (!menu) return;
      event.preventDefault();
      menu.open = false;
      menu.querySelector("summary")?.focus();
    }

    document.addEventListener("click", dismiss);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("click", dismiss);
      document.removeEventListener("keydown", escape, true);
    };
  }, []);

  return null;
}
