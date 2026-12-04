"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

export function ScrollHeader({ children }: { children: ReactNode }) {
  const header = useRef<HTMLElement>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const topBar = header.current;
    if (!topBar) return;
    let previous = Math.max(0, window.scrollY);

    const update = () => {
      const current = Math.max(0, window.scrollY);
      if (current <= topBar.offsetHeight) {
        setHidden(false);
      } else if (Math.abs(current - previous) < 8) {
        return;
      } else {
        setHidden(current > previous);
      }
      previous = current;
    };

    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  return (
    <header
      ref={header}
      className="site-header op-scroll-header"
      data-hidden={hidden}
      onClick={(event) => {
        if (event.target instanceof Element) {
          event.target
            .closest("details a[href]")
            ?.closest("details")
            ?.removeAttribute("open");
        }
      }}
    >
      {children}
    </header>
  );
}
