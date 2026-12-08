"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

export type AcademicCatalogTab = "faculties" | "majors" | "courses";

interface AcademicSubNavProps {
  activeTab: AcademicCatalogTab;
}

export function AcademicSubNav({ activeTab }: AcademicSubNavProps) {
  const locale = useLocale();
  const t = useTranslations("adminAcademic");

  const tabs: Array<{ key: AcademicCatalogTab; href: string; label: string }> = [
    {
      key: "faculties",
      href: `/${locale}/admin/academic/faculties`,
      label: t("tabs.faculties"),
    },
    {
      key: "majors",
      href: `/${locale}/admin/academic/majors`,
      label: t("tabs.majors"),
    },
    {
      key: "courses",
      href: `/${locale}/admin/academic/courses`,
      label: t("tabs.courses"),
    },
  ];

  return (
    <div
      role="tablist"
      aria-label={t("title")}
      className="flex flex-wrap gap-2 border-b border-stone-200 pb-3"
    >
      {tabs.map((tab) => {
        const isActive = tab.key === activeTab;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            role="tab"
            aria-selected={isActive}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
              isActive
                ? "bg-amber-800 text-white shadow-xs"
                : "border border-stone-200 bg-white text-stone-700 hover:bg-stone-100"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
