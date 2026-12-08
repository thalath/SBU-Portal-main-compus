import type { Metadata } from "next";
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import { Inter, Kantumruy_Pro } from "next/font/google";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import {
  getMessages,
  getTranslations,
  setRequestLocale,
} from "next-intl/server";
import { notFound } from "next/navigation";
import { LanguageToggle } from "@/components/LanguageToggle";
import {
  THEME_INIT_SCRIPT,
  THEME_MODE_COOKIE,
  THEME_RESOLVED_COOKIE,
  ThemeProvider,
  type ResolvedTheme,
  type ThemeMode,
} from "@/components/ThemeProvider";
import { ThemeToggle } from "@/components/ThemeToggle";
import { routing } from "@/i18n/routing";
import "../globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const kantumruyPro = Kantumruy_Pro({
  subsets: ["khmer", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-kantumruy-pro",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SBU Academic Portal",
  description:
    "Preah Sīhanouk Rāja Buddhist University — Phnom Penh Main Campus",
  icons: {
    icon: "/sbu-crest.svg",
  },
};

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  setRequestLocale(locale);
  const [messages, tUniversity, cookieStore] = await Promise.all([
    getMessages(),
    getTranslations("university"),
    cookies(),
  ]);

  const rawThemeMode = cookieStore.get(THEME_MODE_COOKIE)?.value;
  const rawResolvedTheme = cookieStore.get(THEME_RESOLVED_COOKIE)?.value;
  const initialThemeMode: ThemeMode =
    rawThemeMode === "light" ||
    rawThemeMode === "dark" ||
    rawThemeMode === "system"
      ? rawThemeMode
      : "system";
  const initialResolvedTheme: ResolvedTheme =
    initialThemeMode === "dark"
      ? "dark"
      : initialThemeMode === "light"
        ? "light"
        : rawResolvedTheme === "dark"
          ? "dark"
          : "light";

  const fontClass = locale === "km" ? "font-khmer" : "font-en";

  return (
    <html
      lang={locale}
      data-theme={initialResolvedTheme}
      data-theme-mode={initialThemeMode}
      style={{ colorScheme: initialResolvedTheme }}
      suppressHydrationWarning
      className={`${initialResolvedTheme === "dark" ? "dark " : ""}${inter.variable} ${kantumruyPro.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body
        className={`${fontClass} min-h-screen bg-background text-foreground antialiased`}
      >
        <ThemeProvider
          initialTheme={initialThemeMode}
          initialResolvedTheme={initialResolvedTheme}
        >
          <NextIntlClientProvider messages={messages}>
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
          </NextIntlClientProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
