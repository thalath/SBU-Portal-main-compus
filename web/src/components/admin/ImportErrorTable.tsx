"use client";

import { useLocale, useTranslations } from "next-intl";
import type { ImportRowError } from "@/lib/api-client";

const MAX_PREVIEW_ERRORS = 200;

export function ImportErrorTable({ errors }: { errors: ImportRowError[] }) {
  const locale = useLocale();
  const t = useTranslations("adminImports");

  if (errors.length === 0) {
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200">
        {t("noErrors")}
      </div>
    );
  }

  const previewErrors = errors.slice(0, MAX_PREVIEW_ERRORS);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
          {t("errorsHeading")}
        </h3>
        <span className="text-xs font-medium text-stone-500 dark:text-stone-400">
          {t("showingErrorsSummary", {
            shown: previewErrors.length,
            total: errors.length,
          })}
        </span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-stone-200 dark:border-stone-800">
        <table className="min-w-full divide-y divide-stone-200 text-left text-sm dark:divide-stone-800">
          <thead className="bg-stone-50 text-xs font-semibold tracking-wide text-stone-600 uppercase dark:bg-stone-800/60 dark:text-stone-300">
            <tr>
              <th className="w-28 px-4 py-2.5">{t("columns.rowNumber")}</th>
              <th className="w-48 px-4 py-2.5">{t("columns.field")}</th>
              <th className="px-4 py-2.5">{t("columns.message")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100 bg-white dark:divide-stone-800 dark:bg-stone-900">
            {previewErrors.map((err, idx) => {
              const localizedMessage =
                locale === "km"
                  ? err.error_message_kh || err.error_message_en
                  : err.error_message_en || err.error_message_kh;

              return (
                <tr
                  key={`${err.row_number}-${err.field}-${idx}`}
                  className="hover:bg-rose-50/40 dark:hover:bg-rose-950/35"
                >
                  <td className="px-4 py-2.5 font-mono text-xs font-semibold text-stone-700 tabular-nums dark:text-stone-300">
                    #{err.row_number}
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="inline-flex rounded-md bg-stone-100 px-2 py-0.5 font-mono text-xs font-medium text-stone-800 dark:bg-stone-800 dark:text-stone-200">
                      {err.field}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 leading-relaxed text-rose-900 dark:text-rose-200">
                    {localizedMessage}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
