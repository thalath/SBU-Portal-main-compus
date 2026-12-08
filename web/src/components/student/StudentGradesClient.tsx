"use client";

import { useLocale, useTranslations } from "next-intl";
import {
  getMyTranscriptPdfUrl,
  type CourseGradeResult,
  type StudentAcademicSummaryResponse,
} from "@/lib/api-client";

interface StudentGradesClientProps {
  initialData: StudentAcademicSummaryResponse | null;
  initialError?: string | null;
}

function gradeBadgeClass(course: CourseGradeResult): string {
  if (course.is_replaced_by_retake) {
    return "bg-stone-100 text-stone-500 ring-1 ring-stone-200 line-through";
  }
  if (course.grade_points === null) {
    return "bg-slate-100 text-slate-700 ring-1 ring-slate-200";
  }
  if (course.letter_grade === "F") {
    return "bg-rose-100 text-rose-800 ring-1 ring-rose-200";
  }
  if (course.letter_grade.startsWith("A")) {
    return "bg-emerald-100 text-emerald-900 ring-1 ring-emerald-200";
  }
  if (course.letter_grade.startsWith("B")) {
    return "bg-sky-100 text-sky-900 ring-1 ring-sky-200";
  }
  return "bg-amber-100 text-amber-900 ring-1 ring-amber-200";
}

