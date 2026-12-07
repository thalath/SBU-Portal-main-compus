import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Inter, Kantumruy_Pro } from "next/font/google";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import {
  getMessages,
  getTranslations,
  setRequestLocale,
} from "next-intl/server";
import { notFound } from "next/navigation";
import { LanguageToggle } from "@/components/LanguageToggle";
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
  const [messages, tUniversity] = await Promise.all([
    getMessages(),
    getTranslations("university"),
  ]);

  const fontClass = locale === "km" ? "font-khmer" : "font-en";

  return (
    <html
      lang={locale}
      className={`${inter.variable} ${kantumruyPro.variable}`}
    >
      <body
        className={`${fontClass} min-h-screen bg-stone-50 text-stone-900 antialiased`}
      >
        <NextIntlClientProvider messages={messages}>
          <header className="border-b border-amber-200/80 bg-white/95 backdrop-blur">
            <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
              <div className="flex items-center gap-3">
                <div
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-800 text-sm font-bold tracking-wide text-amber-50 shadow-xs"
                >
                  SBU
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-stone-900 sm:text-base">
                    {tUniversity("portalName")}
                  </p>
                  <p className="text-xs text-stone-600">
                    {tUniversity("campusSubtitle")}
                  </p>
                </div>
              </div>
              <LanguageToggle />
            </div>
          </header>

          <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
            {children}
          </main>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
