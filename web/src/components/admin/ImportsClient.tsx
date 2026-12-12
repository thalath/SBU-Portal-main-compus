"use client";

import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { ImportErrorTable } from "@/components/admin/ImportErrorTable";
import { ImportHistoryTable } from "@/components/admin/ImportHistoryTable";
import {
  commitCsvImport,
  dryRunCsvImport,
  getImportErrorsCsvUrl,
  getImportJob,
  getImportTemplateUrl,
  listImportJobs,
  type CsvImportJobDetail,
  type CsvImportJobSummary,
  type ImportCommitMode,
  type ImportJobStatus,
  type ImportType,
} from "@/lib/api-client";

const IMPORT_TYPES: readonly ImportType[] = [
  "STUDENTS",
  "COURSES",
  "ENROLLMENTS",
];

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

const KNOWN_ERROR_CODES = new Set([
  "missing_file",
  "empty_file",
  "file_too_large",
  "invalid_encoding",
  "blank_header",
  "duplicate_headers",
  "missing_columns",
  "invalid_import_type",
  "import_job_not_found",
  "invalid_commit_mode",
  "job_already_committed",
  "job_expired",
  "validation_errors_present",
  "no_valid_rows",
  "commit_conflict",
]);

interface LastCommitSummary {
  jobId: string;
  importType: ImportType;
  insertedCount: number;
  skippedErrorRows: number;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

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

function toJobSummary(detail: CsvImportJobDetail): CsvImportJobSummary {
  return {
    id: detail.id,
    campus_id: detail.campus_id,
    actor_user_id: detail.actor_user_id,
    import_type: detail.import_type,
    status: detail.status,
    total_rows: detail.total_rows,
    valid_rows: detail.valid_rows,
    error_rows: detail.error_rows,
    created_at: detail.created_at,
    committed_at: detail.committed_at,
    expires_at: detail.expires_at,
  };
}

function importedRecordsHref(importType: ImportType, locale: string): string {
  switch (importType) {
    case "COURSES":
      return `/${locale}/admin/academic/courses`;
    case "ENROLLMENTS":
      return `/${locale}/admin/enrollments`;
    default:
      return `/${locale}/admin/students`;
  }
}

export function ImportsClient({
  initialJobs,
  initialError,
}: {
  initialJobs: CsvImportJobSummary[];
  initialError: string | null;
}) {
  const locale = useLocale();
  const t = useTranslations("adminImports");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [importType, setImportType] = useState<ImportType>("STUDENTS");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [validating, setValidating] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [activeJob, setActiveJob] = useState<CsvImportJobDetail | null>(null);
  const [commitMode, setCommitMode] =
    useState<ImportCommitMode>("ALL_OR_NOTHING");
  const [committing, setCommitting] = useState(false);
  const [commitError, setCommitError] = useState<string | null>(null);
  const [commitResult, setCommitResult] = useState<LastCommitSummary | null>(
    null,
  );

  const [recentJobs, setRecentJobs] =
    useState<CsvImportJobSummary[]>(initialJobs);
  const [inspectingJobId, setInspectingJobId] = useState<string | null>(null);
  const [inspectError, setInspectError] = useState<string | null>(null);

  function resolveApiErrorMessage(
    errorCode: string | undefined,
    fallbackKey: "dryRunFailed" | "commitFailed" | "inspectFailed",
    serverMessage?: string,
  ): string {
    if (errorCode && KNOWN_ERROR_CODES.has(errorCode)) {
      return t(`errors.${errorCode}`);
    }
    return serverMessage || t(`errors.${fallbackKey}`);
  }

  function applyInspectedJob(jobDetail: CsvImportJobDetail) {
    setActiveJob(jobDetail);
    setCommitMode(jobDetail.error_rows > 0 ? "VALID_ONLY" : "ALL_OR_NOTHING");
    setCommitError(null);
    setCommitResult((prev) => (prev?.jobId === jobDetail.id ? prev : null));
  }

  function acceptCandidateFile(file: File | null) {
    setUploadError(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }

    const lowerName = file.name.toLowerCase();
    const isCsvMime =
      file.type === "text/csv" ||
      file.type === "application/vnd.ms-excel" ||
      file.type === "";
    if (!lowerName.endsWith(".csv") && !isCsvMime) {
      setSelectedFile(null);
      setUploadError(t("validation.csvOnly"));
      return;
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      setSelectedFile(null);
      setUploadError(t("validation.fileTooLargeClient"));
      return;
    }

    setSelectedFile(file);
  }

  function handleFileInputChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    acceptCandidateFile(file);
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0] ?? null;
    acceptCandidateFile(file);
  }

  function handleClearFile() {
    setSelectedFile(null);
    setUploadError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  async function handleRunDryRun() {
    if (!selectedFile) {
      setUploadError(t("validation.fileRequired"));
      return;
    }

    setValidating(true);
    setUploadError(null);
    try {
      const res = await dryRunCsvImport(importType, selectedFile);
      if (res.ok && "job" in res.data) {
        const jobDetail = res.data.job;
        setCommitResult(null);
        applyInspectedJob(jobDetail);
        const summary = toJobSummary(jobDetail);
        setRecentJobs((prev) => [
          summary,
          ...prev.filter((item) => item.id !== summary.id),
        ]);
      } else if ("error" in res.data) {
        setUploadError(
          resolveApiErrorMessage(
            res.data.error,
            "dryRunFailed",
            res.data.message,
          ),
        );
      } else {
        setUploadError(t("errors.dryRunFailed"));
      }
    } catch {
      setUploadError(t("errors.dryRunFailed"));
    } finally {
      setValidating(false);
    }
  }

  async function handleInspectJob(jobId: string) {
    setInspectingJobId(jobId);
    setInspectError(null);
    try {
      const res = await getImportJob(jobId);
      if (res.ok && "job" in res.data) {
        const jobDetail = res.data.job;
        applyInspectedJob(jobDetail);
        const summary = toJobSummary(jobDetail);
        setRecentJobs((prev) =>
          prev.some((item) => item.id === summary.id)
            ? prev.map((item) => (item.id === summary.id ? summary : item))
            : [summary, ...prev],
        );
      } else if ("error" in res.data) {
        setInspectError(
          resolveApiErrorMessage(
            res.data.error,
            "inspectFailed",
            res.data.message,
          ),
        );
      } else {
        setInspectError(t("errors.inspectFailed"));
      }
    } catch {
      setInspectError(t("errors.inspectFailed"));
    } finally {
      setInspectingJobId(null);
    }
  }

  async function handleCommit() {
    if (!activeJob || activeJob.status !== "DRY_RUN") {
      return;
    }

    setCommitting(true);
    setCommitError(null);
    try {
      const res = await commitCsvImport(activeJob.id, { mode: commitMode });
      if (res.ok && "job" in res.data && "inserted_count" in res.data) {
        const updatedSummary = res.data.job;
        setActiveJob((prev) =>
          prev && prev.id === updatedSummary.id
            ? {
                ...prev,
                status: updatedSummary.status,
                committed_at: updatedSummary.committed_at,
              }
            : prev,
        );
        setCommitResult({
          jobId: updatedSummary.id,
          importType: updatedSummary.import_type,
          insertedCount: res.data.inserted_count,
          skippedErrorRows: res.data.skipped_error_rows,
        });
        setRecentJobs((prev) =>
          prev.map((item) =>
            item.id === updatedSummary.id ? updatedSummary : item,
          ),
        );

        const refreshed = await listImportJobs(25);
        if (refreshed.ok && "items" in refreshed.data) {
          setRecentJobs(refreshed.data.items);
        }
      } else if ("error" in res.data) {
        if (res.data.error === "job_expired") {
          setActiveJob((prev) =>
            prev ? { ...prev, status: "EXPIRED" } : prev,
          );
          setRecentJobs((prev) =>
            prev.map((item) =>
              item.id === activeJob.id ? { ...item, status: "EXPIRED" } : item,
            ),
          );
        }
        setCommitError(
          resolveApiErrorMessage(
            res.data.error,
            "commitFailed",
            res.data.message,
          ),
        );
      } else {
        setCommitError(t("errors.commitFailed"));
      }
    } catch {
      setCommitError(t("errors.commitFailed"));
    } finally {
      setCommitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
          {t("title")}
        </h1>
        <p className="max-w-3xl text-sm leading-relaxed text-stone-600 dark:text-stone-400">
          {t("subtitle")}
        </p>
      </div>

      {initialError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-200"
        >
          {initialError}
        </div>
      )}

      {/* Section 1: Download CSV Templates */}
      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6 dark:border-stone-800 dark:bg-stone-900">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-stone-900 dark:text-stone-100">
            {t("templatesHeading")}
          </h2>
          <p className="text-sm leading-relaxed text-stone-600 dark:text-stone-400">
            {t("templatesSubtitle")}
          </p>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {IMPORT_TYPES.map((type) => (
            <div
              key={type}
              className="flex flex-col justify-between rounded-xl border border-stone-200 bg-stone-50/60 p-4 dark:border-stone-800 dark:bg-stone-800/50"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                    {t(`types.${type}`)}
                  </h3>
                  <span className="rounded-md bg-amber-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-900 dark:bg-amber-950/70 dark:text-amber-200">
                    UTF-8 BOM
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-stone-600 dark:text-stone-400">
                  {t(`templateDescriptions.${type}`)}
                </p>
              </div>

              <div className="mt-4">
                <a
                  href={getImportTemplateUrl(type)}
                  download
                  className="inline-flex w-full items-center justify-center rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-800 transition-colors hover:border-amber-700 hover:bg-amber-50 hover:text-amber-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:hover:border-amber-500 dark:hover:bg-amber-900/40 dark:hover:text-amber-200"
                >
                  {t("downloadTemplate")}
                </a>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section 2: Upload & Dry-Run Validation */}
      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6 dark:border-stone-800 dark:bg-stone-900">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-stone-900 dark:text-stone-100">
            {t("uploadHeading")}
          </h2>
          <p className="text-sm leading-relaxed text-stone-600 dark:text-stone-400">
            {t("uploadSubtitle")}
          </p>
        </div>

        <div className="mt-5 space-y-4">
          <div className="space-y-2">
            <span className="block text-sm font-medium text-stone-800 dark:text-stone-200">
              {t("importTypeLabel")}
            </span>
            <div
              role="radiogroup"
              aria-label={t("importTypeLabel")}
              className="flex flex-wrap gap-2"
            >
              {IMPORT_TYPES.map((type) => {
                const isSelected = importType === type;
                return (
                  <button
                    key={type}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => {
                      setImportType(type);
                      setUploadError(null);
                    }}
                    className={`rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
                      isSelected
                        ? "border-amber-800 bg-amber-800 text-white dark:border-amber-600 dark:bg-amber-600 dark:text-white"
                        : "border-stone-300 bg-white text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800"
                    }`}
                  >
                    {t(`types.${type}`)}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
              isDragging
                ? "border-amber-700 bg-amber-50/70 dark:border-amber-500 dark:bg-amber-950/35"
                : "border-stone-300 bg-stone-50/60 hover:border-stone-400 dark:border-stone-700 dark:bg-stone-800/40 dark:hover:border-stone-500"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileInputChange}
              className="hidden"
              aria-label={t("chooseFile")}
            />

            <p className="text-sm font-medium text-stone-800 dark:text-stone-200">
              {t("dropzoneLabel")}
            </p>
            <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
              {t("dropzoneHint")}
            </p>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={validating}
                className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-800 transition-colors hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-stone-600 dark:bg-stone-800/80 dark:text-stone-100 dark:hover:bg-stone-700/80"
              >
                {t("chooseFile")}
              </button>

              {selectedFile && (
                <button
                  type="button"
                  onClick={handleClearFile}
                  disabled={validating}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-stone-600 transition-colors hover:bg-stone-200/70 hover:text-stone-900 disabled:opacity-60 dark:text-stone-300 dark:hover:bg-stone-700/70 dark:hover:text-stone-100"
                >
                  {t("clearFile")}
                </button>
              )}
            </div>

            {selectedFile && (
              <p className="mt-3 text-xs font-medium text-amber-900 dark:text-amber-300">
                {t("selectedFile", {
                  name: selectedFile.name,
                  size: formatFileSize(selectedFile.size),
                })}
              </p>
            )}
          </div>

          {uploadError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm leading-relaxed text-rose-900 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-200"
            >
              {uploadError}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleRunDryRun}
              disabled={validating || !selectedFile}
              className="rounded-lg bg-amber-800 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-amber-900 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-amber-600 dark:hover:bg-amber-500"
            >
              {validating ? t("runningDryRun") : t("runDryRun")}
            </button>
          </div>
        </div>
      </section>

      {/* Section 3: Dry-Run Validation Summary & Row-Level Error Preview */}
      {activeJob && (
        <section className="space-y-5 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6 dark:border-stone-800 dark:bg-stone-900">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-100 pb-4 dark:border-stone-800">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold text-stone-900 dark:text-stone-100">
                  {t("summaryHeading")}
                </h2>
                <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-semibold text-stone-800 dark:bg-stone-800 dark:text-stone-200">
                  {t(`types.${activeJob.import_type}`)}
                </span>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(activeJob.status)}`}
                >
                  {t(`statuses.${activeJob.status}`)}
                </span>
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                <span className="font-medium">{t("jobIdLabel")}:</span>{" "}
                <span className="font-mono">{activeJob.id}</span>
                {" • "}
                {activeJob.committed_at
                  ? t("committedAtLabel", {
                      timestamp: formatPhnomPenhTimestamp(
                        activeJob.committed_at,
                        locale,
                      ),
                    })
                  : t("expiresAtLabel", {
                      timestamp: formatPhnomPenhTimestamp(
                        activeJob.expires_at,
                        locale,
                      ),
                    })}
              </p>
            </div>

            {activeJob.error_rows > 0 && (
              <a
                href={getImportErrorsCsvUrl(activeJob.id)}
                download
                className="inline-flex items-center rounded-lg border border-rose-300 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-900 transition-colors hover:bg-rose-100 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200 dark:hover:bg-rose-900/60"
              >
                {t("downloadErrorsCsv")}
              </a>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4 dark:border-stone-800 dark:bg-stone-800/50">
              <p className="text-xs font-medium text-stone-600 dark:text-stone-400">
                {t("totalRows")}
              </p>
              <p className="mt-1 text-2xl font-bold text-stone-900 tabular-nums dark:text-stone-100">
                {activeJob.total_rows}
              </p>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-800/60 dark:bg-emerald-950/40">
              <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
                {t("validRows")}
              </p>
              <p className="mt-1 text-2xl font-bold text-emerald-900 tabular-nums dark:text-emerald-200">
                {activeJob.valid_rows}
              </p>
            </div>

            <div
              className={`rounded-xl border p-4 ${
                activeJob.error_rows > 0
                  ? "border-rose-200 bg-rose-50/70 dark:border-rose-800/60 dark:bg-rose-950/40"
                  : "border-stone-200 bg-stone-50/70 dark:border-stone-800 dark:bg-stone-800/50"
              }`}
            >
              <p
                className={`text-xs font-medium ${
                  activeJob.error_rows > 0
                    ? "text-rose-800 dark:text-rose-300"
                    : "text-stone-600 dark:text-stone-400"
                }`}
              >
                {t("errorRows")}
              </p>
              <p
                className={`mt-1 text-2xl font-bold tabular-nums ${
                  activeJob.error_rows > 0
                    ? "text-rose-900 dark:text-rose-200"
                    : "text-stone-900 dark:text-stone-100"
                }`}
              >
                {activeJob.error_rows}
              </p>
            </div>
          </div>

          {activeJob.error_rows === 0 && activeJob.valid_rows > 0 ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-relaxed text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200">
              {t("allRowsValidBanner", { valid: activeJob.valid_rows })}
            </div>
          ) : activeJob.error_rows > 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
              {t("hasErrorsBanner", {
                errors: activeJob.error_rows,
                issues: activeJob.errors.length,
              })}
            </div>
          ) : null}

          <ImportErrorTable errors={activeJob.errors} />
        </section>
      )}

      {/* Section 4: Confirm & Commit Import */}
      {activeJob && (
        <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6 dark:border-stone-800 dark:bg-stone-900">
          <h2 className="text-lg font-semibold text-stone-900 dark:text-stone-100">
            {t("commitHeading")}
          </h2>

          {commitResult && commitResult.jobId === activeJob.id ? (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-800/60 dark:bg-emerald-950/40">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-emerald-950 dark:text-emerald-100">
                  {t("commitSuccessTitle")}
                </h3>
                <p className="text-sm leading-relaxed text-emerald-900 dark:text-emerald-200">
                  {t("commitSuccessSummary", {
                    inserted: commitResult.insertedCount,
                    skipped: commitResult.skippedErrorRows,
                  })}
                </p>
              </div>
              <Link
                href={importedRecordsHref(commitResult.importType, locale)}
                className="inline-flex items-center rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                {t(`viewImported.${commitResult.importType}`)}
              </Link>
            </div>
          ) : activeJob.status === "COMMITTED" ? (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-800/60 dark:bg-emerald-950/40">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-emerald-950 dark:text-emerald-100">
                  {t("commitSuccessTitle")}
                </h3>
                <p className="text-sm leading-relaxed text-emerald-900 dark:text-emerald-200">
                  {t("commitSuccessSummary", {
                    inserted: activeJob.valid_rows,
                    skipped: activeJob.error_rows,
                  })}
                </p>
              </div>
              <Link
                href={importedRecordsHref(activeJob.import_type, locale)}
                className="inline-flex items-center rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                {t(`viewImported.${activeJob.import_type}`)}
              </Link>
            </div>
          ) : activeJob.status === "EXPIRED" ? (
            <div className="rounded-xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm leading-relaxed text-stone-700 dark:border-stone-800 dark:bg-stone-800/50 dark:text-stone-300">
              {t("expiredJobNotice")}
            </div>
          ) : activeJob.valid_rows === 0 ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm leading-relaxed text-rose-900 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-200">
              {t("noValidRowsNotice")}
            </div>
          ) : (
            <div className="space-y-4">
              <fieldset className="space-y-2.5">
                <legend className="text-sm font-medium text-stone-800 dark:text-stone-200">
                  {t("commitModeLabel")}
                </legend>

                <div className="grid gap-3 md:grid-cols-2">
                  {/* Option A: ALL_OR_NOTHING */}
                  <label
                    className={`flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                      activeJob.error_rows > 0
                        ? "cursor-not-allowed border-stone-200 bg-stone-50/70 opacity-75 dark:border-stone-800 dark:bg-stone-800/40"
                        : commitMode === "ALL_OR_NOTHING"
                          ? "cursor-pointer border-amber-700 bg-amber-50/50 dark:border-amber-500 dark:bg-amber-950/40"
                          : "cursor-pointer border-stone-200 bg-white hover:border-stone-300 dark:border-stone-800 dark:bg-stone-900 dark:hover:border-stone-600"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="radio"
                        name="commit-mode"
                        value="ALL_OR_NOTHING"
                        checked={commitMode === "ALL_OR_NOTHING"}
                        disabled={activeJob.error_rows > 0 || committing}
                        onChange={() => {
                          setCommitMode("ALL_OR_NOTHING");
                          setCommitError(null);
                        }}
                        className="mt-1 h-4 w-4 accent-amber-800 dark:accent-amber-500"
                      />
                      <div className="space-y-1">
                        <span className="block text-sm font-semibold text-stone-900 dark:text-stone-100">
                          {t("modeAllOrNothing")}
                        </span>
                        <p className="text-xs leading-relaxed text-stone-600 dark:text-stone-400">
                          {t("modeAllOrNothingDesc")}
                        </p>
                        {activeJob.error_rows > 0 && (
                          <p className="text-xs leading-relaxed font-medium text-rose-800 dark:text-rose-300">
                            {t("modeAllOrNothingDisabledHint", {
                              errors: activeJob.error_rows,
                            })}
                          </p>
                        )}
                      </div>
                    </div>
                  </label>

                  {/* Option B: VALID_ONLY */}
                  <label
                    className={`flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                      commitMode === "VALID_ONLY"
                        ? "cursor-pointer border-amber-700 bg-amber-50/50 dark:border-amber-500 dark:bg-amber-950/40"
                        : "cursor-pointer border-stone-200 bg-white hover:border-stone-300 dark:border-stone-800 dark:bg-stone-900 dark:hover:border-stone-600"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="radio"
                        name="commit-mode"
                        value="VALID_ONLY"
                        checked={commitMode === "VALID_ONLY"}
                        disabled={committing}
                        onChange={() => {
                          setCommitMode("VALID_ONLY");
                          setCommitError(null);
                        }}
                        className="mt-1 h-4 w-4 accent-amber-800 dark:accent-amber-500"
                      />
                      <div className="space-y-1">
                        <span className="block text-sm font-semibold text-stone-900 dark:text-stone-100">
                          {t("modeValidOnly")}
                        </span>
                        <p className="text-xs leading-relaxed text-stone-600 dark:text-stone-400">
                          {t("modeValidOnlyDesc", {
                            valid: activeJob.valid_rows,
                            errors: activeJob.error_rows,
                          })}
                        </p>
                      </div>
                    </div>
                  </label>
                </div>
              </fieldset>

              {commitError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm leading-relaxed text-rose-900 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-200"
                >
                  {commitError}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleCommit}
                  disabled={
                    committing ||
                    (commitMode === "ALL_OR_NOTHING" &&
                      activeJob.error_rows > 0)
                  }
                  className="rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                >
                  {committing
                    ? t("committing")
                    : t("commitButton", { count: activeJob.valid_rows })}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Section 5: Recent Campus Import Jobs */}
      <ImportHistoryTable
        jobs={recentJobs}
        activeJobId={activeJob?.id ?? null}
        inspectingJobId={inspectingJobId}
        inspectError={inspectError}
        onInspectJob={handleInspectJob}
      />
    </div>
  );
}
