"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react";

export type ThemeMode = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "sbu-theme";
export const THEME_MODE_COOKIE = "sbu_theme";
export const THEME_RESOLVED_COOKIE = "sbu_theme_resolved";

/**
 * Inline zero-FOUC script injected in <head> before React hydration.
 * Syncs localStorage + OS preference onto `<html>` (`data-theme`, `data-theme-mode`, `.dark`)
 * and mirrors them to cookies so SSR renders the exact theme on every subsequent navigation
 * and `[locale]` switch from byte 0.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var k='${THEME_STORAGE_KEY}';var v=localStorage.getItem(k);var m=(v==='light'||v==='dark'||v==='system')?v:(document.documentElement.dataset.themeMode||'system');if(m!=='light'&&m!=='dark'&&m!=='system'){m='system';}var d=m==='dark'||(m==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);var t=d?'dark':'light';var r=document.documentElement;r.dataset.theme=t;r.dataset.themeMode=m;r.classList.toggle('dark',d);r.style.colorScheme=t;document.cookie='${THEME_MODE_COOKIE}='+m+'; Path=/; Max-Age=31536000; SameSite=Lax';document.cookie='${THEME_RESOLVED_COOKIE}='+t+'; Path=/; Max-Age=31536000; SameSite=Lax';}catch(e){}})();`;

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

interface ThemeContextValue {
  theme: ThemeMode;
  resolvedTheme: ResolvedTheme;
  mounted: boolean;
  setTheme: (next: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function isValidThemeMode(value: string | null): value is ThemeMode {
  return value === "light" || value === "dark" || value === "system";
}

function getSystemPrefersDark(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) {
    return false;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function writeThemeCookies(mode: ThemeMode, resolved: ResolvedTheme): void {
  if (typeof document === "undefined") {
    return;
  }
  document.cookie = `${THEME_MODE_COOKIE}=${mode}; Path=/; Max-Age=31536000; SameSite=Lax`;
  document.cookie = `${THEME_RESOLVED_COOKIE}=${resolved}; Path=/; Max-Age=31536000; SameSite=Lax`;
}

function applyThemeToDom(mode: ThemeMode): ResolvedTheme {
  const isDark = mode === "dark" || (mode === "system" && getSystemPrefersDark());
  const resolved: ResolvedTheme = isDark ? "dark" : "light";
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.dataset.themeMode = mode;
  root.classList.toggle("dark", isDark);
  root.style.colorScheme = resolved;
  writeThemeCookies(mode, resolved);
  return resolved;
}

export function ThemeProvider({
  children,
  initialTheme = "system",
  initialResolvedTheme = "light",
}: {
  children: ReactNode;
  initialTheme?: ThemeMode;
  initialResolvedTheme?: ResolvedTheme;
}) {
  const [theme, setThemeState] = useState<ThemeMode>(initialTheme);
  const [resolvedTheme, setResolvedTheme] =
    useState<ResolvedTheme>(initialResolvedTheme);
  const [mounted, setMounted] = useState(false);

  // Sync before paint on initial mount and any `[locale]` layout remount.
  useIsomorphicLayoutEffect(() => {
    let nextMode: ThemeMode = initialTheme;
    try {
      const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (isValidThemeMode(raw)) {
        nextMode = raw;
      } else {
        window.localStorage.setItem(THEME_STORAGE_KEY, initialTheme);
      }
    } catch {
      // Ignore storage access restrictions (private mode / sandboxed iframes).
    }

    setThemeState(nextMode);
    setResolvedTheme(applyThemeToDom(nextMode));
    setMounted(true);
  }, [initialTheme]);

  useEffect(() => {
    if (!mounted) {
      return;
    }

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handleMediaChange = () => {
      if (theme === "system") {
        setResolvedTheme(applyThemeToDom("system"));
      }
    };

    const handleStorageChange = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY) {
        return;
      }
      const next: ThemeMode = isValidThemeMode(event.newValue)
        ? event.newValue
        : "system";
      setThemeState(next);
      setResolvedTheme(applyThemeToDom(next));
    };

    mediaQuery.addEventListener("change", handleMediaChange);
    window.addEventListener("storage", handleStorageChange);
    return () => {
      mediaQuery.removeEventListener("change", handleMediaChange);
      window.removeEventListener("storage", handleStorageChange);
    };
  }, [mounted, theme]);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
    setResolvedTheme(applyThemeToDom(next));
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage write errors.
    }
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, resolvedTheme, mounted, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return ctx;
}
