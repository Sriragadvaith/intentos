"use client";

import { useEffect } from "react";

export function Preferences() {
  useEffect(() => {
    const mode = localStorage.getItem("intentos-appearance") || "dark";
    document.documentElement.dataset.appearance = mode;
  }, []);
  return null;
}
