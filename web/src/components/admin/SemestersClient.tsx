"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { z } from "zod";
import {
  createSemester,
  updateSemester,
  type Semester,
  type SemesterStatus,
} from "@/lib/api-client";

interface SemestersClientProps {
  initialSemesters: Semester[];
  initialError?: string | null;
}

const ACADEMIC_YEAR_REGEX = /^(\d{4})-(\d{4})$/;

function isValidAcademicYear(value: string): boolean {
  const match = ACADEMIC_YEAR_REGEX.exec(value.trim());
  if (!match) return false;
  return Number(match[2]) === Number(match[1]) + 1;
}

function isoToPhnomPenhInput(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  // Asia/Phnom_Penh is fixed UTC+07:00 (no DST).
  const pp = new Date(dt.getTime() + 7 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pp.getUTCFullYear()}-${pad(pp.getUTCMonth() + 1)}-${pad(pp.getUTCDate())}T${pad(pp.getUTCHours())}:${pad(pp.getUTCMinutes())}`;
}

function phnomPenhInputToIso(localVal: string): string {
  const trimmed = localVal.trim();
  if (!trimmed) return "";
  return trimmed.length === 16 ? `${trimmed}:00+07:00` : `${trimmed}+07:00`;
}

function formatDeadlineDisplay(iso: string, locale: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return new Intl.DateTimeFormat(locale === "km" ? "km-KH" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Phnom_Penh",
  }).format(dt);
}

function statusBadgeClass(status: SemesterStatus): string {
  switch (status) {
    case "ACTIVE":
      return "bg-emerald-100 text-emerald-800";
    case "UPCOMING":
      return "bg-sky-100 text-sky-800";
    case "CLOSED":
      return "bg-stone-200 text-stone-700";
  }
}

export function SemestersClient({
  initialSemesters,
  initialError = null,
}: SemestersClientProps) {
  const locale = useLocale();
  const router = useRouter();
  const t = useTranslations("adminSemesters");
  const tAcad = useTranslations("academic");

  const [semesters, setSemesters] = useState<Semester[]>(initialSemesters);
  const [statusFilter, setStatusFilter] = useState<"" | SemesterStatus>("");
  const [yearFilter, setYearFilter] = useState("");
  const [bannerError, setBannerError] = useState<string | null>(initialError);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [academicYear, setAcademicYear] = useState("2026-2027");
  const [termNumber, setTermNumber] = useState<1 | 2>(1);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [deadlineLocal, setDeadlineLocal] = useState("");
  const [status, setStatus] = useState<SemesterStatus>("UPCOMING");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [modalError, setModalError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const semesterSchema = z
    .object({
      academic_year: z
        .string()
        .trim()
        .refine(isValidAcademicYear, t("validation.academicYearInvalid")),
      term_number: z.union([z.literal(1), z.literal(2)]),
      start_date: z.string().min(1, t("validation.dateRangeInvalid")),
      end_date: z.string().min(1, t("validation.dateRangeInvalid")),
      deadline_local: z.string().min(1, t("validation.deadlineRequired")),
      status: z.enum(["UPCOMING", "ACTIVE", "CLOSED"]),
    })
    .refine((data) => data.end_date >= data.start_date, {
      path: ["end_date"],
      message: t("validation.dateRangeInvalid"),
    });

  const filteredSemesters = useMemo(() => {
    const q = yearFilter.trim().toLowerCase();
    return semesters.filter((sem) => {
      if (statusFilter && sem.status !== statusFilter) return false;
      if (q && !sem.academic_year.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [semesters, statusFilter, yearFilter]);

  function openCreateModal() {
    setEditingId(null);
    setAcademicYear("2026-2027");
    setTermNumber(1);
    setStartDate("2026-10-01");
    setEndDate("2027-02-15");
    setDeadlineLocal("2027-02-22T17:00");
    setStatus("ACTIVE");
    setFieldErrors({});
    setModalError(null);
    setModalOpen(true);
  }

  function openEditModal(sem: Semester) {
    setEditingId(sem.id);
    setAcademicYear(sem.academic_year);
    setTermNumber(sem.term_number);
    setStartDate(sem.start_date);
    setEndDate(sem.end_date);
    setDeadlineLocal(isoToPhnomPenhInput(sem.grade_submission_deadline));
    setStatus(sem.status);
    setFieldErrors({});
    setModalError(null);
    setModalOpen(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setModalError(null);
    setBannerError(null);
    setBannerSuccess(null);

    const parsed = semesterSchema.safeParse({
      academic_year: academicYear,
      term_number: termNumber,
      start_date: startDate,
      end_date: endDate,
      deadline_local: deadlineLocal,
      status,
    });

    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "");
        if (key && !next[key]) {
          next[key] = issue.message;
        }
      }
      setFieldErrors(next);
      return;
    }

    setFieldErrors({});
    setSaving(true);
    try {
      const payload = {
        academic_year: parsed.data.academic_year,
        term_number: parsed.data.term_number,
        start_date: parsed.data.start_date,
        end_date: parsed.data.end_date,
        grade_submission_deadline: phnomPenhInputToIso(
          parsed.data.deadline_local,
        ),
        status: parsed.data.status,
      };
      const result = editingId
        ? await updateSemester(editingId, payload)
        : await createSemester(payload);

      if (result.status === 401) {
        router.push(`/${locale}/login`);
        router.refresh();
        return;
      }
      if (result.status === 409) {
        setModalError(t("errors.duplicateSemester"));
        return;
      }
      if (!result.ok || !("semester" in result.data)) {
        setModalError(t("errors.saveFailed"));
        return;
      }

      const saved = result.data.semester;
      setSemesters((prev) =>
        editingId
          ? prev.map((s) => (s.id === saved.id ? saved : s))
          : [saved, ...prev].sort((a, b) =>
              b.start_date.localeCompare(a.start_date),
            ),
      );
      setModalOpen(false);
      setBannerSuccess(
        editingId ? t("updatedSuccess") : t("createdSuccess"),
      );
    } catch {
      setModalError(t("errors.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-stone-900">{t("title")}</h1>
            <p className="mt-1 text-sm text-stone-600">{t("subtitle")}</p>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="rounded-lg bg-amber-800 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-amber-900"
          >
            + {t("createButton")}
          </button>
        </div>

        {bannerError && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {bannerError}
          </div>
        )}
        {bannerSuccess && (
          <div
            role="status"
            className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
          >
            {bannerSuccess}
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <input
            type="search"
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            placeholder={t("yearFilterPlaceholder")}
            className="min-w-[220px] flex-1 rounded-lg border border-stone-300 px-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-700 focus:outline-none"
          />
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as "" | SemesterStatus)
            }
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus:border-amber-700 focus:outline-none"
          >
            <option value="">{t("allStatuses")}</option>
            <option value="ACTIVE">{tAcad("semesterStatus.ACTIVE")}</option>
            <option value="UPCOMING">{tAcad("semesterStatus.UPCOMING")}</option>
            <option value="CLOSED">{tAcad("semesterStatus.CLOSED")}</option>
          </select>
        </div>

        <div className="mt-5 overflow-x-auto">
          <table className="min-w-full divide-y divide-stone-200 text-sm">
            <thead>
              <tr className="bg-stone-50 text-left text-xs font-semibold uppercase tracking-wide text-stone-600">
                <th className="px-4 py-3">{t("columns.semester")}</th>
                <th className="px-4 py-3">{t("columns.dates")}</th>
                <th className="px-4 py-3">{t("columns.deadline")}</th>
                <th className="px-4 py-3">{t("columns.status")}</th>
                <th className="px-4 py-3 text-right">{t("columns.actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filteredSemesters.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-8 text-center text-stone-500"
                  >
                    {t("emptyState")}
                  </td>
                </tr>
              ) : (
                filteredSemesters.map((sem) => (
                  <tr key={sem.id} className="hover:bg-stone-50/70">
                    <td className="px-4 py-3 font-medium text-stone-900">
                      {tAcad("semesterLabel", {
                        year: sem.academic_year,
                        term: sem.term_number,
                      })}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-stone-700">
                      {sem.start_date} → {sem.end_date}
                    </td>
                    <td className="px-4 py-3 text-stone-700">
                      {formatDeadlineDisplay(
                        sem.grade_submission_deadline,
                        locale,
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(sem.status)}`}
                      >
                        {tAcad(`semesterStatus.${sem.status}`)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openEditModal(sem)}
                        className="inline-flex items-center whitespace-nowrap rounded-md border border-stone-300 bg-white px-3 py-1 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100"
                      >
                        {tAcad("edit")}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-stone-900">
              {editingId ? t("editTitle") : t("createTitle")}
            </h2>

            {modalError && (
              <div
                role="alert"
                className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
              >
                {modalError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-stone-700">
                    {t("fields.academicYear")}
                  </label>
                  <input
                    type="text"
                    value={academicYear}
                    onChange={(e) => setAcademicYear(e.target.value)}
                    placeholder={t("fields.academicYearPlaceholder")}
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                  />
                  {fieldErrors.academic_year && (
                    <p className="mt-1 text-xs text-red-600">
                      {fieldErrors.academic_year}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-stone-700">
                    {t("fields.termNumber")}
                  </label>
                  <select
                    value={termNumber}
                    onChange={(e) =>
                      setTermNumber(Number(e.target.value) === 2 ? 2 : 1)
                    }
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                  >
                    <option value={1}>{t("fields.term1")}</option>
                    <option value={2}>{t("fields.term2")}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-stone-700">
                    {t("fields.startDate")}
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-stone-700">
                    {t("fields.endDate")}
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                  />
                  {fieldErrors.end_date && (
                    <p className="mt-1 text-xs text-red-600">
                      {fieldErrors.end_date}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-stone-700">
                  {t("fields.deadline")} (UTC+7)
                </label>
                <input
                  type="datetime-local"
                  value={deadlineLocal}
                  onChange={(e) => setDeadlineLocal(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                />
                {fieldErrors.deadline_local && (
                  <p className="mt-1 text-xs text-red-600">
                    {fieldErrors.deadline_local}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-stone-700">
                  {t("fields.status")}
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as SemesterStatus)}
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                >
                  <option value="UPCOMING">
                    {tAcad("semesterStatus.UPCOMING")}
                  </option>
                  <option value="ACTIVE">
                    {tAcad("semesterStatus.ACTIVE")}
                  </option>
                  <option value="CLOSED">
                    {tAcad("semesterStatus.CLOSED")}
                  </option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  disabled={saving}
                  className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100"
                >
                  {tAcad("cancel")}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-amber-800 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-900 disabled:opacity-60"
                >
                  {saving
                    ? editingId
                      ? tAcad("saving")
                      : tAcad("creating")
                    : editingId
                      ? tAcad("save")
                      : tAcad("create")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
