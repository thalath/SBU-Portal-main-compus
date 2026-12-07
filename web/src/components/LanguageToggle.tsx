"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { AppLocale } from "@/i18n/routing";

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
  const t = useTranslations("nav");

  const options: { code: AppLocale; label: string }[] = [
    { code: "en", label: t("switchToEnglish") },
    { code: "km", label: t("switchToKhmer") },
  ];

  return (
    <nav
      aria-label={t("languageLabel")}
      className="inline-flex items-center rounded-lg border border-amber-200 bg-amber-50/80 p-1"
    >
      {options.map((opt) => {
        const isActive = locale === opt.code;
        return (
          <Link
            key={opt.code}
            href={buildLocaleHref(pathname, locale, opt.code)}
            aria-current={isActive ? "page" : undefined}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              isActive
                ? "bg-amber-800 text-white shadow-xs"
                : "text-amber-950 hover:bg-amber-100"
            }`}
          >
            {opt.label}
          </Link>
        );
      })}
    </nav>
  );
}
