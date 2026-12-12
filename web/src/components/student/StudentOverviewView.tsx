import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BookOpenCheck,
  Calendar,
  CalendarCheck,
  CalendarDays,
  CalendarOff,
  CheckCircle2,
  FileCheck2,
  FileText,
  GraduationCap,
  IdCard,
  Landmark,
  TrendingUp,
  Zap,
} from "lucide-react";
import { StudentCalendarCard } from "@/components/student/StudentCalendarCard";
import { StudentDismissibleBanner } from "@/components/student/StudentDismissibleBanner";
import { StudentSchedulePanel } from "@/components/student/StudentSchedulePanel";
import {
  getMyTranscriptPdfUrl,
  type AcademicSummary,
  type CourseGradeResult,
  type Holiday,
  type ScheduleDay,
  type ScheduleSemesterBrief,
  type StudentProfile,
  type User,
} from "@/lib/api-client";

export interface StudentOverviewData {
  profile: StudentProfile | null;
  summary: AcademicSummary | null;
  currentSemester: ScheduleSemesterBrief | null;
  weeklyDays: ScheduleDay[];
  weeklyClassesCount: number | null;
  pausedDaysThisWeek: number;
  upcomingHolidays: Holiday[];
  calendarHolidays: Holiday[];
  todayIso: string;
  todayHour: number;
  isSundayToday: boolean;
  isUnlinkedProfile: boolean;
  hasPartialLoadError: boolean;
}

interface StudentOverviewViewProps {
  locale: string;
  user: User;
  data: StudentOverviewData;
}

function localizePair(
  kh: string | null | undefined,
  en: string | null | undefined,
  locale: string,
): string {
  const cleanKh = kh?.trim() ?? "";
  const cleanEn = en?.trim() ?? "";
  return locale === "km" ? cleanKh || cleanEn : cleanEn || cleanKh;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "ST";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

function parseIsoUtc(isoDate: string): Date {
  const parts = isoDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return new Date();
  }
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
}