export function StudentGradesClient({
  initialData,
  initialError = null,
}: StudentGradesClientProps) {
  const locale = useLocale();
  const t = useTranslations("studentGrades");
  const tAcademic = useTranslations("academic");

  if (!initialData) {
    return (
      <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs sm:p-8">
        <h1 className="text-2xl font-bold text-stone-900">{t("title")}</h1>
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {initialError ?? t("loadError")}
        </div>
      </section>
    );
  }

  const { student, summary } = initialData;
  const transcriptUrl = getMyTranscriptPdfUrl();

  const primaryStudentName =
    locale === "km"
      ? student.full_name_kh || student.full_name_en
      : student.full_name_en || student.full_name_kh;
  const secondaryStudentName =
    locale === "km" ? student.full_name_en : student.full_name_kh;

  const facultyName =
    locale === "km"
      ? student.faculty.name_kh || student.faculty.name_en
      : student.faculty.name_en || student.faculty.name_kh;
  const majorName =
    locale === "km"
      ? student.major.name_kh || student.major.name_en
      : student.major.name_en || student.major.name_kh;

  const monasticTitle =
    locale === "km"
      ? student.monastic_title_kh || student.monastic_title_en
      : student.monastic_title_en || student.monastic_title_kh;
  const pagodaName =
    locale === "km"
      ? student.pagoda_name_kh || student.pagoda_name_en
      : student.pagoda_name_en || student.pagoda_name_kh;

  return (
    <div className="space-y-6">
      <section className="space-y-6 rounded-2xl border border-stone-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-stone-900">{t("title")}</h1>
            <p className="mt-1 text-sm text-stone-600">{t("subtitle")}</p>
          </div>

          <a
            href={transcriptUrl}
            download
            className="inline-flex items-center justify-center rounded-xl bg-amber-800 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-amber-900"
          >
            {t("downloadTranscript")}
          </a>
        </div>

        <div className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-wide text-amber-900">
                {t("studentCodeLabel")}: {student.student_code}
              </p>
              <h2 className="mt-0.5 text-lg font-bold text-stone-900">
                {primaryStudentName}
              </h2>
              {secondaryStudentName &&
                secondaryStudentName !== primaryStudentName && (
                  <p className="text-xs text-stone-600">
                    {secondaryStudentName}
                  </p>
                )}
            </div>

            <span className="inline-flex items-center rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900 ring-1 ring-amber-200">
              {tAcademic(`studentTypes.${student.student_type}`)}
            </span>
          </div>

          <dl className="mt-4 grid grid-cols-1 gap-3 border-t border-amber-200/70 pt-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="font-medium text-stone-500">
                {t("facultyLabel")}
              </dt>
              <dd className="mt-0.5 font-semibold text-stone-900">
                {facultyName}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-stone-500">{t("majorLabel")}</dt>
              <dd className="mt-0.5 font-semibold text-stone-900">
                {majorName}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-stone-500">{t("shiftLabel")}</dt>
              <dd className="mt-0.5 font-semibold text-stone-900">
                {tAcademic(`shifts.${student.study_shift}`)}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-stone-500">
                {t("generationLabel")}
              </dt>
              <dd className="mt-0.5 font-semibold text-stone-900">
                {tAcademic(`degreeLevels.${student.degree_level}`)} •{" "}
                {student.generation}
              </dd>
            </div>

            {student.student_type === "MONK_NOVICE" && (
              <>
                {monasticTitle && (
                  <div>
                    <dt className="font-medium text-stone-500">
                      {t("monasticTitleLabel")}
                    </dt>
                    <dd className="mt-0.5 font-semibold text-stone-900">
                      {monasticTitle}
                    </dd>
                  </div>
                )}
                {pagodaName && (
                  <div className="sm:col-span-2 lg:col-span-3">
                    <dt className="font-medium text-stone-500">
                      {t("pagodaLabel")}
                    </dt>
                    <dd className="mt-0.5 font-semibold text-stone-900">
                      {pagodaName}
                    </dd>
                  </div>
                )}
              </>
            )}
          </dl>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
              {t("cumulativeGpa")}
            </p>
            <p className="mt-1 font-mono text-3xl font-bold text-amber-900">
              {summary.cumulative_gpa ?? t("notAvailable")}
            </p>
          </div>

          <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
              {t("attemptedCredits")}
            </p>
            <p className="mt-1 font-mono text-3xl font-bold text-stone-900">
              {summary.total_attempted_credits}
            </p>
          </div>

          <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
              {t("earnedCredits")}
            </p>
            <p className="mt-1 font-mono text-3xl font-bold text-emerald-800">
              {summary.total_earned_credits}
            </p>
          </div>
        </div>
      </section>

      {summary.semesters.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center">
          <h2 className="text-lg font-bold text-stone-900">
            {t("emptyStateTitle")}
          </h2>
          <p className="mt-2 text-sm text-stone-600">{t("emptyStateDesc")}</p>
        </section>
      ) : (
        <div className="space-y-5">
          {summary.semesters.map((semester) => (
            <section
              key={semester.semester_id}
              className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 bg-stone-50 px-5 py-4">
                <h2 className="text-base font-bold text-stone-900">
                  {tAcademic("semesterLabel", {
                    year: semester.academic_year,
                    term: semester.term_number,
                  })}
                </h2>

                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="rounded-lg border border-stone-200 bg-white px-2.5 py-1 font-medium text-stone-700">
                    {t("termCredits")}:{" "}
                    <strong className="font-mono text-stone-900">
                      {semester.term_attempted_credits} /{" "}
                      {semester.term_earned_credits}
                    </strong>
                  </span>
                  <span className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-medium text-amber-900">
                    {t("termGpa")}:{" "}
                    <strong className="font-mono">
                      {semester.term_gpa ?? t("notAvailable")}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
                  <thead className="bg-white text-xs font-semibold uppercase tracking-wide text-stone-500">
                    <tr>
                      <th className="px-4 py-3">{t("columns.courseCode")}</th>
                      <th className="px-4 py-3">{t("columns.courseTitle")}</th>
                      <th className="px-4 py-3">{t("columns.section")}</th>
                      <th className="px-4 py-3 text-right">
                        {t("columns.credits")}
                      </th>
                      <th className="px-4 py-3 text-center">
                        {t("columns.letterGrade")}
                      </th>
                      <th className="px-4 py-3 text-right">
                        {t("columns.gradePoints")}
                      </th>
                      <th className="px-4 py-3 text-right">
                        {t("columns.qualityPoints")}
                      </th>
                      <th className="px-4 py-3">{t("columns.notes")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200 bg-white">
                    {semester.courses.map((course) => {
                      const primaryTitle =
                        locale === "km"
                          ? course.course_title_kh || course.course_title_en
                          : course.course_title_en || course.course_title_kh;
                      const secondaryTitle =
                        locale === "km"
                          ? course.course_title_en
                          : course.course_title_kh;
                      const isNonGpa = course.grade_points === null;

                      return (
                        <tr
                          key={course.enrollment_id}
                          className={
                            course.is_replaced_by_retake
                              ? "bg-stone-50/70 text-stone-500"
                              : "hover:bg-stone-50/60"
                          }
                        >
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-stone-800">
                            {course.course_code}
                          </td>
                          <td className="px-4 py-3">
                            <div
                              className={`font-medium ${
                                course.is_replaced_by_retake
                                  ? "text-stone-500"
                                  : "text-stone-900"
                              }`}
                            >
                              {primaryTitle}
                            </div>
                            {secondaryTitle &&
                              secondaryTitle !== primaryTitle && (
                                <div className="text-xs text-stone-500">
                                  {secondaryTitle}
                                </div>
                              )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-stone-600">
                            {course.section_code}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs text-stone-700">
                            {course.credits}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-center">
                            <span
                              className={`inline-flex min-w-10 items-center justify-center rounded-md px-2 py-0.5 text-xs font-bold ${gradeBadgeClass(course)}`}
                            >
                              {course.letter_grade}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs text-stone-700">
                            {course.grade_points ?? "—"}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs text-stone-700">
                            {course.quality_points ?? "—"}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-xs">
                            {course.is_replaced_by_retake ? (
                              <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 font-semibold text-amber-900 ring-1 ring-amber-200">
                                {t("retakeReplacedBadge")}
                              </span>
                            ) : isNonGpa ? (
                              <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-700 ring-1 ring-slate-200">
                                {t("nonGpaBadge")}
                              </span>
                            ) : (
                              <span className="text-stone-500">
                                {t("effectiveNote")}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      )}

      <p className="rounded-xl border border-stone-200 bg-stone-50 px-4 py-3 text-xs text-stone-600">
        {t("unofficialNotice")}
      </p>
    </div>
  );
}
