import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["en", "km"],
  defaultLocale: "km",
  localePrefix: "always",
});

export type AppLocale = (typeof routing.locales)[number];
