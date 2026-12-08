"use client";

import type { MouseEvent } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { AppLocale } from "@/i18n/routing";
import { updatePreferences } from "@/lib/api-client";

function buildLocaleHref(
  pathname: string,
  currentLocale: string,
  targetLocale: AppLocale,
): string {
  const prefix = `/${currentLocale}`;
  if (pathname === prefix || pathname === `${prefix}/`) {
    return `/${targetLocale}`;
  }
  if (pathname.startsWith(`${prefix}/`)) {
    return `/${targetLocale}${pathname.slice(prefix.length)}`;
  }
  return `/${targetLocale}`;
}

export function LanguageToggle() {
  const locale = useLocale();
  const pathname = usePathname() ?? `/${locale}`;
  const router = useRouter();
  const t = useTranslations("nav");

  const options: { code: AppLocale; label: string }[] = [
    { code: "en", label: t("switchToEnglish") },
    { code: "km", label: t("switchToKhmer") },
  ];

  async function handleSelect(
    event: MouseEvent<HTMLAnchorElement>,
    targetLocale: AppLocale,
    href: string,
  ) {
    if (locale === targetLocale) {
      return;
    }
    event.preventDefault();
    try {
      await updatePreferences({ preferred_locale: targetLocale });
    } catch {
      // Unauthenticated visitors get 401 or network error; still switch UI locale cleanly.
    }
    router.push(href);
  }

  return (
    <nav
      aria-label={t("languageLabel")}
      className="inline-flex items-center rounded-lg border border-amber-200 bg-amber-50/80 p-1 dark:border-amber-800/60 dark:bg-amber-950/50"
    >
      {options.map((opt) => {
        const isActive = locale === opt.code;
        const href = buildLocaleHref(pathname, locale, opt.code);
        return (
          <Link
            key={opt.code}
            href={href}
            prefetch={false}
            onClick={(event) => handleSelect(event, opt.code, href)}
            aria-current={isActive ? "page" : undefined}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              isActive
                ? "bg-amber-800 text-white shadow-xs dark:bg-amber-600 dark:text-white"
                : "text-amber-950 hover:bg-amber-100 dark:text-amber-200 dark:hover:bg-amber-900/50"
            }`}
          >
            {opt.label}
          </Link>
        );
      })}
    </nav>
  );
}
