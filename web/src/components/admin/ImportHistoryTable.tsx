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
      return "bg-emerald-100 text-emerald-900 border-emerald-200";
    case "EXPIRED":
      return "bg-stone-100 text-stone-700 border-stone-200";
    default:
      return "bg-amber-100 text-amber-900 border-amber-200";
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
    <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold text-stone-900">
          {t("historyHeading")}
        </h2>
        <p className="text-sm leading-relaxed text-stone-600">
          {t("historySubtitle")}
        </p>
      </div>

      {inspectError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm leading-relaxed text-rose-900"
        >
          {inspectError}
        </div>
      )}

      {jobs.length === 0 ? (
        <div className="rounded-xl border border-stone-200 bg-stone-50/70 px-4 py-6 text-center text-sm text-stone-600">
          {t("historyEmpty")}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-stone-200">
          <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
            <thead className="bg-stone-50 text-xs font-semibold tracking-wide text-stone-600 uppercase">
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
            <tbody className="divide-y divide-stone-100 bg-white">
              {jobs.map((job) => {
                const isActive = activeJobId === job.id;
                const isInspecting = inspectingJobId === job.id;

                return (
                  <tr
                    key={job.id}
                    className={
                      isActive ? "bg-amber-50/50" : "hover:bg-stone-50/70"
                    }
                  >
                    <td className="px-4 py-3">
                      <span className="inline-flex rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-semibold text-stone-800">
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
                    <td className="px-4 py-3 text-xs font-medium text-stone-700 tabular-nums">
                      {t("historyCountsValue", {
                        total: job.total_rows,
                        valid: job.valid_rows,
                        errors: job.error_rows,
                      })}
                    </td>
                    <td className="px-4 py-3 text-xs text-stone-600">
                      {formatPhnomPenhTimestamp(job.created_at, locale)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-2">
                        {isActive ? (
                          <span className="inline-flex items-center rounded-lg border border-amber-300 bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
                            {t("activeJobBadge")}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onInspectJob(job.id)}
                            disabled={inspectingJobId !== null}
                            className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium text-stone-800 transition-colors hover:border-amber-700 hover:bg-amber-50 hover:text-amber-900 disabled:opacity-60"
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
                            className="inline-flex items-center rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-900 transition-colors hover:bg-rose-100"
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
