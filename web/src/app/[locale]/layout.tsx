import type { Metadata } from "next";
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { Inter, Kantumruy_Pro } from "next/font/google";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { SiteChrome } from "@/components/SiteChrome";
import {
  THEME_INIT_SCRIPT,
  THEME_MODE_COOKIE,
  THEME_RESOLVED_COOKIE,
  ThemeProvider,
  type ResolvedTheme,
  type ThemeMode,
} from "@/components/ThemeProvider";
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
  const [messages, cookieStore] = await Promise.all([
    getMessages(),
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
            <SiteChrome>{children}</SiteChrome>
          </NextIntlClientProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
