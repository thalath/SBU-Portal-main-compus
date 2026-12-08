"use client";

import { Monitor, Moon, Sun, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTheme, type ThemeMode } from "@/components/ThemeProvider";

interface ThemeOption {
  mode: ThemeMode;
  labelKey: "themeLight" | "themeDark" | "themeSystem";
  icon: LucideIcon;
}

const THEME_OPTIONS: ThemeOption[] = [
  { mode: "light", labelKey: "themeLight", icon: Sun },
  { mode: "dark", labelKey: "themeDark", icon: Moon },
  { mode: "system", labelKey: "themeSystem", icon: Monitor },
];

export function ThemeToggle() {
  const t = useTranslations("nav");
  const { theme, setTheme } = useTheme();

  return (
    <div
      role="radiogroup"
      aria-label={t("themeLabel")}
      className="inline-flex items-center rounded-lg border border-stone-200 bg-stone-100/90 p-1 dark:border-stone-700/90 dark:bg-stone-800/90"
    >
      {THEME_OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const label = t(opt.labelKey);
        const isActive = theme === opt.mode;

        return (
          <button
            key={opt.mode}
            type="button"
            role="radio"
            aria-checked={isActive}
            aria-label={label}
            title={label}
            data-theme-option={opt.mode}
            onClick={() => setTheme(opt.mode)}
            className="inline-flex cursor-pointer items-center justify-center rounded-md p-1.5 text-stone-600 transition-colors hover:bg-stone-200/80 hover:text-stone-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-stone-300 dark:hover:bg-stone-700/80 dark:hover:text-stone-100"
          >
            <Icon className="size-4" aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}
