"use client";

import { useEffect } from "react";

export function TextFieldFocus() {
  useEffect(() => {
    const root = document.documentElement;
    const pointer = () => root.setAttribute("data-pointer-input", "");
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === "Tab") root.removeAttribute("data-pointer-input");
    };

    document.addEventListener("pointerdown", pointer, true);
    document.addEventListener("keydown", keyboard, true);
    return () => {
      document.removeEventListener("pointerdown", pointer, true);
      document.removeEventListener("keydown", keyboard, true);
      root.removeAttribute("data-pointer-input");
    };
  }, []);

  return null;
}
