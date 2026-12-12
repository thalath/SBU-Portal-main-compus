"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { LanguageToggle } from "@/components/LanguageToggle";
import { ThemeToggle } from "@/components/ThemeToggle";

const FULL_BLEED_ROUTE_RE =
  /^\/(en|km)\/?$|^\/(en|km)\/login(\/|$)|^\/(en|km)\/student(\/|$)/;

export function SiteChrome({ children }: { children: ReactNode }) {
  const locale = useLocale();
  const pathname = usePathname() ?? `/${locale}`;
  const tUniversity = useTranslations("university");

  if (FULL_BLEED_ROUTE_RE.test(pathname)) {
    return <>{children}</>;
  }

  return (
    <>
      <header className="border-b border-amber-200/90 bg-white/95 shadow-2xs backdrop-blur dark:border-amber-900/50 dark:bg-stone-900/95">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:gap-4 sm:px-6 lg:px-8">
          <Link
            href={`/${locale}`}
            className="group flex min-w-0 items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Image
              src="/sbu-crest.svg"
              alt={tUniversity("title")}
              width={44}
              height={44}
              unoptimized
              priority
              className="h-11 w-11 shrink-0 drop-shadow-2xs transition-transform group-hover:scale-105"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-stone-900 sm:text-base dark:text-stone-100">
                {tUniversity("title")}
              </p>
              <p className="truncate text-xs font-medium text-amber-900/90 dark:text-amber-300/90">
                {tUniversity("portalName")} • {tUniversity("campusSubtitle")}
              </p>
            </div>
          </Link>
          <div className="flex shrink-0 items-center gap-2">
            <ThemeToggle />
            <LanguageToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        {children}
      </main>
    </>
  );
}
