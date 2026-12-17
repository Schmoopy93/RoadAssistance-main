export type AppTheme = "light" | "dark";

export const THEME_KEY = "krecem.theme";

export function loadTheme(): AppTheme {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    if (raw === "dark" || raw === "light") return raw;
  } catch {
    // Ignore storage failures.
  }
  const attr = document.documentElement.getAttribute("data-theme");
  return attr === "dark" ? "dark" : "light";
}

export function applyTheme(theme: AppTheme) {
  document.documentElement.setAttribute("data-theme", theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", theme === "dark" ? "#0a0f1e" : "#FFF7F0");
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Ignore storage failures.
  }
}

export function toggleTheme(current: AppTheme): AppTheme {
  return current === "light" ? "dark" : "light";
}
