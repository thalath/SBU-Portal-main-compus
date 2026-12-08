"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { z } from "zod";
import {
  getSectionGradesExportCsvUrl,
  saveDraftGrades,
  submitSectionGrades,
  type GradeStatus,
  type LetterGrade,
  type SectionGradeSheetResponse,
  type SectionRosterGradeItem,
} from "@/lib/api-client";

const LETTER_GRADES: readonly LetterGrade[] = [
  "A",
  "A-",
  "B+",
  "B",
  "B-",
  "C+",
  "C",
  "C-",
  "D+",
  "D",
  "F",
  "W",
  "I",
];

const GRADE_POINT_MAP: Record<LetterGrade, string | null> = {
  A: "4.0",
  "A-": "3.7",
  "B+": "3.3",
  B: "3.0",
  "B-": "2.7",
  "C+": "2.3",
  C: "2.0",
  "C-": "1.7",
  "D+": "1.3",
  D: "1.0",
  F: "0.0",
  W: null,
  I: null,
};

const draftPayloadSchema = z.object({
  grades: z
    .array(
      z.object({
        enrollment_id: z.string().uuid(),
        letter_grade: z.enum([
          "A",
          "A-",
          "B+",
          "B",
          "B-",
          "C+",
          "C",
          "C-",
          "D+",
          "D",
          "F",
          "W",
          "I",
        ]),
      }),
    )
    .min(1),
});

function statusBadgeClass(status: GradeStatus): string {
  switch (status) {
    case "DRAFT":
      return "bg-amber-100 text-amber-900 ring-1 ring-amber-200";
    case "SUBMITTED":
      return "bg-sky-100 text-sky-900 ring-1 ring-sky-200";
    case "PUBLISHED_LOCKED":
      return "bg-emerald-100 text-emerald-900 ring-1 ring-emerald-200";
  }
}

function buildInitialGradeMap(
  items: SectionRosterGradeItem[],
): Record<string, LetterGrade | ""> {
  const map: Record<string, LetterGrade | ""> = {};
  for (const item of items) {
    map[item.enrollment_id] = item.grade?.letter_grade ?? "";
  }
  return map;
}

function formatDateTime(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat(locale === "km" ? "km-KH" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Phnom_Penh",
  }).format(date);
}

interface SectionGradesClientProps {
  initialSheet: SectionGradeSheetResponse | null;
  initialError?: string | null;
}

