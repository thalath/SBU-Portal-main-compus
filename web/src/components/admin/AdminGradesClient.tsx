"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { z } from "zod";
import {
  getSectionGrades,
  getSectionGradesExportCsvUrl,
  overrideGrade,
  publishLockSectionGrades,
  returnSectionGrades,
  type GradeStatus,
  type LetterGrade,
  type SectionGradeSheetResponse,
  type SectionRosterGradeItem,
  type SectionSummary,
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

type StatusFilter = "ALL" | GradeStatus;

const FILTER_OPTIONS: readonly StatusFilter[] = [
  "ALL",
  "SUBMITTED",
  "DRAFT",
  "PUBLISHED_LOCKED",
];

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

interface AdminGradesClientProps {
  initialSections: SectionSummary[];
  initialError?: string | null;
}

interface OverrideTarget {
  sectionId: string;
  item: SectionRosterGradeItem;
}

export function AdminGradesClient({
  initialSections,
  initialError = null,
}: AdminGradesClientProps) {
  const locale = useLocale();
  const router = useRouter();
  const t = useTranslations("adminGrades");
  const tAcademic = useTranslations("academic");
  const tExports = useTranslations("csvExports");

  const [sections, setSections] = useState<SectionSummary[]>(initialSections);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [expandedSectionId, setExpandedSectionId] = useState<string | null>(
    null,
  );
  const [sheetsBySection, setSheetsBySection] = useState<
    Record<string, SectionGradeSheetResponse>
  >({});
  const [loadingSectionId, setLoadingSectionId] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(initialError);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  const [returnTarget, setReturnTarget] = useState<SectionSummary | null>(null);
  const [returnComment, setReturnComment] = useState("");
  const [returnBusy, setReturnBusy] = useState(false);

  const [publishTarget, setPublishTarget] = useState<SectionSummary | null>(
    null,
  );
  const [publishBusy, setPublishBusy] = useState(false);

  const [overrideTarget, setOverrideTarget] = useState<OverrideTarget | null>(
    null,
  );
  const [overrideLetter, setOverrideLetter] = useState<LetterGrade>("A");
  const [overrideReason, setOverrideReason] = useState("");
  const [overrideError, setOverrideError] = useState<string | null>(null);
  const [overrideBusy, setOverrideBusy] = useState(false);

  const returnSchema = z.object({
    comment: z.string().trim().max(500).optional(),
  });

  const overrideSchema = z.object({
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
    reason: z
      .string()
      .trim()
      .min(5, t("overrideModal.reasonMinError"))
      .max(500),
  });

  const statusCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      ALL: sections.length,
      DRAFT: 0,
      SUBMITTED: 0,
      PUBLISHED_LOCKED: 0,
    };
    for (const sec of sections) {
      counts[sec.grade_status] += 1;
    }
    return counts;
  }, [sections]);

  const filteredSections = useMemo(() => {
    if (statusFilter === "ALL") {
      return sections;
    }
    return sections.filter((s) => s.grade_status === statusFilter);
  }, [sections, statusFilter]);

  function applyUpdatedSheet(updated: SectionGradeSheetResponse) {
    setSheetsBySection((prev) => ({
      ...prev,
      [updated.section.id]: updated,
    }));
    setSections((prev) =>
      prev.map((sec) =>
        sec.id === updated.section.id ? updated.section : sec,
      ),
    );
  }

  async function handleToggleExpand(sectionId: string) {
    setBannerError(null);
    if (expandedSectionId === sectionId) {
      setExpandedSectionId(null);
      return;
    }
    setExpandedSectionId(sectionId);
    if (sheetsBySection[sectionId]) {
      return;
    }
    setLoadingSectionId(sectionId);
    try {
      const result = await getSectionGrades(sectionId);
      if (result.ok && "section" in result.data) {
        applyUpdatedSheet(result.data);
      } else {
        setBannerError(t("loadSheetError"));
      }
    } catch {
      setBannerError(t("loadSheetError"));
    } finally {
      setLoadingSectionId(null);
    }
  }

  function openReturnModal(section: SectionSummary) {
    setBannerError(null);
    setBannerSuccess(null);
    setReturnComment("");
    setReturnTarget(section);
  }

  async function handleConfirmReturn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!returnTarget) {
      return;
    }
    const parsed = returnSchema.safeParse({ comment: returnComment });
    if (!parsed.success) {
      setBannerError(t("actionError"));
      return;
    }

    setReturnBusy(true);
    setBannerError(null);
    setBannerSuccess(null);
    try {
      const cleanedComment = parsed.data.comment || undefined;
      const result = await returnSectionGrades(
        returnTarget.id,
        cleanedComment ? { comment: cleanedComment } : {},
      );
      if (result.ok && "section" in result.data) {
        applyUpdatedSheet(result.data);
        setReturnTarget(null);
        setBannerSuccess(t("returnedSuccess"));
        router.refresh();
      } else {
        const msg =
          "message" in result.data && result.data.message
            ? result.data.message
            : t("actionError");
        setBannerError(msg);
        setReturnTarget(null);
      }
    } catch {
      setBannerError(t("actionError"));
      setReturnTarget(null);
    } finally {
      setReturnBusy(false);
    }
  }

  function openPublishModal(section: SectionSummary) {
    setBannerError(null);
    setBannerSuccess(null);
    setPublishTarget(section);
  }

  async function handleConfirmPublish() {
    if (!publishTarget) {
      return;
    }
    setPublishBusy(true);
    setBannerError(null);
    setBannerSuccess(null);
    try {
      const result = await publishLockSectionGrades(publishTarget.id);
      if (result.ok && "section" in result.data) {
        applyUpdatedSheet(result.data);
        setPublishTarget(null);
        setBannerSuccess(t("publishedSuccess"));
        router.refresh();
      } else {
        const msg =
          "message" in result.data && result.data.message
            ? result.data.message
            : t("actionError");
        setBannerError(msg);
        setPublishTarget(null);
      }
    } catch {
      setBannerError(t("actionError"));
      setPublishTarget(null);
    } finally {
      setPublishBusy(false);
    }
  }

  function openOverrideModal(sectionId: string, item: SectionRosterGradeItem) {
    if (!item.grade) {
      return;
    }
    setBannerError(null);
    setBannerSuccess(null);
    setOverrideError(null);
    setOverrideLetter(item.grade.letter_grade);
    setOverrideReason("");
    setOverrideTarget({ sectionId, item });
  }

  async function handleConfirmOverride(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!overrideTarget || !overrideTarget.item.grade) {
      return;
    }
    setOverrideError(null);

    const parsed = overrideSchema.safeParse({
      letter_grade: overrideLetter,
      reason: overrideReason,
    });
    if (!parsed.success) {
      setOverrideError(
        parsed.error.issues[0]?.message ?? t("overrideModal.reasonMinError"),
      );
      return;
    }

    setOverrideBusy(true);
    try {
      const result = await overrideGrade(
        overrideTarget.item.grade.id,
        parsed.data,
      );
      if (result.ok && "grade" in result.data) {
        const updatedGrade = result.data.grade;
        setSheetsBySection((prev) => {
          const existing = prev[overrideTarget.sectionId];
          if (!existing) {
            return prev;
          }
          return {
            ...prev,
            [overrideTarget.sectionId]: {
              ...existing,
              items: existing.items.map((row) => {
                if (row.enrollment_id !== overrideTarget.item.enrollment_id) {
                  return row;
                }
                return {
                  ...row,
                  enrollment_status:
                    updatedGrade.letter_grade === "W"
                      ? "WITHDRAWN"
                      : "COMPLETED",
                  grade: {
                    id: updatedGrade.id,
                    letter_grade: updatedGrade.letter_grade,
                    grade_points: updatedGrade.grade_points,
                    is_published: updatedGrade.is_published,
                    submitted_at: updatedGrade.submitted_at,
                    locked_at: updatedGrade.locked_at,
                    updated_at: updatedGrade.updated_at,
                  },
                };
              }),
            },
          };
        });
        setOverrideTarget(null);
        setBannerSuccess(t("overrideSuccess"));
        router.refresh();
      } else {
        const msg =
          "message" in result.data && result.data.message
            ? result.data.message
            : t("actionError");
        setOverrideError(msg);
      }
    } catch {
      setOverrideError(t("actionError"));
    } finally {
      setOverrideBusy(false);
    }
  }

  return (
    <section className="space-y-6 rounded-2xl border border-stone-200 bg-white p-6 shadow-xs sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">{t("title")}</h1>
          <p className="mt-1 text-sm text-stone-600">{t("subtitle")}</p>
        </div>

        <div
          role="group"
          aria-label={t("filterLabel")}
          className="flex flex-wrap gap-2"
        >
          {FILTER_OPTIONS.map((option) => {
            const label =
              option === "ALL"
                ? t("allStatuses")
                : tAcademic(`gradeStatus.${option}`);
            const isSelected = statusFilter === option;
            return (
              <button
                key={option}
                type="button"
                onClick={() => setStatusFilter(option)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  isSelected
                    ? "bg-amber-800 text-white"
                    : "border border-stone-300 bg-white text-stone-700 hover:bg-stone-100"
                }`}
              >
                <span>{label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-xs ${
                    isSelected
                      ? "bg-amber-700 text-white"
                      : "bg-stone-100 text-stone-600"
                  }`}
                >
                  {statusCounts[option]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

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

      {filteredSections.length === 0 ? (
        <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50 px-6 py-10 text-center text-sm text-stone-600">
          {t("emptySections")}
        </div>
      ) : (
        <div className="space-y-4">
          {filteredSections.map((section) => {
            const isExpanded = expandedSectionId === section.id;
            const sheet = sheetsBySection[section.id];
            const isLoadingSheet = loadingSectionId === section.id;
            const courseTitle =
              locale === "km"
                ? section.course.title_kh || section.course.title_en
                : section.course.title_en || section.course.title_kh;
            const instructorName = section.instructor
              ? locale === "km"
                ? section.instructor.full_name_kh ||
                  section.instructor.full_name_en
                : section.instructor.full_name_en ||
                  section.instructor.full_name_kh
              : tAcademic("unassignedInstructor");
            const daysText = section.days_of_week
              .map((day) => tAcademic(`days.${day}`))
              .join(", ");
            const roomText = section.room
              ? tAcademic("roomLabel", { room: section.room })
              : tAcademic("roomTba");

            return (
              <article
                key={section.id}
                className="overflow-hidden rounded-xl border border-stone-200 bg-white"
              >
                <div className="flex flex-wrap items-center justify-between gap-4 bg-stone-50/70 p-4 sm:px-5">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                        {section.course.course_code} • {section.section_code} •{" "}
                        {tAcademic("creditsShort", {
                          credits: section.course.credits,
                        })}
                      </span>
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(section.grade_status)}`}
                      >
                        {tAcademic(`gradeStatus.${section.grade_status}`)}
                      </span>
                    </div>

                    <h2 className="text-base font-bold text-stone-900">
                      {courseTitle}
                    </h2>

                    <p className="text-xs text-stone-600">
                      {tAcademic("semesterLabel", {
                        year: section.semester.academic_year,
                        term: section.semester.term_number,
                      })}{" "}
                      • {tAcademic(`shifts.${section.shift}`)} • {daysText}{" "}
                      {section.start_time}–{section.end_time} • {roomText}
                    </p>
                    <p className="text-xs text-stone-600">
                      <span className="text-stone-500">
                        {t("instructorLabel")}:{" "}
                      </span>
                      <span className="font-medium text-stone-800">
                        {instructorName}
                      </span>
                      <span className="mx-2 text-stone-300">|</span>
                      <span className="font-medium text-stone-800">
                        {t("rosterProgress", {
                          graded: section.graded_count,
                          total: section.enrolled_count,
                        })}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={getSectionGradesExportCsvUrl(section.id)}
                      download
                      title={tExports("utf8BomNotice")}
                      className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100"
                    >
                      {tExports("exportGradesCsv")}
                    </a>
                    {section.grade_status === "SUBMITTED" && (
                      <>
                        <button
                          type="button"
                          onClick={() => openReturnModal(section)}
                          className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100"
                        >
                          {t("returnToInstructor")}
                        </button>
                        <button
                          type="button"
                          onClick={() => openPublishModal(section)}
                          className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-800"
                        >
                          {t("publishAndLock")}
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => handleToggleExpand(section.id)}
                      className="rounded-lg bg-amber-800 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-amber-900"
                    >
                      {isExpanded ? t("collapseGrades") : t("expandGrades")}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-stone-200 p-4 sm:px-5">
                    {isLoadingSheet ? (
                      <p className="py-4 text-center text-sm text-stone-500">
                        {t("loadingGrades")}
                      </p>
                    ) : !sheet || sheet.items.length === 0 ? (
                      <p className="py-4 text-center text-sm text-stone-500">
                        {t("emptyRoster")}
                      </p>
                    ) : (
                      <div className="overflow-x-auto rounded-lg border border-stone-200">
                        <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
                          <thead className="bg-stone-50 text-xs font-semibold uppercase tracking-wide text-stone-600">
                            <tr>
                              <th className="px-3.5 py-2.5">
                                {t("columns.studentCode")}
                              </th>
                              <th className="px-3.5 py-2.5">
                                {t("columns.studentName")}
                              </th>
                              <th className="px-3.5 py-2.5">
                                {t("columns.studentType")}
                              </th>
                              <th className="px-3.5 py-2.5">
                                {t("columns.enrollmentStatus")}
                              </th>
                              <th className="px-3.5 py-2.5">
                                {t("columns.letterGrade")}
                              </th>
                              <th className="px-3.5 py-2.5">
                                {t("columns.gradePoints")}
                              </th>
                              <th className="px-3.5 py-2.5 text-right">
                                {t("columns.actions")}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-stone-200 bg-white">
                            {sheet.items.map((item) => {
                              const primaryName =
                                locale === "km"
                                  ? item.student.full_name_kh ||
                                    item.student.full_name_en
                                  : item.student.full_name_en ||
                                    item.student.full_name_kh;
                              const secondaryName =
                                locale === "km"
                                  ? item.student.full_name_en
                                  : item.student.full_name_kh;
                              const canOverride =
                                section.grade_status === "PUBLISHED_LOCKED" &&
                                item.grade !== null &&
                                item.grade.is_published;

                              return (
                                <tr
                                  key={item.enrollment_id}
                                  className="hover:bg-stone-50/70"
                                >
                                  <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-xs font-semibold text-stone-800">
                                    {item.student.student_code}
                                  </td>
                                  <td className="px-3.5 py-2.5">
                                    <div className="font-medium text-stone-900">
                                      {primaryName}
                                    </div>
                                    {secondaryName &&
                                      secondaryName !== primaryName && (
                                        <div className="text-xs text-stone-500">
                                          {secondaryName}
                                        </div>
                                      )}
                                  </td>
                                  <td className="whitespace-nowrap px-3.5 py-2.5 text-xs text-stone-700">
                                    {tAcademic(
                                      `studentTypes.${item.student.student_type}`,
                                    )}
                                  </td>
                                  <td className="whitespace-nowrap px-3.5 py-2.5 text-xs text-stone-700">
                                    {tAcademic(
                                      `enrollmentStatus.${item.enrollment_status}`,
                                    )}
                                  </td>
                                  <td className="whitespace-nowrap px-3.5 py-2.5 font-semibold text-stone-900">
                                    {item.grade?.letter_grade ?? (
                                      <span className="font-normal text-stone-400">
                                        {t("notGraded")}
                                      </span>
                                    )}
                                  </td>
                                  <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-sm text-stone-800">
                                    {item.grade?.grade_points ?? "—"}
                                  </td>
                                  <td className="whitespace-nowrap px-3.5 py-2.5 text-right">
                                    {canOverride ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          openOverrideModal(section.id, item)
                                        }
                                        className="inline-flex items-center whitespace-nowrap rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100"
                                      >
                                        {t("overrideGrade")}
                                      </button>
                                    ) : (
                                      <span className="text-xs text-stone-400">
                                        —
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {returnTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-xl"
          >
            <h2 className="text-lg font-bold text-stone-900">
              {t("returnModal.title")}
            </h2>
            <p className="mt-2 text-sm text-stone-600">
              {t("returnModal.description", {
                course: returnTarget.course.course_code,
                section: returnTarget.section_code,
              })}
            </p>
            <form onSubmit={handleConfirmReturn} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="return-comment"
                  className="block text-sm font-medium text-stone-700"
                >
                  {t("returnModal.commentLabel")}
                </label>
                <textarea
                  id="return-comment"
                  rows={3}
                  maxLength={500}
                  value={returnComment}
                  onChange={(e) => setReturnComment(e.target.value)}
                  placeholder={t("returnModal.commentPlaceholder")}
                  className="mt-1.5 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-200"
                />
              </div>

              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setReturnTarget(null)}
                  disabled={returnBusy}
                  className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-60"
                >
                  {t("returnModal.cancel")}
                </button>
                <button
                  type="submit"
                  disabled={returnBusy}
                  className="rounded-lg bg-amber-800 px-4 py-2 text-sm font-medium text-white hover:bg-amber-900 disabled:opacity-60"
                >
                  {returnBusy
                    ? t("returnModal.confirming")
                    : t("returnModal.confirm")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {publishTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-xl"
          >
            <h2 className="text-lg font-bold text-stone-900">
              {t("publishModal.title")}
            </h2>
            <p className="mt-2 text-sm text-stone-600">
              {t("publishModal.description", {
                course: publishTarget.course.course_code,
                section: publishTarget.section_code,
              })}
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setPublishTarget(null)}
                disabled={publishBusy}
                className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-60"
              >
                {t("publishModal.cancel")}
              </button>
              <button
                type="button"
                onClick={handleConfirmPublish}
                disabled={publishBusy}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {publishBusy
                  ? t("publishModal.confirming")
                  : t("publishModal.confirm")}
              </button>
            </div>
          </div>
        </div>
      )}

      {overrideTarget && overrideTarget.item.grade && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-xl"
          >
            <h2 className="text-lg font-bold text-stone-900">
              {t("overrideModal.title")}
            </h2>
            <p className="mt-2 text-sm text-stone-600">
              {t("overrideModal.description", {
                student:
                  locale === "km"
                    ? overrideTarget.item.student.full_name_kh ||
                      overrideTarget.item.student.full_name_en
                    : overrideTarget.item.student.full_name_en ||
                      overrideTarget.item.student.full_name_kh,
                studentCode: overrideTarget.item.student.student_code,
              })}
            </p>

            {overrideError && (
              <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {overrideError}
              </div>
            )}

            <form onSubmit={handleConfirmOverride} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="block text-xs font-medium text-stone-500">
                    {t("overrideModal.currentGradeLabel")}
                  </span>
                  <div className="mt-1 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-sm font-bold text-stone-800">
                    {overrideTarget.item.grade.letter_grade}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="override-letter"
                    className="block text-xs font-medium text-stone-700"
                  >
                    {t("overrideModal.newGradeLabel")}
                  </label>
                  <select
                    id="override-letter"
                    value={overrideLetter}
                    onChange={(e) =>
                      setOverrideLetter(e.target.value as LetterGrade)
                    }
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-semibold text-stone-900 focus:border-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-200"
                  >
                    {LETTER_GRADES.map((grade) => (
                      <option key={grade} value={grade}>
                        {grade}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="override-reason"
                  className="block text-sm font-medium text-stone-700"
                >
                  {t("overrideModal.reasonLabel")}
                </label>
                <textarea
                  id="override-reason"
                  required
                  minLength={5}
                  maxLength={500}
                  rows={3}
                  value={overrideReason}
                  onChange={(e) => {
                    setOverrideError(null);
                    setOverrideReason(e.target.value);
                  }}
                  placeholder={t("overrideModal.reasonPlaceholder")}
                  className="mt-1.5 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-200"
                />
              </div>

              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                {t("overrideModal.auditNotice")}
              </p>

              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setOverrideTarget(null)}
                  disabled={overrideBusy}
                  className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-60"
                >
                  {t("overrideModal.cancel")}
                </button>
                <button
                  type="submit"
                  disabled={overrideBusy}
                  className="rounded-lg bg-amber-800 px-4 py-2 text-sm font-medium text-white hover:bg-amber-900 disabled:opacity-60"
                >
                  {overrideBusy
                    ? t("overrideModal.confirming")
                    : t("overrideModal.confirm")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
