import React, { createContext, useContext, useEffect, useState } from "react";

export type ThemeId =
  | "ocean-blue"
  | "classic-indigo"
  | "mint-retail"
  | "warm-copper"
  | "midnight-slate"
  | "cyber-rgb"
  | "rog-crimson"
  | "emerald-matrix";

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  mode: "light" | "dark";
  swatch: string;
}

export const THEMES: ThemeMeta[] = [
  { id: "ocean-blue", name: "Ocean Blue", mode: "light", swatch: "#0284c7" },
  { id: "classic-indigo", name: "Classic Indigo", mode: "light", swatch: "#4f46e5" },
  { id: "mint-retail", name: "Mint Retail", mode: "light", swatch: "#059669" },
  { id: "warm-copper", name: "Warm Copper", mode: "light", swatch: "#c2410c" },
  { id: "midnight-slate", name: "Midnight Slate", mode: "dark", swatch: "#0ea5e9" },
  { id: "cyber-rgb", name: "Cyber RGB", mode: "dark", swatch: "#9333ea" },
  { id: "rog-crimson", name: "ROG Crimson", mode: "dark", swatch: "#e11d48" },
  { id: "emerald-matrix", name: "Emerald Matrix", mode: "dark", swatch: "#10b981" },
];

const STORAGE_KEY = "autocare_theme";

interface ThemeContextValue {
  theme: ThemeId;
  themeMeta: ThemeMeta;
  setTheme: (theme: ThemeId) => void;
  themes: ThemeMeta[];
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<ThemeId>(() => {
    const saved = localStorage.getItem(STORAGE_KEY) as ThemeId | null;
    if (saved && THEMES.some((t) => t.id === saved)) {
      return saved;
    }
    return "ocean-blue";
  });

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem(STORAGE_KEY, theme);
  }, [theme]);

  const themeMeta = THEMES.find((t) => t.id === theme) || THEMES[0];

  return (
    <ThemeContext.Provider value={{ theme, themeMeta, setTheme: setThemeState, themes: THEMES }}>
      {children}
    </ThemeContext.Provider>
  );
};

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}