function formatEnglishFullDate(isoDate: string): string {
  const dt = parseIsoUtc(isoDate);
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

function formatKhmerFullDate(isoDate: string): string {
  const dt = parseIsoUtc(isoDate);
  const gregorianKh = new Intl.DateTimeFormat("km-KH", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt);
  const gregorianYear = dt.getUTCFullYear();
  const monthIndex = dt.getUTCMonth(); // 0-based; Buddhist Era rolls around May
  const buddhistYear = gregorianYear + (monthIndex >= 4 ? 544 : 543);
  const beKhDigits = new Intl.NumberFormat("km-KH", {
    useGrouping: false,
  }).format(buddhistYear);
  return `${gregorianKh} • ព.ស. ${beKhDigits}`;
}

function formatTermDate(isoDate: string, locale: string): string {
  const dt = parseIsoUtc(isoDate);
  return new Intl.DateTimeFormat(locale === "km" ? "km-KH" : "en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

function toRomanTerm(termNumber: number): string {
  if (termNumber === 1) return "I";
  if (termNumber === 2) return "II";
  return String(termNumber);
}

function gradePillStyle(course: CourseGradeResult): string {
  if (course.is_replaced_by_retake) {
    return "bg-slate-200 text-slate-500 line-through dark:bg-white/10 dark:text-slate-400";
  }
  if (course.grade_points === null) {
    return "bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300";
  }
  if (course.letter_grade === "F") {
    return "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300";
  }
  if (course.letter_grade.startsWith("A")) {
    return "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300";
  }
  if (course.letter_grade.startsWith("B")) {
    return "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300";
  }
  return "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300";
}

export async function StudentOverviewView({
  locale,
  user,
  data,
}: StudentOverviewViewProps) {
  const [tCommon, tStu, tPortal, tAcademic] = await Promise.all([
    getTranslations("overview.common"),
    getTranslations("overview.student"),
    getTranslations("studentPortal"),
    getTranslations("academic"),
  ]);

  const studentDisplayName = data.profile
    ? localizePair(data.profile.full_name_kh, data.profile.full_name_en, locale)
    : localizePair(user.full_name_kh, user.full_name_en, locale);
  const initials = getInitials(
    data.profile?.full_name_en || user.full_name_en || studentDisplayName,
  );

  const greetingKey =
    data.todayHour < 12
      ? "hero.goodMorning"
      : data.todayHour < 18
        ? "hero.goodAfternoon"
        : "hero.goodEvening";

  const numberFormatter = new Intl.NumberFormat(
    locale === "km" ? "km-KH" : "en-US",
  );
  const transcriptUrl = getMyTranscriptPdfUrl();

  const todaySchedule =
    data.weeklyDays.find((d) => d.date === data.todayIso) ?? null;
  const todaysClassesCount = data.isSundayToday
    ? 0
    : (todaySchedule?.slots.length ?? 0);
  const isTodayHolidayPaused = Boolean(todaySchedule?.is_paused_holiday);

  const activeSubjectIds = new Set<string>();
  for (const day of data.weeklyDays) {
    for (const slot of day.slots) {
      activeSubjectIds.add(slot.section_id);
    }
  }
  const activeSubjectsCount = activeSubjectIds.size;

  const monasticText =
    data.profile && data.profile.student_type === "MONK_NOVICE"
      ? [
          localizePair(
            data.profile.monastic_title_kh,
            data.profile.monastic_title_en,
            locale,
          ),
          localizePair(
            data.profile.pagoda_name_kh,
            data.profile.pagoda_name_en,
            locale,
          ),
        ]
          .filter(Boolean)
          .join(" • ")
      : "";

  const majorName = data.profile
    ? localizePair(
        data.profile.major.name_kh,
        data.profile.major.name_en,
        locale,
      )
    : "";

  const latestPublishedSemester =
    data.summary && data.summary.semesters.length > 0
      ? data.summary.semesters[data.summary.semesters.length - 1]
      : null;

  // Progress ring math (GPA out of 4.00)
  const rawGpa = data.summary?.cumulative_gpa
    ? Number.parseFloat(data.summary.cumulative_gpa)
    : Number.NaN;
  const hasNumericGpa = Number.isFinite(rawGpa) && rawGpa >= 0;
  const gpaPercent = hasNumericGpa
    ? Math.max(0, Math.min(100, Math.round((rawGpa / 4) * 100)))
    : 0;
  const ringRadius = 52;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset =
    ringCircumference - (gpaPercent / 100) * ringCircumference;

  const khmerDateLabel = formatKhmerFullDate(data.todayIso);
  const englishDateLabel = formatEnglishFullDate(data.todayIso);

  const calendarHolidaysList =
    data.calendarHolidays.length > 0
      ? data.calendarHolidays
      : data.upcomingHolidays;

  return (
    <div className="space-y-5">
      {/* Top Dismissible Utility Banner (matching student-portal-1.0.png) */}
      {!data.isUnlinkedProfile ? (
        <StudentDismissibleBanner transcriptUrl={transcriptUrl} />
      ) : null}

      {/* Unlinked Profile / Holiday / Partial Load Contextual Alerts */}
      {data.isUnlinkedProfile ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-500/35 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400" />
          <span>{tStu("unlinkedProfileNotice")}</span>
        </div>
      ) : null}

      {data.pausedDaysThisWeek > 0 ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50/90 px-4 py-2.5 text-sm text-amber-950 dark:border-amber-500/35 dark:bg-amber-950/35 dark:text-amber-200"
        >
          <div className="flex items-center gap-2">
            <CalendarOff className="size-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <span>
              {tStu("holidayAlertDesc", { count: data.pausedDaysThisWeek })}
            </span>
          </div>
          <span className="rounded-full bg-amber-200/80 px-2.5 py-0.5 text-xs font-semibold text-amber-950 dark:bg-amber-500/25 dark:text-amber-200">
            {tCommon("holidayPauseTag")}
          </span>
        </div>
      ) : null}

      {data.hasPartialLoadError ? (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-2.5 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200"
        >
          <AlertTriangle className="size-4 shrink-0 text-amber-700 dark:text-amber-400" />
          <span>{tCommon("partialLoadWarning")}</span>
        </div>
      ) : null}

      {/* Hero Student Identity Card matching student-portal-1.0.png */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-200/90 border-l-4 border-l-blue-500 bg-white p-5 shadow-xs sm:p-6 dark:border-white/[0.08] dark:border-l-blue-500 dark:bg-[#0c1324]">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          {/* Left Identity Cluster */}
          <div className="flex items-center gap-4">
            <div className="relative flex size-16 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-sky-400 via-blue-600 to-amber-500 text-xl font-bold text-white ring-4 ring-blue-500/20 sm:size-18">
              {initials}
              <span
                aria-hidden="true"
                className="absolute right-0.5 bottom-0.5 size-3.5 rounded-full border-2 border-white bg-emerald-400 dark:border-[#0c1324]"
              />
            </div>

            <div className="min-w-0">
              <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                {tPortal(greetingKey)}
              </p>
              <h1 className="mt-0.5 truncate text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
                {studentDisplayName}
              </h1>

              {data.profile ? (
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 sm:text-sm dark:text-slate-400">
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                    {tPortal("hero.idPrefix")}: {data.profile.student_code}
                  </span>
                  {majorName ? (
                    <>
                      <span>•</span>
                      <span>{majorName}</span>
                    </>
                  ) : null}
                  <span>•</span>
                  <span>
                    {tPortal("hero.generationShort", {
                      generation: data.profile.generation,
                    })}
                  </span>
                </div>
              ) : (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {user.email}
                </p>
              )}

              {monasticText ? (
                <div className="mt-2 inline-flex flex-wrap items-center gap-1.5 rounded-full border border-amber-300/80 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                  <Landmark className="size-3 shrink-0" />
                  <span>{monasticText}</span>
                </div>
              ) : null}
            </div>
          </div>

          {/* Right Semester Pills */}
          <div className="flex flex-col items-start gap-2 lg:items-end">
            {data.currentSemester ? (
              <>
                <span className="inline-flex items-center rounded-full border border-blue-300 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-300">
                  {tPortal("hero.academicYear", {
                    year: data.currentSemester.academic_year,
                  })}
                </span>
                <span className="inline-flex items-center rounded-full border border-purple-300 bg-purple-50 px-3 py-1 text-xs font-semibold text-purple-700 dark:border-purple-500/40 dark:bg-purple-500/15 dark:text-purple-300">
                  {tPortal("hero.semesterTerm", {
                    term: data.currentSemester.term_number,
                  })}
                </span>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tPortal("hero.validFrom", {
                    start: formatTermDate(
                      data.currentSemester.start_date,
                      locale,
                    ),
                    end: formatTermDate(data.currentSemester.end_date, locale),
                  })}
                </p>
              </>
            ) : (
              <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-300">
                {tPortal("hero.noActiveTerm")}
              </span>
            )}
          </div>
        </div>

        {/* Bilingual Date Pills (Khmer + Buddhist Era & English) */}
        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-2 rounded-full border border-slate-200/80 bg-slate-100/90 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:border-white/10 dark:bg-white/[0.07] dark:text-slate-200">
            <Calendar className="size-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
            <span>{khmerDateLabel}</span>
          </div>
          <div className="inline-flex items-center gap-2 rounded-full border border-slate-200/80 bg-slate-100/90 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:border-white/10 dark:bg-white/[0.07] dark:text-slate-200">
            <Calendar className="size-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
            <span>{englishDateLabel}</span>
          </div>
        </div>
      </section>

      {/* 4 Vibrant Color-Tinted KPI Cards (matching student-portal-1.0.png) */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* Card 1: Today's Classes (Blue) */}
        <Link
          href={`/${locale}/student/schedule`}
          className="group flex flex-col justify-between rounded-2xl border border-blue-200/90 bg-gradient-to-br from-blue-50 via-white to-blue-50/40 p-5 shadow-xs transition-all hover:-translate-y-0.5 hover:border-blue-400 hover:shadow-md dark:border-blue-500/35 dark:from-[#0f2347] dark:via-[#0d1b38] dark:to-[#0a1328] dark:hover:border-blue-400/70"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold tracking-wider text-slate-600 uppercase dark:text-slate-300/80">
                {tPortal("kpi.todaysClasses")}
              </p>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-3xl font-bold tracking-tight tabular-nums text-blue-600 dark:text-blue-400">
                  {numberFormatter.format(todaysClassesCount)}
                </span>
                <TrendingUp className="size-4 text-emerald-500 dark:text-emerald-400" />
              </div>
            </div>
            <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-blue-500 text-white shadow-md shadow-blue-500/30">
              <CalendarCheck className="size-5" />
            </span>
          </div>
          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            {isTodayHolidayPaused
              ? tPortal("kpi.todaysClassesPaused")
              : tPortal("kpi.todaysClassesSub", {
                  weekly: numberFormatter.format(data.weeklyClassesCount ?? 0),
                })}
          </p>
        </Link>

        {/* Card 2: Active Subjects (Emerald) */}
        <Link
          href={`/${locale}/student/schedule`}
          className="group flex flex-col justify-between rounded-2xl border border-emerald-200/90 bg-gradient-to-br from-emerald-50 via-white to-emerald-50/40 p-5 shadow-xs transition-all hover:-translate-y-0.5 hover:border-emerald-400 hover:shadow-md dark:border-emerald-500/35 dark:from-[#092b24] dark:via-[#09231f] dark:to-[#071717] dark:hover:border-emerald-400/70"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold tracking-wider text-slate-600 uppercase dark:text-slate-300/80">
                {tPortal("kpi.activeSubjects")}
              </p>
              <p className="mt-2 text-3xl font-bold tracking-tight tabular-nums text-emerald-600 dark:text-emerald-400">
                {numberFormatter.format(activeSubjectsCount)}
              </p>
            </div>
            <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-md shadow-emerald-500/30">
              <GraduationCap className="size-5" />
            </span>
          </div>
          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            {tPortal("kpi.activeSubjectsSub")}
          </p>
        </Link>

        {/* Card 3: Cumulative GPA (Amber) */}
        <Link
          href={`/${locale}/student/grades`}
          className="group flex flex-col justify-between rounded-2xl border border-amber-200/90 bg-gradient-to-br from-amber-50 via-white to-amber-50/40 p-5 shadow-xs transition-all hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-md dark:border-amber-500/35 dark:from-[#33200a] dark:via-[#261809] dark:to-[#18100a] dark:hover:border-amber-400/70"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold tracking-wider text-slate-600 uppercase dark:text-slate-300/80">
                {tPortal("kpi.cumulativeGpa")}
              </p>
              <p className="mt-2 text-3xl font-bold tracking-tight tabular-nums text-amber-600 dark:text-amber-400">
                {data.summary?.cumulative_gpa ?? "—"}
              </p>
            </div>
            <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white shadow-md shadow-amber-500/30">
              <Award className="size-5" />
            </span>
          </div>
          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            {tPortal("kpi.cumulativeGpaSub")}
          </p>
        </Link>

        {/* Card 4: Earned Credits (Purple) */}
        <Link
          href={`/${locale}/student/grades`}
          className="group flex flex-col justify-between rounded-2xl border border-purple-200/90 bg-gradient-to-br from-purple-50 via-white to-purple-50/40 p-5 shadow-xs transition-all hover:-translate-y-0.5 hover:border-purple-400 hover:shadow-md dark:border-purple-500/35 dark:from-[#231445] dark:via-[#1b1138] dark:to-[#110d24] dark:hover:border-purple-400/70"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold tracking-wider text-slate-600 uppercase dark:text-slate-300/80">
                {tPortal("kpi.earnedCredits")}
              </p>
              <p className="mt-2 text-3xl font-bold tracking-tight tabular-nums text-purple-600 dark:text-purple-400">
                {data.summary?.total_earned_credits ?? "—"}
              </p>
            </div>
            <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-purple-500 text-white shadow-md shadow-purple-500/30">
              <BookOpenCheck className="size-5" />
            </span>
          </div>
          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            {data.summary
              ? tPortal("kpi.earnedCreditsSub", {
                  attempted: data.summary.total_attempted_credits,
                })
              : tPortal("kpi.noCreditsYet")}
          </p>
        </Link>
      </section>

      {/* Main Two-Column Asymmetric Dashboard Grid (matching student-portal-1.1 & 1.2.png) */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Main Column (8 cols) */}
        <div className="space-y-6 lg:col-span-8">
          {/* Quick Actions Card (matching student-portal-1.1.png) */}
          <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:border-white/[0.08] dark:bg-[#0c1324]">
            <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4 sm:px-6 dark:border-white/[0.06]">
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-purple-600 text-white shadow-sm shadow-purple-600/30">
                <Zap className="size-5" />
              </span>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {tPortal("quickActions.title")}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tPortal("quickActions.subtitle")}
                </p>
              </div>
            </div>

            <div className="grid gap-3.5 p-5 sm:grid-cols-2 sm:p-6">
              <Link
                href={`/${locale}/student/schedule`}
                className="group flex items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-slate-50/70 p-4 transition-all hover:border-blue-400 hover:bg-blue-50/40 dark:border-white/[0.08] dark:bg-[#10192f] dark:hover:border-blue-500/45 dark:hover:bg-[#14203b]"
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-600 dark:bg-blue-500/18 dark:text-blue-400">
                    <CalendarDays className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      {tPortal("quickActions.timetableTitle")}
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {tPortal("quickActions.timetableDesc")}
                    </p>
                  </div>
                </div>
                <ArrowRight className="size-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-500 dark:text-slate-500 dark:group-hover:text-blue-400" />
              </Link>

              <Link
                href={`/${locale}/student/grades`}
                className="group flex items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-slate-50/70 p-4 transition-all hover:border-purple-400 hover:bg-purple-50/40 dark:border-white/[0.08] dark:bg-[#10192f] dark:hover:border-purple-500/45 dark:hover:bg-[#171636]"
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-purple-100 text-purple-600 dark:bg-purple-500/18 dark:text-purple-400">
                    <GraduationCap className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      {tPortal("quickActions.gradesTitle")}
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {tPortal("quickActions.gradesDesc")}
                    </p>
                  </div>
                </div>
                <ArrowRight className="size-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-purple-500 dark:text-slate-500 dark:group-hover:text-purple-400" />
              </Link>

              <Link
                href={`/${locale}/student/profile`}
                className="group flex items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-slate-50/70 p-4 transition-all hover:border-emerald-400 hover:bg-emerald-50/40 dark:border-white/[0.08] dark:bg-[#10192f] dark:hover:border-emerald-500/45 dark:hover:bg-[#0e212a]"
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600 dark:bg-emerald-500/18 dark:text-emerald-400">
                    <IdCard className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      {tPortal("quickActions.profileTitle")}
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {tPortal("quickActions.profileDesc")}
                    </p>
                  </div>
                </div>
                <ArrowRight className="size-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-emerald-500 dark:text-slate-500 dark:group-hover:text-emerald-400" />
              </Link>

              {data.isUnlinkedProfile ? (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/70 bg-slate-50/40 p-4 opacity-60 dark:border-white/[0.06] dark:bg-[#10192f]/60">
                  <div className="flex min-w-0 items-center gap-3.5">
                    <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-500/18 dark:text-amber-400">
                      <FileText className="size-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                        {tPortal("quickActions.transcriptTitle")}
                      </p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {tPortal("quickActions.transcriptDesc")}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <a
                  href={transcriptUrl}
                  download
                  className="group flex items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-slate-50/70 p-4 transition-all hover:border-amber-400 hover:bg-amber-50/40 dark:border-white/[0.08] dark:bg-[#10192f] dark:hover:border-amber-500/45 dark:hover:bg-[#1f1c26]"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-500/18 dark:text-amber-400">
                      <FileText className="size-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                        {tPortal("quickActions.transcriptTitle")}
                      </p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {tPortal("quickActions.transcriptDesc")}
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="size-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-amber-500 dark:text-slate-500 dark:group-hover:text-amber-400" />
                </a>
              )}
            </div>
          </section>

          {/* Today's Schedule Interactive Card (matching student-portal-1.1.png) */}
          <StudentSchedulePanel
            locale={locale}
            todayIso={data.todayIso}
            isSundayToday={data.isSundayToday}
            semester={data.currentSemester}
            weeklyDays={data.weeklyDays}
          />

          {/* Published Academic Results Snapshot (matching student-portal-1.2.png bottom-left) */}
          <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:border-white/[0.08] dark:bg-[#0c1324]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6 dark:border-white/[0.06]">
              <div className="flex items-center gap-3">
                <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-pink-500 text-white shadow-sm shadow-pink-500/30">
                  <FileCheck2 className="size-5" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    {tPortal("gradesSnapshot.title")}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tPortal("gradesSnapshot.subtitle")}
                  </p>
                </div>
              </div>

              <Link
                href={`/${locale}/student/grades`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 transition-colors hover:text-blue-700 dark:text-slate-200 dark:hover:text-blue-400"
              >
                <span>{tPortal("gradesSnapshot.viewAll")}</span>
                <ArrowRight className="size-3.5" />
              </Link>
            </div>

            <div className="p-5 sm:p-6">
              {!latestPublishedSemester ||
              latestPublishedSemester.courses.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-8 text-center text-sm text-slate-500 dark:border-white/10 dark:bg-[#0f172a]/70 dark:text-slate-400">
                  {tPortal("gradesSnapshot.empty")}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      {tAcademic("semesterLabel", {
                        year: latestPublishedSemester.academic_year,
                        term: latestPublishedSemester.term_number,
                      })}
                    </p>
                    {latestPublishedSemester.term_gpa ? (
                      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                        {tPortal("gradesSnapshot.termGpa", {
                          gpa: latestPublishedSemester.term_gpa,
                        })}
                      </span>
                    ) : null}
                  </div>

                  <ul className="space-y-2">
                    {latestPublishedSemester.courses.slice(0, 5).map((course) => (
                      <li
                        key={course.enrollment_id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5 dark:border-white/[0.06] dark:bg-[#11192f]"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-400">
                              {course.course_code}
                            </span>
                            <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                              {localizePair(
                                course.course_title_kh,
                                course.course_title_en,
                                locale,
                              )}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {tAcademic("creditsShort", {
                              credits: course.credits,
                            })}
                            {course.is_replaced_by_retake
                              ? ` • ${tPortal("gradesSnapshot.retakeReplaced")}`
                              : ""}
                          </p>
                        </div>

                        <span
                          className={`inline-flex min-w-10 shrink-0 items-center justify-center rounded-lg px-2.5 py-1 text-xs font-bold tabular-nums ${gradePillStyle(course)}`}
                        >
                          {course.letter_grade}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Right Sidebar Column (4 cols) */}
        <div className="space-y-6 lg:col-span-4">
          {/* Interactive Monthly Calendar + Public Holidays (matching student-portal-1.1.png) */}
          <StudentCalendarCard
            locale={locale}
            todayIso={data.todayIso}
            holidays={calendarHolidaysList}
          />

          {/* Academic Summary Donut Ring Card (matching student-portal-1.2.png right-middle) */}
          <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:border-white/[0.08] dark:bg-[#0c1324]">
            <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4 dark:border-white/[0.06]">
              <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-sm shadow-emerald-500/30">
                <CheckCircle2 className="size-4.5" />
              </span>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {tPortal("progress.title")}
              </h2>
            </div>

            <div className="space-y-5 p-5">
              {/* Circular Progress Donut */}
              <div className="flex flex-col items-center justify-center py-1">
                <div className="relative flex size-32 items-center justify-center">
                  <svg
                    viewBox="0 0 120 120"
                    className="size-full -rotate-90"
                    aria-hidden="true"
                  >
                    <circle
                      cx="60"
                      cy="60"
                      r={ringRadius}
                      fill="none"
                      strokeWidth="9"
                      className="stroke-slate-200 dark:stroke-white/10"
                    />
                    <circle
                      cx="60"
                      cy="60"
                      r={ringRadius}
                      fill="none"
                      strokeWidth="9"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringDashOffset}
                      className="stroke-emerald-500 transition-all duration-500 dark:stroke-emerald-400"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {data.summary?.cumulative_gpa ?? "—"}
                    </span>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {tPortal("progress.gpaScale")}
                    </span>
                  </div>
                </div>
              </div>

              {/* Pill Breakdown Rows matching student-portal-1.2.png */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 dark:border-white/[0.06] dark:bg-[#11192f]">
                  <span className="flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <span className="size-2 rounded-full bg-emerald-500" />
                    {tPortal("progress.cumulativeGpa")}
                  </span>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold tabular-nums text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                    {data.summary?.cumulative_gpa ?? "—"}
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 dark:border-white/[0.06] dark:bg-[#11192f]">
                  <span className="flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <span className="size-2 rounded-full bg-blue-500" />
                    {tPortal("progress.earnedCredits")}
                  </span>
                  <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-bold tabular-nums text-blue-800 dark:bg-blue-500/20 dark:text-blue-300">
                    {data.summary?.total_earned_credits ?? "—"}
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 dark:border-white/[0.06] dark:bg-[#11192f]">
                  <span className="flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <span className="size-2 rounded-full bg-amber-500" />
                    {tPortal("progress.attemptedCredits")}
                  </span>
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold tabular-nums text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                    {data.summary?.total_attempted_credits ?? "—"}
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 dark:border-white/[0.06] dark:bg-[#11192f]">
                  <span className="flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <span className="size-2 rounded-full bg-purple-500" />
                    {tPortal("progress.foundationYear")}
                  </span>
                  <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-semibold text-purple-800 dark:bg-purple-500/20 dark:text-purple-300">
                    {data.profile
                      ? tAcademic(
                          `foundationStatus.${data.profile.foundation_year_status}`,
                        )
                      : "—"}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Academic Info Card (matching student-portal-1.2.png bottom-right) */}
          <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:border-white/[0.08] dark:bg-[#0c1324]">
            <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4 dark:border-white/[0.06]">
              <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500 text-white shadow-sm shadow-indigo-500/30">
                <GraduationCap className="size-4.5" />
              </span>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {tPortal("academicInfo.title")}
              </h2>
            </div>

            <dl className="divide-y divide-slate-100 px-5 py-2 text-xs dark:divide-white/[0.06]">
              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-slate-500 dark:text-slate-400">
                  {tPortal("academicInfo.academicYear")}
                </dt>
                <dd className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 font-semibold tabular-nums text-slate-800 dark:border-white/10 dark:bg-[#131d35] dark:text-white">
                  {data.currentSemester?.academic_year ??
                    tPortal("academicInfo.notAvailable")}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-slate-500 dark:text-slate-400">
                  {tPortal("academicInfo.semester")}
                </dt>
                <dd className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-800 dark:border-white/10 dark:bg-[#131d35] dark:text-white">
                  {data.currentSemester
                    ? toRomanTerm(data.currentSemester.term_number)
                    : tPortal("academicInfo.notAvailable")}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-slate-500 dark:text-slate-400">
                  {tPortal("academicInfo.degree")}
                </dt>
                <dd className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-800 dark:border-white/10 dark:bg-[#131d35] dark:text-white">
                  {data.profile
                    ? tAcademic(`degreeLevels.${data.profile.degree_level}`)
                    : tPortal("academicInfo.notAvailable")}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-slate-500 dark:text-slate-400">
                  {tPortal("academicInfo.generation")}
                </dt>
                <dd className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-800 dark:border-white/10 dark:bg-[#131d35] dark:text-white">
                  {data.profile
                    ? tPortal("hero.generationShort", {
                        generation: data.profile.generation,
                      })
                    : tPortal("academicInfo.notAvailable")}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-slate-500 dark:text-slate-400">
                  {tPortal("academicInfo.shift")}
                </dt>
                <dd className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-800 dark:border-white/10 dark:bg-[#131d35] dark:text-white">
                  {data.profile
                    ? tAcademic(`shifts.${data.profile.study_shift}`)
                    : tPortal("academicInfo.notAvailable")}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-slate-500 dark:text-slate-400">
                  {tPortal("academicInfo.status")}
                </dt>
                <dd className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                  {data.profile
                    ? tAcademic(
                        `studentEnrollmentStatus.${data.profile.enrollment_status}`,
                      )
                    : tPortal("academicInfo.notAvailable")}
                </dd>
              </div>

              {data.profile &&
              data.profile.student_type === "MONK_NOVICE" &&
              (data.profile.pagoda_name_kh || data.profile.pagoda_name_en) ? (
                <div className="flex items-center justify-between gap-3 py-3">
                  <dt className="shrink-0 text-slate-500 dark:text-slate-400">
                    {tPortal("academicInfo.pagoda")}
                  </dt>
                  <dd className="truncate rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                    {localizePair(
                      data.profile.pagoda_name_kh,
                      data.profile.pagoda_name_en,
                      locale,
                    )}
                  </dd>
                </div>
              ) : null}
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}