export function SectionGradesClient({
  initialSheet,
  initialError = null,
}: SectionGradesClientProps) {
  const locale = useLocale();
  const router = useRouter();
  const t = useTranslations("instructorGrades");
  const tAcademic = useTranslations("academic");
  const tExports = useTranslations("csvExports");

  const [sheet, setSheet] = useState<SectionGradeSheetResponse | null>(
    initialSheet,
  );
  const [gradeMap, setGradeMap] = useState<Record<string, LetterGrade | "">>(
    () => buildInitialGradeMap(initialSheet?.items ?? []),
  );
  const [bannerError, setBannerError] = useState<string | null>(initialError);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [submittingFinal, setSubmittingFinal] = useState(false);
  const [submitModalOpen, setSubmitModalOpen] = useState(false);

  const isDraft = sheet?.section.grade_status === "DRAFT";

  const hasUnsavedChanges = useMemo(() => {
    if (!sheet) {
      return false;
    }
    return sheet.items.some((item) => {
      const saved = item.grade?.letter_grade ?? "";
      const current = gradeMap[item.enrollment_id] ?? "";
      return saved !== current;
    });
  }, [sheet, gradeMap]);

  const missingEnrolledCount = useMemo(() => {
    if (!sheet) {
      return 0;
    }
    return sheet.items.filter(
      (item) =>
        item.enrollment_status === "ENROLLED" && !gradeMap[item.enrollment_id],
    ).length;
  }, [sheet, gradeMap]);

  function mapErrorMessage(errorCode: string | undefined, fallback?: string) {
    if (errorCode === "deadline_passed") {
      return t("deadlinePassedError");
    }
    if (errorCode === "incomplete_grades") {
      return t("incompleteGradesError");
    }
    if (errorCode === "grades_submitted") {
      return t("submittedBanner");
    }
    if (errorCode === "grades_locked") {
      return t("lockedBanner");
    }
    return fallback || t("saveError");
  }

  function handleGradeChange(enrollmentId: string, value: string) {
    setBannerError(null);
    setBannerSuccess(null);
    setGradeMap((prev) => ({
      ...prev,
      [enrollmentId]: value as LetterGrade | "",
    }));
  }

  async function persistSelectedGrades(): Promise<boolean> {
    if (!sheet) {
      return false;
    }
    const entries = sheet.items
      .map((item) => {
        const letter = gradeMap[item.enrollment_id];
        return letter
          ? { enrollment_id: item.enrollment_id, letter_grade: letter }
          : null;
      })
      .filter(
        (
          entry,
        ): entry is { enrollment_id: string; letter_grade: LetterGrade } =>
          entry !== null,
      );

    const parsed = draftPayloadSchema.safeParse({ grades: entries });
    if (!parsed.success) {
      setBannerError(t("noChangesToSave"));
      return false;
    }

    const result = await saveDraftGrades(sheet.section.id, parsed.data);
    if (!result.ok || !("section" in result.data)) {
      const errCode = "error" in result.data ? result.data.error : undefined;
      const errMsg = "message" in result.data ? result.data.message : undefined;
      setBannerError(mapErrorMessage(errCode, errMsg));
      return false;
    }

    setSheet(result.data);
    setGradeMap(buildInitialGradeMap(result.data.items));
    return true;
  }

  async function handleSaveDraft() {
    if (!sheet || !isDraft) {
      return;
    }
    setBannerError(null);
    setBannerSuccess(null);
    setSavingDraft(true);
    try {
      const ok = await persistSelectedGrades();
      if (ok) {
        setBannerSuccess(t("draftSaved"));
        router.refresh();
      }
    } catch {
      setBannerError(t("saveError"));
    } finally {
      setSavingDraft(false);
    }
  }

  function handleOpenSubmitModal() {
    if (!sheet || !isDraft) {
      return;
    }
    setBannerError(null);
    setBannerSuccess(null);
    if (missingEnrolledCount > 0) {
      setBannerError(t("incompleteGradesError"));
      return;
    }
    setSubmitModalOpen(true);
  }

  async function handleConfirmSubmit() {
    if (!sheet || !isDraft) {
      return;
    }
    setBannerError(null);
    setBannerSuccess(null);
    setSubmittingFinal(true);
    try {
      if (hasUnsavedChanges) {
        const savedOk = await persistSelectedGrades();
        if (!savedOk) {
          setSubmitModalOpen(false);
          return;
        }
      }

      const result = await submitSectionGrades(sheet.section.id);
      if (!result.ok || !("section" in result.data)) {
        const errCode = "error" in result.data ? result.data.error : undefined;
        const errMsg =
          "message" in result.data ? result.data.message : undefined;
        setBannerError(mapErrorMessage(errCode, errMsg));
        setSubmitModalOpen(false);
        return;
      }

      setSheet(result.data);
      setGradeMap(buildInitialGradeMap(result.data.items));
      setSubmitModalOpen(false);
      setBannerSuccess(t("submittedSuccess"));
      router.refresh();
    } catch {
      setBannerError(t("saveError"));
      setSubmitModalOpen(false);
    } finally {
      setSubmittingFinal(false);
    }
  }

  if (!sheet) {
    return (
      <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-6 shadow-xs sm:p-8">
        <Link
          href={`/${locale}/instructor/sections`}
          className="inline-flex items-center text-sm font-medium text-amber-800 hover:underline"
        >
          ← {t("backToSections")}
        </Link>
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {bannerError ?? t("loadSheetError")}
        </div>
      </section>
    );
  }

  const { section, items } = sheet;
  const courseTitle =
    locale === "km"
      ? section.course.title_kh || section.course.title_en
      : section.course.title_en || section.course.title_kh;
  const daysText = section.days_of_week
    .map((day) => tAcademic(`days.${day}`))
    .join(", ");
  const roomText = section.room
    ? tAcademic("roomLabel", { room: section.room })
    : tAcademic("roomTba");

  return (
    <section className="space-y-6 rounded-2xl border border-stone-200 bg-white p-6 shadow-xs sm:p-8">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={`/${locale}/instructor/sections`}
            className="inline-flex items-center text-sm font-medium text-amber-800 hover:underline"
          >
            ← {t("backToSections")}
          </Link>
          <a
            href={getSectionGradesExportCsvUrl(section.id)}
            download
            title={tExports("utf8BomNotice")}
            className="rounded-lg border border-stone-300 bg-white px-3.5 py-1.5 text-sm font-semibold text-stone-700 transition-colors hover:bg-stone-100"
          >
            {tExports("exportGradesCsv")}
          </a>
        </div>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
              {section.course.course_code} • {section.section_code} •{" "}
              {tAcademic("creditsShort", { credits: section.course.credits })}
            </p>
            <h1 className="mt-1 text-2xl font-bold text-stone-900">
              {courseTitle}
            </h1>
            <p className="mt-1 text-sm text-stone-600">
              {tAcademic("semesterLabel", {
                year: section.semester.academic_year,
                term: section.semester.term_number,
              })}{" "}
              • {tAcademic(`shifts.${section.shift}`)} • {daysText}{" "}
              {section.start_time}–{section.end_time} • {roomText}
            </p>
          </div>

          <div className="flex flex-col items-start gap-1.5 sm:items-end">
            <span
              className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${statusBadgeClass(section.grade_status)}`}
            >
              {tAcademic(`gradeStatus.${section.grade_status}`)}
            </span>
            <p className="text-xs text-stone-500">
              {t("deadlineLabel")}:{" "}
              <span className="font-medium text-stone-700">
                {formatDateTime(
                  section.semester.grade_submission_deadline,
                  locale,
                )}
              </span>
            </p>
          </div>
        </div>
      </div>

      {section.grade_status === "SUBMITTED" && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
          {t("submittedBanner")}
        </div>
      )}

      {section.grade_status === "PUBLISHED_LOCKED" && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {t("lockedBanner")}
        </div>
      )}

      {bannerError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {bannerError}
        </div>
      )}

      {bannerSuccess && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {bannerSuccess}
        </div>
      )}

      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50 px-6 py-10 text-center text-sm text-stone-600">
          {t("emptyRoster")}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-stone-200">
          <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
            <thead className="bg-stone-50 text-xs font-semibold uppercase tracking-wide text-stone-600">
              <tr>
                <th className="px-4 py-3">{t("columns.studentCode")}</th>
                <th className="px-4 py-3">{t("columns.studentName")}</th>
                <th className="px-4 py-3">{t("columns.studentType")}</th>
                <th className="px-4 py-3">{t("columns.enrollmentStatus")}</th>
                <th className="px-4 py-3">{t("columns.letterGrade")}</th>
                <th className="px-4 py-3">{t("columns.gradePoints")}</th>
                <th className="px-4 py-3">{t("columns.updatedAt")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200 bg-white">
              {items.map((item) => {
                const selectedLetter = gradeMap[item.enrollment_id] ?? "";
                const displayPoints = selectedLetter
                  ? (GRADE_POINT_MAP[selectedLetter] ?? "—")
                  : "—";
                const primaryName =
                  locale === "km"
                    ? item.student.full_name_kh || item.student.full_name_en
                    : item.student.full_name_en || item.student.full_name_kh;
                const secondaryName =
                  locale === "km"
                    ? item.student.full_name_en
                    : item.student.full_name_kh;

                return (
                  <tr
                    key={item.enrollment_id}
                    className="hover:bg-stone-50/70"
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-stone-800">
                      {item.student.student_code}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-stone-900">
                        {primaryName}
                      </div>
                      {secondaryName && secondaryName !== primaryName && (
                        <div className="text-xs text-stone-500">
                          {secondaryName}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-stone-700">
                      {tAcademic(`studentTypes.${item.student.student_type}`)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-stone-700">
                      {tAcademic(`enrollmentStatus.${item.enrollment_status}`)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <select
                        aria-label={`${item.student.student_code} ${t("columns.letterGrade")}`}
                        value={selectedLetter}
                        disabled={!isDraft || savingDraft || submittingFinal}
                        onChange={(e) =>
                          handleGradeChange(item.enrollment_id, e.target.value)
                        }
                        className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-sm font-semibold text-stone-900 focus:border-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-200 disabled:cursor-not-allowed disabled:bg-stone-100 disabled:text-stone-500"
                      >
                        <option value="">{t("selectGrade")}</option>
                        {LETTER_GRADES.map((grade) => (
                          <option key={grade} value={grade}>
                            {grade}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-sm text-stone-800">
                      {displayPoints}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-stone-500">
                      {item.grade
                        ? formatDateTime(item.grade.updated_at, locale)
                        : t("notGraded")}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {isDraft && items.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 pt-4">
          <p className="text-xs text-stone-600">
            {t("rosterProgress", {
              graded: items.filter((i) => Boolean(gradeMap[i.enrollment_id]))
                .length,
              total: items.length,
            })}
          </p>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleSaveDraft}
              disabled={savingDraft || submittingFinal}
              className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-800 transition-colors hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {savingDraft ? t("savingDraft") : t("saveDraft")}
            </button>
            <button
              type="button"
              onClick={handleOpenSubmitModal}
              disabled={savingDraft || submittingFinal}
              className="rounded-lg bg-amber-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-amber-900 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submittingFinal ? t("submittingFinal") : t("submitFinal")}
            </button>
          </div>
        </div>
      )}

      {submitModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-xl"
          >
            <h2 className="text-lg font-bold text-stone-900">
              {t("submitModal.title")}
            </h2>
            <p className="mt-2 text-sm text-stone-600">
              {t("submitModal.description", {
                course: section.course.course_code,
                section: section.section_code,
              })}
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setSubmitModalOpen(false)}
                disabled={submittingFinal}
                className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-60"
              >
                {t("submitModal.cancel")}
              </button>
              <button
                type="button"
                onClick={handleConfirmSubmit}
                disabled={submittingFinal}
                className="rounded-lg bg-amber-800 px-4 py-2 text-sm font-medium text-white hover:bg-amber-900 disabled:opacity-60"
              >
                {submittingFinal
                  ? t("submitModal.confirming")
                  : t("submitModal.confirm")}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
