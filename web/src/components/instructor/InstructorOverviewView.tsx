import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Building2,
  CalendarDays,
  CalendarOff,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FilePenLine,
  MapPin,
  Users,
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
import type {
  GradeStatus,
  Holiday,
  HolidayCategory,
  SectionSummary,
  User,
} from "@/lib/api-client";

export interface InstructorOverviewData {
  sections: SectionSummary[];
  assignedSectionsCount: number | null;
  draftCount: number | null;
  submittedCount: number | null;
  lockedCount: number | null;
  totalEnrolledCount: number | null;
  pausedDaysThisWeek: number | null;
  upcomingHolidays: Holiday[];
  hasPartialLoadError: boolean;
}

interface InstructorOverviewViewProps {
  locale: string;
  user: User;
  data: InstructorOverviewData;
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

function gradeStatusVariant(
  status: GradeStatus,
): "warning" | "info" | "success" {
  switch (status) {
    case "DRAFT":
      return "warning";
    case "SUBMITTED":
      return "info";
    case "PUBLISHED_LOCKED":
      return "success";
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

export async function InstructorOverviewView({
  locale,
  user,
  data,
}: InstructorOverviewViewProps) {
  const [tCommon, tInst, tAcademic, tHolidays] = await Promise.all([
    getTranslations("overview.common"),
    getTranslations("overview.instructor"),
    getTranslations("academic"),
    getTranslations("adminHolidays"),
  ]);

  const instructorName = localizePair(
    user.full_name_kh,
    user.full_name_en,
    locale,
  );
  const numberFormatter = new Intl.NumberFormat(
    locale === "km" ? "km-KH" : "en-US",
  );
  const formatCount = (value: number | null): string =>
    value === null ? "—" : numberFormatter.format(value);

  const hasDrafts = (data.draftCount ?? 0) > 0;
  const submittedLockedTotal =
    data.submittedCount !== null && data.lockedCount !== null
      ? data.submittedCount + data.lockedCount
      : null;
  const hasHolidayPauseThisWeek = (data.pausedDaysThisWeek ?? 0) > 0;

  return (
    <div className="space-y-6">
      {/* Welcome Banner + Holiday Pause Indicator */}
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
          <CardTitle className="text-2xl font-bold text-stone-900">
            {tInst("welcomeTitle", { name: instructorName })}
          </CardTitle>
          <CardDescription className="max-w-3xl text-sm text-stone-600">
            {tInst("subtitle")}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-3 pt-0">
          {data.pausedDaysThisWeek !== null ? (
            <div
              role="status"
              className={`flex flex-col gap-2 rounded-xl border px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between ${
                hasHolidayPauseThisWeek
                  ? "border-amber-300 bg-amber-50 text-amber-950"
                  : "border-emerald-200 bg-emerald-50/70 text-emerald-900"
              }`}
            >
              <div className="flex items-start gap-2.5 sm:items-center">
                {hasHolidayPauseThisWeek ? (
                  <CalendarOff className="mt-0.5 size-4 shrink-0 text-amber-800 sm:mt-0" />
                ) : (
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-700 sm:mt-0" />
                )}
                <div>
                  {hasHolidayPauseThisWeek ? (
                    <>
                      <p className="font-semibold">
                        {tInst("holidayAlertTitle")}
                      </p>
                      <p className="text-xs sm:text-sm">
                        {tInst("holidayAlertDesc", {
                          count: data.pausedDaysThisWeek,
                        })}
                      </p>
                    </>
                  ) : (
                    <p>{tInst("noHolidayThisWeek")}</p>
                  )}
                </div>
              </div>
              <Button asChild variant="outline" size="sm" className="shrink-0">
                <Link href={`/${locale}/instructor/schedule`}>
                  {tCommon("openModule")}
                  <ArrowRight className="size-3.5" />
                </Link>
              </Button>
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

      {/* Top Live KPI Stat Cards (Symmetric 1 → 2 → 4 Columns) */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href={`/${locale}/instructor/sections`}
          className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Card className="h-full justify-between gap-4 py-5 transition-all group-hover:-translate-y-0.5 group-hover:border-amber-300 group-hover:shadow-sm">
            <CardContent className="space-y-3 px-5">
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-medium text-stone-500">
                  {tInst("kpi.assignedSections")}
                </p>
                <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-900">
                  <BookOpen className="size-4" />
                </span>
              </div>
              <p className="text-3xl font-bold tracking-tight tabular-nums text-stone-900">
                {formatCount(data.assignedSectionsCount)}
              </p>
            </CardContent>
            <CardFooter className="px-5 pt-0">
              <p className="text-xs text-stone-500">
                {tInst("kpi.assignedSectionsSub")}
              </p>
            </CardFooter>
          </Card>
        </Link>

        <Link
          href={`/${locale}/instructor/sections`}
          className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Card
            className={`h-full justify-between gap-4 py-5 transition-all group-hover:-translate-y-0.5 group-hover:border-amber-300 group-hover:shadow-sm ${
              hasDrafts ? "border-amber-300/90 bg-amber-50/40" : ""
            }`}
          >
            <CardContent className="space-y-3 px-5">
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-medium text-stone-500">
                  {tInst("kpi.draftSheets")}
                </p>
                <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-orange-900">
                  <FilePenLine className="size-4" />
                </span>
              </div>
              <p className="text-3xl font-bold tracking-tight tabular-nums text-stone-900">
                {formatCount(data.draftCount)}
              </p>
            </CardContent>
            <CardFooter className="px-5 pt-0">
              <p className="text-xs text-stone-500">
                {tInst("kpi.draftSheetsSub")}
              </p>
            </CardFooter>
          </Card>
        </Link>

        <Link
          href={`/${locale}/instructor/sections`}
          className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Card className="h-full justify-between gap-4 py-5 transition-all group-hover:-translate-y-0.5 group-hover:border-amber-300 group-hover:shadow-sm">
            <CardContent className="space-y-3 px-5">
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-medium text-stone-500">
                  {tInst("kpi.submittedLocked")}
                </p>
                <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-900">
                  <ClipboardCheck className="size-4" />
                </span>
              </div>
              <p className="text-3xl font-bold tracking-tight tabular-nums text-stone-900">
                {formatCount(submittedLockedTotal)}
              </p>
            </CardContent>
            <CardFooter className="px-5 pt-0">
              <p className="text-xs text-stone-500">
                {data.submittedCount !== null && data.lockedCount !== null
                  ? tInst("kpi.submittedLockedSub", {
                      submitted: numberFormatter.format(data.submittedCount),
                      locked: numberFormatter.format(data.lockedCount),
                    })
                  : tCommon("none")}
              </p>
            </CardFooter>
          </Card>
        </Link>

        <Link
          href={`/${locale}/instructor/sections`}
          className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Card className="h-full justify-between gap-4 py-5 transition-all group-hover:-translate-y-0.5 group-hover:border-amber-300 group-hover:shadow-sm">
            <CardContent className="space-y-3 px-5">
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-medium text-stone-500">
                  {tInst("kpi.totalEnrolled")}
                </p>
                <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-900">
                  <Users className="size-4" />
                </span>
              </div>
              <p className="text-3xl font-bold tracking-tight tabular-nums text-stone-900">
                {formatCount(data.totalEnrolledCount)}
              </p>
            </CardContent>
            <CardFooter className="px-5 pt-0">
              <p className="text-xs text-stone-500">
                {tInst("kpi.totalEnrolledSub")}
              </p>
            </CardFooter>
          </Card>
        </Link>
      </section>

      {/* Teaching Shortcuts */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-stone-900">
          {tInst("quickActionsTitle")}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Card className="flex flex-col justify-between gap-4 py-5 transition-colors hover:border-amber-300">
            <CardHeader className="gap-2">
              <span className="inline-flex size-10 items-center justify-center rounded-xl bg-sky-100 text-sky-900">
                <CalendarDays className="size-5" />
              </span>
              <CardTitle className="text-base text-stone-900">
                {tInst("quickActions.schedule.title")}
              </CardTitle>
              <CardDescription>
                {tInst("quickActions.schedule.desc")}
              </CardDescription>
            </CardHeader>
            <CardFooter className="pt-0">
              <Button
                asChild
                variant="secondary"
                size="sm"
                className="w-full justify-between sm:w-auto"
              >
                <Link href={`/${locale}/instructor/schedule`}>
                  <span>{tCommon("openModule")}</span>
                  <ArrowRight className="size-3.5" />
                </Link>
              </Button>
            </CardFooter>
          </Card>

          <Card className="flex flex-col justify-between gap-4 py-5 transition-colors hover:border-amber-300">
            <CardHeader className="gap-2">
              <span className="inline-flex size-10 items-center justify-center rounded-xl bg-amber-100 text-amber-900">
                <ClipboardCheck className="size-5" />
              </span>
              <CardTitle className="text-base text-stone-900">
                {tInst("quickActions.sections.title")}
              </CardTitle>
              <CardDescription>
                {tInst("quickActions.sections.desc")}
              </CardDescription>
            </CardHeader>
            <CardFooter className="pt-0">
              <Button
                asChild
                variant="secondary"
                size="sm"
                className="w-full justify-between sm:w-auto"
              >
                <Link href={`/${locale}/instructor/sections`}>
                  <span>{tCommon("openModule")}</span>
                  <ArrowRight className="size-3.5" />
                </Link>
              </Button>
            </CardFooter>
          </Card>
        </div>
      </section>

      {/* Assigned Sections & Upcoming Campus Holidays */}
      <section className="grid gap-6 lg:grid-cols-3">
        <Card className="flex flex-col lg:col-span-2">
          <CardHeader>
            <div className="flex items-center gap-2">
              <BookOpen className="size-4 text-amber-800" />
              <CardTitle className="text-lg text-stone-900">
                {tInst("sectionsPanelTitle")}
              </CardTitle>
            </div>
            <CardDescription>{tInst("sectionsPanelDesc")}</CardDescription>
          </CardHeader>

          <Separator />

          <CardContent className="flex-1">
            {data.sections.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-stone-200 bg-stone-50/70 px-4 py-8 text-center">
                <BookOpen className="size-6 text-stone-400" />
                <p className="text-sm text-stone-600">
                  {tInst("sectionsPanelEmpty")}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {data.sections.map((section) => {
                  const courseTitle = localizePair(
                    section.course.title_kh,
                    section.course.title_en,
                    locale,
                  );
                  const daysLabel = section.days_of_week
                    .map((day) => tAcademic(`days.${day}`))
                    .join(" · ");
                  const roomText = section.room
                    ? tAcademic("roomLabel", { room: section.room })
                    : tAcademic("roomTba");

                  return (
                    <div
                      key={section.id}
                      className="flex flex-col gap-3 rounded-xl border border-stone-200/90 bg-stone-50/40 p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-amber-900">
                            {section.course.course_code}
                          </span>
                          <span className="text-sm font-semibold text-stone-900">
                            {courseTitle}
                          </span>
                          <Badge variant="outline" className="text-[11px]">
                            {section.section_code}
                          </Badge>
                          <Badge variant={gradeStatusVariant(section.grade_status)}>
                            {tAcademic(`gradeStatus.${section.grade_status}`)}
                          </Badge>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600">
                          <span>
                            {tAcademic("semesterLabel", {
                              year: section.semester.academic_year,
                              term: section.semester.term_number,
                            })}
                          </span>
                          <span>•</span>
                          <span>{tAcademic(`shifts.${section.shift}`)}</span>
                          <span>•</span>
                          <span>
                            {daysLabel} ({section.start_time}–{section.end_time})
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="size-3 text-stone-400" />
                            {roomText}
                          </span>
                        </div>

                        <p className="text-xs font-medium text-stone-700">
                          {tInst("rosterCount", {
                            graded: section.graded_count,
                            total: section.enrolled_count,
                          })}
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <Button asChild variant="outline" size="sm">
                          <Link
                            href={`/${locale}/instructor/sections/${section.id}/roster`}
                          >
                            <Users className="size-3.5" />
                            {tInst("openRoster")}
                          </Link>
                        </Button>
                        <Button asChild variant="default" size="sm">
                          <Link
                            href={`/${locale}/instructor/sections/${section.id}/grades`}
                          >
                            <ClipboardCheck className="size-3.5" />
                            {tInst("openGrades")}
                          </Link>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>

          {data.sections.length > 0 ? (
            <CardFooter className="justify-end border-t border-stone-100 pt-4">
              <Button asChild variant="outline" size="sm">
                <Link href={`/${locale}/instructor/sections`}>
                  {tCommon("viewAll")}
                  <ArrowRight className="size-3.5" />
                </Link>
              </Button>
            </CardFooter>
          ) : null}
        </Card>

        {/* Upcoming Campus Holidays */}
        <Card className="flex flex-col">
          <CardHeader>
            <div className="flex items-center gap-2">
              <CalendarOff className="size-4 text-amber-800" />
              <CardTitle className="text-lg text-stone-900">
                {tInst("upcomingHolidaysTitle")}
              </CardTitle>
            </div>
            <CardDescription>{tInst("upcomingHolidaysDesc")}</CardDescription>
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
              <Link href={`/${locale}/instructor/schedule`}>
                {tInst("quickActions.schedule.title")}
                <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </CardFooter>
        </Card>
      </section>
    </div>
  );
}
