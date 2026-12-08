import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BookOpenCheck,
  Building2,
  CalendarDays,
  CalendarOff,
  Clock,
  Download,
  FileText,
  GraduationCap,
  IdCard,
  Landmark,
  MapPin,
  UserRound,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  getMyTranscriptPdfUrl,
  type AcademicSummary,
  type FoundationYearStatus,
  type Holiday,
  type HolidayCategory,
  type ScheduleDay,
  type StudentEnrollmentStatus,
  type StudentProfile,
  type User,
} from "@/lib/api-client";

export interface StudentOverviewData {
  profile: StudentProfile | null;
  summary: AcademicSummary | null;
  weeklyDays: ScheduleDay[];
  weeklyClassesCount: number | null;
  pausedDaysThisWeek: number;
  upcomingHolidays: Holiday[];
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

function formatIsoDateShort(isoDate: string, locale: string): string {
  const parts = isoDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return isoDate;
  }
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return new Intl.DateTimeFormat(locale === "km" ? "km-KH" : "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

function formatHolidayRange(
  startIso: string,
  endIso: string,
  locale: string,
): string {
  if (startIso === endIso) {
    return formatIsoDateShort(startIso, locale);
  }
  return `${formatIsoDateShort(startIso, locale)} – ${formatIsoDateShort(endIso, locale)}`;
}

function foundationVariant(
  status: FoundationYearStatus,
): "success" | "secondary" | "warning" {
  switch (status) {
    case "COMPLETED":
      return "success";
    case "EXEMPT":
      return "secondary";
    case "IN_PROGRESS":
      return "warning";
  }
}

function enrollmentStatusVariant(
  status: StudentEnrollmentStatus,
): "success" | "info" | "warning" | "destructive" {
  switch (status) {
    case "ACTIVE":
      return "success";
    case "GRADUATED":
      return "info";
    case "ON_LEAVE":
      return "warning";
    case "SUSPENDED":
    case "WITHDRAWN":
      return "destructive";
  }
}

function holidayCategoryVariant(
  category: HolidayCategory,
): "warning" | "destructive" | "info" {
  switch (category) {
    case "BUDDHIST":
      return "warning";
    case "NATIONAL":
      return "destructive";
    case "INTERNATIONAL":
      return "info";
  }
}

export async function StudentOverviewView({
  locale,
  user,
  data,
}: StudentOverviewViewProps) {
  const [tCommon, tStu, tAcademic, tSchedule, tHolidays] = await Promise.all([
    getTranslations("overview.common"),
    getTranslations("overview.student"),
    getTranslations("academic"),
    getTranslations("scheduleView"),
    getTranslations("adminHolidays"),
  ]);

  const studentDisplayName = data.profile
    ? localizePair(data.profile.full_name_kh, data.profile.full_name_en, locale)
    : localizePair(user.full_name_kh, user.full_name_en, locale);

  const numberFormatter = new Intl.NumberFormat(
    locale === "km" ? "km-KH" : "en-US",
  );
  const nextHoliday = data.upcomingHolidays[0] ?? null;
  const transcriptUrl = getMyTranscriptPdfUrl();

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

  const activeScheduleDays = data.weeklyDays.filter(
    (day) => day.slots.length > 0 || day.is_paused_holiday,
  );
  const hasAnyWeeklyClass = data.weeklyDays.some((day) => day.slots.length > 0);

  return (
    <div className="space-y-6">
      {/* Mobile-First Bilingual Welcome & Student Identity Banner */}
      <Card className="border-amber-200/80 bg-gradient-to-br from-amber-50/70 via-card to-card dark:border-amber-900/50 dark:from-amber-950/35 dark:via-card dark:to-card">
        <CardHeader className="gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="warning">
              <Building2 className="size-3" />
              {tCommon("campusBadge")}
            </Badge>
            <Badge variant="secondary">
              <Clock className="size-3" />
              {tCommon("monSatBadge")}
            </Badge>
          </div>
          <CardTitle className="text-xl font-bold text-stone-900 sm:text-2xl">
            {tStu("welcomeTitle", { name: studentDisplayName })}
          </CardTitle>
          <CardDescription className="max-w-3xl text-sm text-stone-600">
            {tStu("subtitle")}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4 pt-0">
          {data.isUnlinkedProfile ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-800" />
              <span>{tStu("unlinkedProfileNotice")}</span>
            </div>
          ) : data.profile ? (
            <div className="rounded-xl border border-stone-200/90 bg-white/90 p-4 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-stone-500">
                  <IdCard className="size-3.5 text-amber-800" />
                  <span>{tStu("profileCardTitle")}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge
                    variant={
                      data.profile.student_type === "MONK_NOVICE"
                        ? "warning"
                        : "secondary"
                    }
                  >
                    {tAcademic(`studentTypes.${data.profile.student_type}`)}
                  </Badge>
                  <Badge variant="outline">
                    {tStu("generationBadge", {
                      generation: data.profile.generation,
                    })}
                  </Badge>
                  <Badge
                    variant={enrollmentStatusVariant(
                      data.profile.enrollment_status,
                    )}
                  >
                    {tAcademic(
                      `studentEnrollmentStatus.${data.profile.enrollment_status}`,
                    )}
                  </Badge>
                </div>
              </div>

              <Separator className="my-3" />

              <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                <div className="min-w-0">
                  <dt className="text-xs text-stone-500">
                    {tStu("studentCodeLabel")}
                  </dt>
                  <dd className="mt-0.5 font-mono font-semibold text-stone-900">
                    {data.profile.student_code}
                  </dd>
                </div>

                <div className="min-w-0">
                  <dt className="text-xs text-stone-500">
                    {tStu("facultyMajorLabel")}
                  </dt>
                  <dd className="mt-0.5 font-medium text-stone-900">
                    {localizePair(
                      data.profile.major.name_kh,
                      data.profile.major.name_en,
                      locale,
                    )}
                  </dd>
                  <dd className="text-xs text-stone-500">
                    {localizePair(
                      data.profile.faculty.name_kh,
                      data.profile.faculty.name_en,
                      locale,
                    )}
                  </dd>
                </div>

                <div className="min-w-0">
                  <dt className="text-xs text-stone-500">
                    {tStu("shiftLabel")}
                  </dt>
                  <dd className="mt-0.5 font-medium text-stone-900">
                    {tAcademic(`shifts.${data.profile.study_shift}`)}
                  </dd>
                  <dd className="text-xs text-stone-500">
                    {tAcademic(`degreeLevels.${data.profile.degree_level}`)}
                  </dd>
                </div>

                <div className="min-w-0">
                  <dt className="text-xs text-stone-500">
                    {tStu("foundationLabel")}
                  </dt>
                  <dd className="mt-1">
                    <Badge
                      variant={foundationVariant(
                        data.profile.foundation_year_status,
                      )}
                    >
                      {tAcademic(
                        `foundationStatus.${data.profile.foundation_year_status}`,
                      )}
                    </Badge>
                  </dd>
                </div>
              </dl>

              {monasticText ? (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50/80 px-3 py-2 text-xs text-amber-950">
                  <Landmark className="size-3.5 shrink-0 text-amber-800" />
                  <span className="font-semibold">
                    {tStu("monasticLabel")}:
                  </span>
                  <span>{monasticText}</span>
                </div>
              ) : null}
            </div>
          ) : null}

          {data.pausedDaysThisWeek > 0 ? (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-950"
            >
              <div className="flex items-center gap-2">
                <CalendarOff className="size-4 shrink-0 text-amber-800" />
                <span>
                  {tStu("holidayAlertDesc", { count: data.pausedDaysThisWeek })}
                </span>
              </div>
              <Badge variant="warning">{tCommon("holidayPauseTag")}</Badge>
            </div>
          ) : null}

          {data.hasPartialLoadError ? (
            <div
              role="status"
              className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900"
            >
              <AlertTriangle className="size-4 shrink-0 text-amber-700" />
              <span>{tCommon("partialLoadWarning")}</span>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Top Live KPI Stat Cards (Mobile-First 1 → 2 → 4 Columns) */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href={`/${locale}/student/grades`}
          className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Card className="h-full justify-between gap-4 py-5 transition-all group-hover:-translate-y-0.5 group-hover:border-amber-300 group-hover:shadow-sm">
            <CardContent className="space-y-3 px-5">
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-medium text-stone-500">
                  {tStu("kpi.cumulativeGpa")}
                </p>
                <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-900">
                  <Award className="size-4" />
                </span>
              </div>
              <p className="text-3xl font-bold tracking-tight tabular-nums text-stone-900">
                {data.summary?.cumulative_gpa ?? "—"}
              </p>
            </CardContent>
            <CardFooter className="px-5 pt-0">
              <p className="text-xs text-stone-500">
                {tStu("kpi.cumulativeGpaSub")}
              </p>
            </CardFooter>
          </Card>
        </Link>

        <Link
          href={`/${locale}/student/grades`}
          className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Card className="h-full justify-between gap-4 py-5 transition-all group-hover:-translate-y-0.5 group-hover:border-amber-300 group-hover:shadow-sm">
            <CardContent className="space-y-3 px-5">
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-medium text-stone-500">
                  {tStu("kpi.earnedCredits")}
                </p>
                <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-900">
                  <BookOpenCheck className="size-4" />
                </span>
              </div>
              <p className="text-3xl font-bold tracking-tight tabular-nums text-stone-900">
                {data.summary?.total_earned_credits ?? "—"}
              </p>
            </CardContent>
            <CardFooter className="px-5 pt-0">
              <p className="text-xs text-stone-500">
                {data.summary
                  ? tStu("kpi.earnedCreditsSub", {
                      attempted: data.summary.total_attempted_credits,
                    })
                  : tCommon("none")}
              </p>
            </CardFooter>
          </Card>
        </Link>

        <Link
          href={`/${locale}/student/schedule`}
          className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Card className="h-full justify-between gap-4 py-5 transition-all group-hover:-translate-y-0.5 group-hover:border-amber-300 group-hover:shadow-sm">
            <CardContent className="space-y-3 px-5">
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-medium text-stone-500">
                  {tStu("kpi.weeklyClasses")}
                </p>
                <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-900">
                  <CalendarDays className="size-4" />
                </span>
              </div>
              <p className="text-3xl font-bold tracking-tight tabular-nums text-stone-900">
                {data.weeklyClassesCount === null
                  ? "—"
                  : numberFormatter.format(data.weeklyClassesCount)}
              </p>
            </CardContent>
            <CardFooter className="px-5 pt-0">
              <p className="text-xs text-stone-500">
                {tStu("kpi.weeklyClassesSub")}
              </p>
            </CardFooter>
          </Card>
        </Link>

        <Link
          href={`/${locale}/student/schedule`}
          className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Card className="h-full justify-between gap-4 py-5 transition-all group-hover:-translate-y-0.5 group-hover:border-amber-300 group-hover:shadow-sm">
            <CardContent className="space-y-3 px-5">
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-medium text-stone-500">
                  {tStu("kpi.nextHoliday")}
                </p>
                <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-900">
                  <CalendarOff className="size-4" />
                </span>
              </div>
              <p className="line-clamp-2 text-lg font-bold leading-snug text-stone-900">
                {nextHoliday
                  ? localizePair(nextHoliday.name_kh, nextHoliday.name_en, locale)
                  : tStu("kpi.noNextHoliday")}
              </p>
            </CardContent>
            <CardFooter className="px-5 pt-0">
              <p className="text-xs text-stone-500">
                {nextHoliday
                  ? formatHolidayRange(
                      nextHoliday.start_date,
                      nextHoliday.end_date,
                      locale,
                    )
                  : tCommon("noUpcomingHolidays")}
              </p>
            </CardFooter>
          </Card>
        </Link>
      </section>

      {/* One-Click Student Portal Shortcuts */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-stone-900">
          {tStu("quickActionsTitle")}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="flex flex-col justify-between gap-4 py-5 transition-colors hover:border-amber-300">
            <CardHeader className="gap-2 px-5">
              <span className="inline-flex size-10 items-center justify-center rounded-xl bg-stone-100 text-stone-800">
                <UserRound className="size-5" />
              </span>
              <CardTitle className="text-base text-stone-900">
                {tStu("quickActions.profile.title")}
              </CardTitle>
              <CardDescription className="text-xs leading-relaxed">
                {tStu("quickActions.profile.desc")}
              </CardDescription>
            </CardHeader>
            <CardFooter className="px-5 pt-0">
              <Button
                asChild
                variant="secondary"
                size="sm"
                className="w-full justify-between"
              >
                <Link href={`/${locale}/student/profile`}>
                  <span>{tCommon("openModule")}</span>
                  <ArrowRight className="size-3.5" />
                </Link>
              </Button>
            </CardFooter>
          </Card>

          <Card className="flex flex-col justify-between gap-4 py-5 transition-colors hover:border-amber-300">
            <CardHeader className="gap-2 px-5">
              <span className="inline-flex size-10 items-center justify-center rounded-xl bg-sky-100 text-sky-900">
                <CalendarDays className="size-5" />
              </span>
              <CardTitle className="text-base text-stone-900">
                {tStu("quickActions.schedule.title")}
              </CardTitle>
              <CardDescription className="text-xs leading-relaxed">
                {tStu("quickActions.schedule.desc")}
              </CardDescription>
            </CardHeader>
            <CardFooter className="px-5 pt-0">
              <Button
                asChild
                variant="secondary"
                size="sm"
                className="w-full justify-between"
              >
                <Link href={`/${locale}/student/schedule`}>
                  <span>{tCommon("openModule")}</span>
                  <ArrowRight className="size-3.5" />
                </Link>
              </Button>
            </CardFooter>
          </Card>

          <Card className="flex flex-col justify-between gap-4 py-5 transition-colors hover:border-amber-300">
            <CardHeader className="gap-2 px-5">
              <span className="inline-flex size-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-900">
                <GraduationCap className="size-5" />
              </span>
              <CardTitle className="text-base text-stone-900">
                {tStu("quickActions.grades.title")}
              </CardTitle>
              <CardDescription className="text-xs leading-relaxed">
                {tStu("quickActions.grades.desc")}
              </CardDescription>
            </CardHeader>
            <CardFooter className="px-5 pt-0">
              <Button
                asChild
                variant="secondary"
                size="sm"
                className="w-full justify-between"
              >
                <Link href={`/${locale}/student/grades`}>
                  <span>{tCommon("openModule")}</span>
                  <ArrowRight className="size-3.5" />
                </Link>
              </Button>
            </CardFooter>
          </Card>

          <Card className="flex flex-col justify-between gap-4 py-5 transition-colors hover:border-amber-300">
            <CardHeader className="gap-2 px-5">
              <span className="inline-flex size-10 items-center justify-center rounded-xl bg-amber-100 text-amber-900">
                <FileText className="size-5" />
              </span>
              <CardTitle className="text-base text-stone-900">
                {tStu("quickActions.transcript.title")}
              </CardTitle>
              <CardDescription className="text-xs leading-relaxed">
                {tStu("quickActions.transcript.desc")}
              </CardDescription>
            </CardHeader>
            <CardFooter className="px-5 pt-0">
              {data.isUnlinkedProfile ? (
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  disabled
                  className="w-full justify-between"
                >
                  <span>{tStu("quickActions.transcript.title")}</span>
                  <Download className="size-3.5" />
                </Button>
              ) : (
                <Button
                  asChild
                  variant="default"
                  size="sm"
                  className="w-full justify-between"
                >
                  <a href={transcriptUrl}>
                    <span>{tCommon("openModule")}</span>
                    <Download className="size-3.5" />
                  </a>
                </Button>
              )}
            </CardFooter>
          </Card>
        </div>
      </section>

      {/* This Week's Schedule Snapshot & Upcoming Campus Holidays */}
      <section className="grid gap-6 lg:grid-cols-3">
        <Card className="flex flex-col lg:col-span-2">
          <CardHeader>
            <div className="flex items-center gap-2">
              <CalendarDays className="size-4 text-amber-800" />
              <CardTitle className="text-lg text-stone-900">
                {tStu("weeklyClassesTitle")}
              </CardTitle>
            </div>
            <CardDescription>{tStu("weeklyClassesDesc")}</CardDescription>
          </CardHeader>

          <Separator />

          <CardContent className="flex-1">
            {!hasAnyWeeklyClass && activeScheduleDays.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-stone-200 bg-stone-50/70 px-4 py-8 text-center">
                <CalendarDays className="size-6 text-stone-400" />
                <p className="text-sm text-stone-600">
                  {tStu("weeklyClassesEmpty")}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {activeScheduleDays.map((day) => (
                  <div
                    key={day.date}
                    className="rounded-xl border border-stone-200/90 bg-stone-50/40 p-3.5 sm:p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-stone-900">
                          {tSchedule(`daysFull.${day.day}`)}
                        </span>
                        <span className="text-xs text-stone-500">
                          {formatIsoDateShort(day.date, locale)}
                        </span>
                      </div>
                      {day.is_paused_holiday ? (
                        <Badge variant="warning">
                          <CalendarOff className="size-3" />
                          {tCommon("holidayPauseTag")}
                        </Badge>
                      ) : null}
                    </div>

                    {day.slots.length > 0 ? (
                      <ul className="mt-2.5 space-y-2">
                        {day.slots.map((slot) => {
                          const courseTitle = localizePair(
                            slot.title_kh,
                            slot.title_en,
                            locale,
                          );
                          const roomText = slot.room
                            ? tAcademic("roomLabel", { room: slot.room })
                            : tAcademic("roomTba");
                          return (
                            <li
                              key={`${day.date}-${slot.section_id}`}
                              className="flex flex-col gap-1 rounded-lg border border-stone-200/80 bg-white px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-xs font-semibold text-amber-900">
                                    {slot.course_code}
                                  </span>
                                  <span className="text-sm font-medium text-stone-900">
                                    {courseTitle}
                                  </span>
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-stone-500">
                                  <span>
                                    {tAcademic(`shifts.${slot.shift}`)}
                                  </span>
                                  <span>•</span>
                                  <span className="inline-flex items-center gap-1">
                                    <MapPin className="size-3 text-stone-400" />
                                    {roomText}
                                  </span>
                                </div>
                              </div>
                              <div className="shrink-0 text-xs font-semibold tabular-nums text-stone-700">
                                {slot.start_time} – {slot.end_time}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </CardContent>

          <CardFooter className="justify-end border-t border-stone-100 pt-4">
            <Button asChild variant="outline" size="sm">
              <Link href={`/${locale}/student/schedule`}>
                {tCommon("viewAll")}
                <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </CardFooter>
        </Card>

        {/* Upcoming Campus Holidays */}
        <Card className="flex flex-col">
          <CardHeader>
            <div className="flex items-center gap-2">
              <CalendarOff className="size-4 text-amber-800" />
              <CardTitle className="text-lg text-stone-900">
                {tStu("upcomingHolidaysTitle")}
              </CardTitle>
            </div>
            <CardDescription>{tStu("upcomingHolidaysDesc")}</CardDescription>
          </CardHeader>

          <Separator />

          <CardContent className="flex-1">
            {data.upcomingHolidays.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-stone-200 bg-stone-50/70 px-4 py-8 text-center">
                <CalendarDays className="size-6 text-stone-400" />
                <p className="text-sm text-stone-600">
                  {tCommon("noUpcomingHolidays")}
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-stone-100">
                {data.upcomingHolidays.slice(0, 6).map((holiday) => (
                  <li
                    key={holiday.id}
                    className="space-y-1 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-stone-900">
                        {localizePair(holiday.name_kh, holiday.name_en, locale)}
                      </span>
                      <Badge variant={holidayCategoryVariant(holiday.category)}>
                        {tHolidays(`categories.${holiday.category}`)}
                      </Badge>
                    </div>
                    <p className="text-xs text-stone-500">
                      {formatHolidayRange(
                        holiday.start_date,
                        holiday.end_date,
                        locale,
                      )}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>

          <CardFooter className="justify-end border-t border-stone-100 pt-4">
            <Button asChild variant="outline" size="sm">
              <Link href={`/${locale}/student/schedule`}>
                {tStu("quickActions.schedule.title")}
                <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </CardFooter>
        </Card>
      </section>
    </div>
  );
}
