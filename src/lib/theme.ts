import { create } from "zustand";

export type Theme = "light" | "dark";

const read = (): Theme => (document.documentElement.classList.contains("dark") ? "dark" : "light");

export const useTheme = create<{ theme: Theme }>(() => ({ theme: read() }));

/** Daylight is the default; the choice is remembered per device. */
export function setTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#141414" : "#faf6ef");
  try {
    localStorage.setItem("theme", theme);
  } catch {
    /* private mode */
  }
  useTheme.setState({ theme });
}

export const toggleTheme = () => setTheme(useTheme.getState().theme === "dark" ? "light" : "dark");

// Sync the browser UI colour with whatever theme-init.js applied.
setTheme(read());

// ---- Accent colour ------------------------------------------------------------

export const ACCENTS = [
  { id: "tangerine", name: "Tangerine", color: "#ff7a45" },
  { id: "rose", name: "Rose", color: "#ff5c7a" },
  { id: "violet", name: "Violet", color: "#9d7bff" },
  { id: "ocean", name: "Ocean", color: "#4c8dff" },
  { id: "mint", name: "Mint", color: "#2fcb8f" },
  { id: "sunflower", name: "Sunflower", color: "#ffc23d" },
] as const;
export type Accent = (typeof ACCENTS)[number]["id"];

const readAccent = (): Accent => {
  const a = document.documentElement.dataset.accent;
  return ACCENTS.some((x) => x.id === a) ? (a as Accent) : "tangerine";
};

export const useAccent = create<{ accent: Accent }>(() => ({ accent: readAccent() }));

/** Tangerine is the default; the choice is remembered per device. All colours come from CSS presets. */
export function setAccent(accent: Accent) {
  if (accent === "tangerine") delete document.documentElement.dataset.accent;
  else document.documentElement.dataset.accent = accent;
  try {
    localStorage.setItem("accent", accent);
  } catch {
    /* private mode */
  }
  useAccent.setState({ accent });
}
