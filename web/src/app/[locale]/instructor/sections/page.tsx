import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AppShell } from "@/components/AppShell";
import {
  listInstructorSections,
  type GradeStatus,
  type SectionSummary,
} from "@/lib/api-client";
import { getServerCookieHeader, requireServerUser } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

const VALID_STATUSES: readonly GradeStatus[] = [
  "DRAFT",
  "SUBMITTED",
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

function formatDeadline(iso: string, locale: string): string {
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

export default async function InstructorSectionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ grade_status?: string }>;
}) {
  const { locale } = await params;
  const resolvedSearch = await searchParams;
  setRequestLocale(locale);

  const user = await requireServerUser(locale, ["INSTRUCTOR"]);
  const t = await getTranslations("instructorGrades");
  const tAcademic = await getTranslations("academic");
  const tRoster = await getTranslations("sectionRoster");

  const rawStatus = resolvedSearch.grade_status?.toUpperCase() ?? "";
  const activeStatus: GradeStatus | undefined = VALID_STATUSES.includes(
    rawStatus as GradeStatus,
  )
    ? (rawStatus as GradeStatus)
    : undefined;

  let sections: SectionSummary[] = [];
  let loadError: string | null = null;

  try {
    const cookieHeader = await getServerCookieHeader();
    const result = await listInstructorSections(
      activeStatus ? { grade_status: activeStatus } : {},
      cookieHeader,
    );
    if (result.ok && "items" in result.data) {
      sections = result.data.items;
    } else {
      loadError = t("loadSectionsError");
    }
  } catch {
    loadError = t("loadSectionsError");
  }

  return (
    <AppShell user={user}>
      <section className="space-y-6 rounded-2xl border border-stone-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-stone-900">
              {t("sectionsTitle")}
            </h1>
            <p className="mt-1 text-sm text-stone-600">
              {t("sectionsSubtitle")}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              href={`/${locale}/instructor/sections`}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                !activeStatus
                  ? "bg-amber-800 text-white"
                  : "border border-stone-300 bg-white text-stone-700 hover:bg-stone-100"
              }`}
            >
              {t("allStatuses")}
            </Link>
            {VALID_STATUSES.map((status) => (
              <Link
                key={status}
                href={`/${locale}/instructor/sections?grade_status=${status}`}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  activeStatus === status
                    ? "bg-amber-800 text-white"
                    : "border border-stone-300 bg-white text-stone-700 hover:bg-stone-100"
                }`}
              >
                {tAcademic(`gradeStatus.${status}`)}
              </Link>
            ))}
          </div>
        </div>

        {loadError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {loadError}
          </div>
        )}

        {!loadError && sections.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50 px-6 py-10 text-center text-sm text-stone-600">
            {t("emptySections")}
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {sections.map((section) => {
              const courseTitle =
                locale === "km"
                  ? section.course.title_kh || section.course.title_en
                  : section.course.title_en || section.course.title_kh;
              const secondaryTitle =
                locale === "km"
                  ? section.course.title_en
                  : section.course.title_kh;
              const daysText = section.days_of_week
                .map((day) => tAcademic(`days.${day}`))
                .join(", ");
              const roomText = section.room
                ? tAcademic("roomLabel", { room: section.room })
                : tAcademic("roomTba");

              return (
                <article
                  key={section.id}
                  className="flex flex-col justify-between rounded-xl border border-stone-200 bg-stone-50/60 p-5 transition-colors hover:border-amber-300"
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                          {section.course.course_code} • {section.section_code} •{" "}
                          {tAcademic("creditsShort", {
                            credits: section.course.credits,
                          })}
                        </p>
                        <h2 className="mt-0.5 text-lg font-bold text-stone-900">
                          {courseTitle}
                        </h2>
                        {secondaryTitle && secondaryTitle !== courseTitle && (
                          <p className="text-xs text-stone-500">
                            {secondaryTitle}
                          </p>
                        )}
                      </div>

                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${statusBadgeClass(section.grade_status)}`}
                      >
                        {tAcademic(`gradeStatus.${section.grade_status}`)}
                      </span>
                    </div>

                    <dl className="grid grid-cols-1 gap-2 border-t border-stone-200/80 pt-3 text-xs text-stone-600 sm:grid-cols-2">
                      <div>
                        <dt className="font-medium text-stone-500">
                          {tAcademic("semesterLabel", {
                            year: section.semester.academic_year,
                            term: section.semester.term_number,
                          })}
                        </dt>
                        <dd className="mt-0.5 font-semibold text-stone-800">
                          {tAcademic(`shifts.${section.shift}`)}
                        </dd>
                      </div>

                      <div>
                        <dt className="font-medium text-stone-500">
                          {t("scheduleLabel")}
                        </dt>
                        <dd className="mt-0.5 font-semibold text-stone-800">
                          {daysText} • {section.start_time}–{section.end_time} •{" "}
                          {roomText}
                        </dd>
                      </div>

                      <div>
                        <dt className="font-medium text-stone-500">
                          {t("deadlineLabel")}
                        </dt>
                        <dd className="mt-0.5 font-semibold text-stone-800">
                          {formatDeadline(
                            section.semester.grade_submission_deadline,
                            locale,
                          )}
                        </dd>
                      </div>

                      <div>
                        <dt className="font-medium text-stone-500">
                          {t("statusLabel")}
                        </dt>
                        <dd className="mt-0.5 font-semibold text-stone-800">
                          {t("rosterProgress", {
                            graded: section.graded_count,
                            total: section.enrolled_count,
                          })}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-stone-200/80 pt-3">
                    <Link
                      href={`/${locale}/instructor/sections/${section.id}/roster`}
                      className="inline-flex items-center rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-sm font-medium text-amber-900 transition-colors hover:bg-amber-100"
                    >
                      {tRoster("viewRoster")}
                    </Link>
                    <Link
                      href={`/${locale}/instructor/sections/${section.id}/grades`}
                      className="inline-flex items-center rounded-lg bg-amber-800 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-amber-900"
                    >
                      {section.grade_status === "DRAFT"
                        ? t("openGradeSheet")
                        : t("viewGradeSheet")}
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </AppShell>
  );
}
