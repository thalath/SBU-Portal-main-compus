"use client";

import { useLocale, useTranslations } from "next-intl";
import {
  getImportErrorsCsvUrl,
  type CsvImportJobSummary,
  type ImportJobStatus,
} from "@/lib/api-client";

function formatPhnomPenhTimestamp(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat(locale === "km" ? "km-KH" : "en-US", {
    timeZone: "Asia/Phnom_Penh",
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function statusBadgeClass(status: ImportJobStatus): string {
  switch (status) {
    case "COMMITTED":
      return "border-emerald-200 bg-emerald-100 text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/70 dark:text-emerald-200";
    case "EXPIRED":
      return "border-stone-200 bg-stone-100 text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300";
    default:
      return "border-amber-200 bg-amber-100 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/70 dark:text-amber-200";
  }
}

export function ImportHistoryTable({
  jobs,
  activeJobId,
  inspectingJobId,
  inspectError,
  onInspectJob,
}: {
  jobs: CsvImportJobSummary[];
  activeJobId: string | null;
  inspectingJobId: string | null;
  inspectError: string | null;
  onInspectJob: (jobId: string) => void;
}) {
  const locale = useLocale();
  const t = useTranslations("adminImports");

  return (
    <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6 dark:border-stone-800 dark:bg-stone-900">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold text-stone-900 dark:text-stone-100">
          {t("historyHeading")}
        </h2>
        <p className="text-sm leading-relaxed text-stone-600 dark:text-stone-400">
          {t("historySubtitle")}
        </p>
      </div>

      {inspectError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm leading-relaxed text-rose-900 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-200"
        >
          {inspectError}
        </div>
      )}

      {jobs.length === 0 ? (
        <div className="rounded-xl border border-stone-200 bg-stone-50/70 px-4 py-6 text-center text-sm text-stone-600 dark:border-stone-800 dark:bg-stone-800/50 dark:text-stone-400">
          {t("historyEmpty")}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-stone-200 dark:border-stone-800">
          <table className="min-w-full divide-y divide-stone-200 text-left text-sm dark:divide-stone-800">
            <thead className="bg-stone-50 text-xs font-semibold tracking-wide text-stone-600 uppercase dark:bg-stone-800/60 dark:text-stone-300">
              <tr>
                <th className="px-4 py-2.5">{t("historyColumns.type")}</th>
                <th className="px-4 py-2.5">{t("historyColumns.status")}</th>
                <th className="px-4 py-2.5">{t("historyColumns.counts")}</th>
                <th className="px-4 py-2.5">{t("historyColumns.createdAt")}</th>
                <th className="px-4 py-2.5 text-right">
                  {t("historyColumns.actions")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 bg-white dark:divide-stone-800 dark:bg-stone-900">
              {jobs.map((job) => {
                const isActive = activeJobId === job.id;
                const isInspecting = inspectingJobId === job.id;

                return (
                  <tr
                    key={job.id}
                    className={
                      isActive
                        ? "bg-amber-50/50 dark:bg-amber-950/35"
                        : "hover:bg-stone-50/70 dark:hover:bg-stone-800/50"
                    }
                  >
                    <td className="px-4 py-3">
                      <span className="inline-flex rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-semibold text-stone-800 dark:bg-stone-800 dark:text-stone-200">
                        {t(`types.${job.import_type}`)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(job.status)}`}
                      >
                        {t(`statuses.${job.status}`)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-stone-700 tabular-nums dark:text-stone-300">
                      {t("historyCountsValue", {
                        total: job.total_rows,
                        valid: job.valid_rows,
                        errors: job.error_rows,
                      })}
                    </td>
                    <td className="px-4 py-3 text-xs text-stone-600 dark:text-stone-400">
                      {formatPhnomPenhTimestamp(job.created_at, locale)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-2">
                        {isActive ? (
                          <span className="inline-flex items-center whitespace-nowrap rounded-lg border border-amber-300 bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900 dark:border-amber-700/70 dark:bg-amber-950/70 dark:text-amber-200">
                            {t("activeJobBadge")}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onInspectJob(job.id)}
                            disabled={inspectingJobId !== null}
                            className="inline-flex items-center whitespace-nowrap rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium text-stone-800 transition-colors hover:border-amber-700 hover:bg-amber-50 hover:text-amber-900 disabled:cursor-not-allowed disabled:opacity-60 dark:border-stone-600/80 dark:bg-stone-800/80 dark:text-stone-100 dark:hover:border-amber-500 dark:hover:bg-amber-900/50 dark:hover:text-amber-200"
                          >
                            {isInspecting
                              ? t("inspectingJob")
                              : t("inspectJob")}
                          </button>
                        )}

                        {job.error_rows > 0 && (
                          <a
                            href={getImportErrorsCsvUrl(job.id)}
                            download
                            className="inline-flex items-center whitespace-nowrap rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-900 transition-colors hover:bg-rose-100 dark:border-rose-700/60 dark:bg-rose-950/60 dark:text-rose-200 dark:hover:bg-rose-900/70"
                          >
                            {t("downloadErrorsShort")}
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
