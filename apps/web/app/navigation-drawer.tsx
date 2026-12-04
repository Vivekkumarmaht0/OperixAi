"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Menu, X } from "lucide-react";

export function NavigationDrawer({
  title,
  label = "Menu",
  iconOnly = false,
  className = "",
  breakpoint,
  children,
}: {
  title: string;
  label?: string;
  iconOnly?: boolean;
  className?: string;
  breakpoint: number;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const viewport = matchMedia(`(max-width: ${breakpoint}px)`);
    const closeOnResize = () => {
      if (!viewport.matches) dialog.current?.close();
    };
    viewport.addEventListener("change", closeOnResize);
    closeOnResize();
    return () => viewport.removeEventListener("change", closeOnResize);
  }, [open, breakpoint]);
  return (
    <>
      <button
        type="button"
        className={`op-menu-trigger ${className}`}
        aria-label={iconOnly ? label : undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          dialog.current?.showModal();
          setOpen(true);
        }}
      >
        <Menu size={18} aria-hidden="true" />
        {!iconOnly && label}
      </button>
      <dialog
        ref={dialog}
        id={id}
        className="op-nav-drawer"
        aria-labelledby={id + "-title"}
        onClose={() => setOpen(false)}
        onClick={(event) => {
          const target = event.target;
          if (
            target instanceof Element &&
            (target.closest("a[href], [data-dismiss-drawer]") ||
              target === event.currentTarget)
          )
            dialog.current?.close();
        }}
      >
        <div className="op-drawer-content">
          <div className="op-drawer-heading">
            <h2 id={id + "-title"}>{title}</h2>
            <button
              type="button"
              aria-label={`Close ${title.toLowerCase()}`}
              data-dismiss-drawer
            >
              <X size={20} />
            </button>
          </div>
          {children}
        </div>
      </dialog>
    </>
  );
}
