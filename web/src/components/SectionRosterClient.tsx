"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  getSectionRoster,
  getSectionRosterExportCsvUrl,
  type EnrollmentStatus,
  type SectionRosterResponse,
} from "@/lib/api-client";

interface SectionRosterClientProps {
  role: "ADMIN" | "INSTRUCTOR";
  initialData: SectionRosterResponse;
}

function localizedPair(
  locale: string,
  kh: string | null | undefined,
  en: string | null | undefined,
): { primary: string; secondary: string } {
  const k = kh ?? "";
  const e = en ?? "";
  if (locale === "km") {
    return { primary: k || e, secondary: e };
  }
  return { primary: e || k, secondary: k };
}

function statusBadgeClass(status: EnrollmentStatus): string {
  switch (status) {
    case "ENROLLED":
      return "bg-emerald-100 text-emerald-800";
    case "COMPLETED":
      return "bg-sky-100 text-sky-800";
    case "WITHDRAWN":
      return "bg-amber-100 text-amber-900";
    case "DROPPED":
      return "bg-stone-200 text-stone-700";
  }
}

export function SectionRosterClient({
  role,
  initialData,
}: SectionRosterClientProps) {
  const locale = useLocale();
  const router = useRouter();
  const t = useTranslations("sectionRoster");
  const tAcad = useTranslations("academic");
  const tStudents = useTranslations("adminStudents");
  const tExports = useTranslations("csvExports");

  const [data, setData] = useState<SectionRosterResponse>(initialData);
  const [includeDropped, setIncludeDropped] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { section, roster } = data;
  const courseTitles = localizedPair(
    locale,
    section.course.title_kh,
    section.course.title_en,
  );
  const daysText = section.days_of_week
    .map((d) => tAcad(`days.${d}`))
    .join(", ");
  const roomText = section.room
    ? tAcad("roomLabel", { room: section.room })
    : tAcad("roomTba");

  async function handleToggleDropped(checked: boolean) {
    setIncludeDropped(checked);
    setLoading(true);
    setError(null);
    try {
      const res = await getSectionRoster(section.id, {
        include_dropped: checked,
      });
      if (res.status === 401) {
        router.push(`/${locale}/login`);
        router.refresh();
        return;
      }
      if (!res.ok || !("roster" in res.data)) {
        setError(t("loadError"));
        return;
      }
      setData(res.data);
    } catch {
      setError(t("loadError"));
    } finally {
      setLoading(false);
    }
  }

  const backHref =
    role === "ADMIN"
      ? `/${locale}/admin/sections`
      : `/${locale}/instructor/sections`;
  const backLabel =
    role === "ADMIN"
      ? t("backToAdminSections")
      : t("backToInstructorSections");
  const rosterExportUrl = getSectionRosterExportCsvUrl(section.id, {
    include_dropped: includeDropped,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={backHref}
          className="text-sm font-medium text-amber-900 hover:underline"
        >
          ← {backLabel}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={rosterExportUrl}
            download
            title={tExports("utf8BomNotice")}
            className="rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm font-semibold text-stone-700 transition-colors hover:bg-stone-100"
          >
            {tExports("exportRosterCsv")}
          </a>
          {role === "INSTRUCTOR" && (
            <Link
              href={`/${locale}/instructor/sections/${section.id}/grades`}
              className="rounded-lg bg-amber-800 px-3.5 py-2 text-sm font-semibold text-white hover:bg-amber-900"
            >
              {t("openGradeSheet")}
            </Link>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-wide text-amber-800">
              {section.course.course_code} • {section.section_code} •{" "}
              {tAcad("creditsShort", { credits: section.course.credits })}
            </p>
            <h1 className="mt-1 text-2xl font-bold text-stone-900">
              {t("title")}: {courseTitles.primary}
            </h1>
            {courseTitles.secondary &&
              courseTitles.secondary !== courseTitles.primary && (
                <p className="text-sm text-stone-500">
                  {courseTitles.secondary}
                </p>
              )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">
              {t("enrolledCapacity", {
                enrolled: section.enrolled_count,
                max: section.max_capacity,
              })}
            </span>
            <span className="inline-flex items-center rounded-full bg-stone-100 px-3 py-1 text-xs font-semibold text-stone-700">
              {tAcad(`gradeStatus.${section.grade_status}`)}
            </span>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-stone-200 bg-stone-50/70 p-4 text-xs text-stone-700 sm:grid-cols-3">
          <div>
            <span className="text-stone-500">
              {tAcad("semesterLabel", {
                year: section.semester.academic_year,
                term: section.semester.term_number,
              })}
            </span>
            <p className="mt-0.5 font-semibold text-stone-900">
              {tAcad(`shifts.${section.shift}`)}
            </p>
          </div>
          <div>
            <span className="text-stone-500">{daysText}</span>
            <p className="mt-0.5 font-mono font-semibold text-stone-900">
              {section.start_time}–{section.end_time} • {roomText}
            </p>
          </div>
          <div>
            <span className="text-stone-500">
              {section.instructor
                ? localizedPair(
                    locale,
                    section.instructor.full_name_kh,
                    section.instructor.full_name_en,
                  ).primary
                : tAcad("unassignedInstructor")}
            </span>
            {section.instructor && (
              <p className="mt-0.5 text-stone-600">{section.instructor.email}</p>
            )}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-stone-600">{t("subtitle")}</p>
          <label className="flex items-center gap-2 text-xs font-medium text-stone-700">
            <input
              type="checkbox"
              checked={includeDropped}
              disabled={loading}
              onChange={(e) => void handleToggleDropped(e.target.checked)}
              className="h-4 w-4 rounded border-stone-300 text-amber-800 focus:ring-amber-700"
            />
            {t("includeDropped")}
          </label>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        <div
          className={`mt-4 overflow-x-auto transition-opacity ${
            loading ? "opacity-60" : "opacity-100"
          }`}
        >
          <table className="min-w-full divide-y divide-stone-200 text-sm">
            <thead>
              <tr className="bg-stone-50 text-left text-xs font-semibold uppercase tracking-wide text-stone-600">
                <th className="px-4 py-3">{t("columns.studentCode")}</th>
                <th className="px-4 py-3">{t("columns.studentName")}</th>
                <th className="px-4 py-3">{t("columns.studentType")}</th>
                <th className="px-4 py-3">{t("columns.affiliation")}</th>
                <th className="px-4 py-3">{t("columns.facultyMajor")}</th>
                <th className="px-4 py-3">{t("columns.shift")}</th>
                <th className="px-4 py-3">{t("columns.status")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {roster.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-10 text-center text-stone-500"
                  >
                    {t("emptyState")}
                  </td>
                </tr>
              ) : (
                roster.map((entry) => {
                  const st = entry.student;
                  const names = localizedPair(
                    locale,
                    st.full_name_kh,
                    st.full_name_en,
                  );
                  const title = localizedPair(
                    locale,
                    st.monastic_title_kh,
                    st.monastic_title_en,
                  );
                  const pagoda = localizedPair(
                    locale,
                    st.pagoda_name_kh,
                    st.pagoda_name_en,
                  );
                  const major = localizedPair(
                    locale,
                    st.major.name_kh,
                    st.major.name_en,
                  );

                  return (
                    <tr
                      key={entry.enrollment_id}
                      className="hover:bg-stone-50/70"
                    >
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-amber-900">
                        {role === "ADMIN" ? (
                          <Link
                            href={`/${locale}/admin/students/${st.id}`}
                            className="hover:underline"
                          >
                            {st.student_code}
                          </Link>
                        ) : (
                          st.student_code
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-stone-900">
                          {names.primary}
                        </div>
                        {names.secondary && (
                          <div className="text-xs text-stone-500">
                            {names.secondary}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            st.student_type === "MONK_NOVICE"
                              ? "bg-amber-100 text-amber-900"
                              : "bg-sky-100 text-sky-900"
                          }`}
                        >
                          {tAcad(`studentTypes.${st.student_type}`)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-stone-700">
                        {st.student_type === "MONK_NOVICE" ? (
                          <div>
                            <div className="font-medium text-stone-900">
                              {[title.primary, pagoda.primary]
                                .filter(Boolean)
                                .join(" · ")}
                            </div>
                            {st.pagoda_province && (
                              <div className="text-stone-500">
                                {st.pagoda_province}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span>
                            {tAcad(`degreeLevels.${st.degree_level}`)} ·{" "}
                            {tStudents("generationValue", {
                              generation: st.generation,
                            })}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-stone-700">
                        <div className="font-medium text-stone-900">
                          {major.primary}
                        </div>
                        <div className="text-stone-500">
                          {st.faculty.code} ·{" "}
                          {tStudents("generationValue", {
                            generation: st.generation,
                          })}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-stone-700">
                        {tAcad(`shifts.${st.study_shift}`)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(entry.status)}`}
                        >
                          {tAcad(`enrollmentStatus.${entry.status}`)}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
