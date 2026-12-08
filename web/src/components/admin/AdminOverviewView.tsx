import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Building2,
  CalendarOff,
  CalendarRange,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  GraduationCap,
  History,
  LayoutGrid,
  ShieldCheck,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import type {
  AuditLogItem,
  Holiday,
  SectionSummary,
  Semester,
  User,
} from "@/lib/api-client";

export interface AdminOverviewData {
  activeStudentsCount: number | null;
  activeSemester: Semester | null;
  pendingGradeCount: number | null;
  pendingGradeSections: SectionSummary[];
  upcomingHolidaysCount: number | null;
  nextHoliday: Holiday | null;
  recentAuditLogs: AuditLogItem[];
  activeUsersCount: number | null;
  totalUsersCount: number | null;
  hasPartialLoadError: boolean;
}

interface AdminOverviewViewProps {
  locale: string;
  user: User;
  data: AdminOverviewData;
}

const KNOWN_AUDIT_ACTIONS = new Set([
  "USER_CREATED",
  "USER_UPDATED",
  "USER_DEACTIVATED",
  "PASSWORD_CHANGED",
  "STUDENT_CREATED",
  "STUDENT_UPDATED",
  "ENROLLMENT_CREATED",
  "ENROLLMENT_UPDATED",
  "GRADE_DRAFT_SAVED",
  "GRADE_SUBMITTED",
  "GRADE_RETURNED",
  "GRADE_LOCKED",
  "GRADE_OVERRIDDEN",
  "CSV_IMPORT_COMMITTED",
]);

const KNOWN_AUDIT_ENTITY_TYPES = new Set([
  "user",
  "student",
  "enrollment",
  "section",
  "grade",
  "csv_import_job",
]);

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

function formatAuditTimestampShort(iso: string, locale: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat(locale === "km" ? "km-KH" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Phnom_Penh",
  }).format(dt);
}

function auditBadgeVariant(
  action: string,
): "destructive" | "success" | "info" | "warning" | "secondary" {
  switch (action) {
    case "GRADE_OVERRIDDEN":
      return "destructive";
    case "GRADE_LOCKED":
      return "success";
    case "GRADE_SUBMITTED":
    case "GRADE_RETURNED":
    case "GRADE_DRAFT_SAVED":
      return "info";
    case "USER_DEACTIVATED":
    case "CSV_IMPORT_COMMITTED":
      return "warning";
    default:
      return "secondary";
  }
}

interface QuickModuleDef {
  key:
    | "students"
    | "academic"
    | "semesters"
    | "sections"
    | "holidays"
    | "enrollments"
    | "imports"
    | "grades"
    | "auditLogs"
    | "users";
  href: string;
  icon: LucideIcon;
  accentClass: string;
  badgeCount?: number | null;
}

export async function AdminOverviewView({
  locale,
  user,
  data,
}: AdminOverviewViewProps) {
  const [tCommon, tAdmin, tAcademic, tInstructorGrades, tAudit] =
    await Promise.all([
      getTranslations("overview.common"),
      getTranslations("overview.admin"),
      getTranslations("academic"),
      getTranslations("instructorGrades"),
      getTranslations("adminAuditLogs"),
    ]);

  const adminName = localizePair(user.full_name_kh, user.full_name_en, locale);
  const numberFormatter = new Intl.NumberFormat(
    locale === "km" ? "km-KH" : "en-US",
  );

  const formatMetricCount = (value: number | null): string =>
    value === null ? "—" : numberFormatter.format(value);

  const activeSemesterDisplay = data.activeSemester
    ? tAcademic("semesterLabel", {
        year: data.activeSemester.academic_year,
        term: data.activeSemester.term_number,
      })
    : tAdmin("kpi.noActiveSemester");

  const activeSemesterDateRange = data.activeSemester
    ? `${formatIsoDateShort(data.activeSemester.start_date, locale)} – ${formatIsoDateShort(data.activeSemester.end_date, locale)}`
    : tCommon("none");

  const nextHolidaySummary = data.nextHoliday
    ? `${localizePair(data.nextHoliday.name_kh, data.nextHoliday.name_en, locale)} (${formatIsoDateShort(data.nextHoliday.start_date, locale)})`
    : tAdmin("kpi.upcomingHolidaysSub");

  const quickModules: QuickModuleDef[] = [
    {
      key: "students",
      href: `/${locale}/admin/students`,
      icon: GraduationCap,
      accentClass: "bg-amber-100 text-amber-900",
    },
    {
      key: "academic",
      href: `/${locale}/admin/academic/faculties`,
      icon: BookOpen,
      accentClass: "bg-stone-100 text-stone-800",
    },
    {
      key: "semesters",
      href: `/${locale}/admin/semesters`,
      icon: CalendarRange,
      accentClass: "bg-emerald-100 text-emerald-900",
    },
    {
      key: "sections",
      href: `/${locale}/admin/sections`,
      icon: LayoutGrid,
      accentClass: "bg-sky-100 text-sky-900",
    },
    {
      key: "holidays",
      href: `/${locale}/admin/holidays`,
      icon: CalendarOff,
      accentClass: "bg-rose-100 text-rose-900",
    },
    {
      key: "enrollments",
      href: `/${locale}/admin/enrollments`,
      icon: UserPlus,
      accentClass: "bg-indigo-100 text-indigo-900",
    },
    {
      key: "imports",
      href: `/${locale}/admin/imports`,
      icon: FileSpreadsheet,
      accentClass: "bg-teal-100 text-teal-900",
    },
    {
      key: "grades",
      href: `/${locale}/admin/grades`,
      icon: ClipboardCheck,
      accentClass: "bg-amber-100 text-amber-900",
      badgeCount:
        data.pendingGradeCount && data.pendingGradeCount > 0
          ? data.pendingGradeCount
          : null,
    },
    {
      key: "auditLogs",
      href: `/${locale}/admin/audit-logs`,
      icon: History,
      accentClass: "bg-stone-100 text-stone-800",
    },
    {
      key: "users",
      href: `/${locale}/admin/users`,
      icon: ShieldCheck,
      accentClass: "bg-orange-100 text-orange-900",
    },
  ];

  const hasPendingGrades = (data.pendingGradeCount ?? 0) > 0;

  return (
    <div className="space-y-6">
      {/* Institutional Welcome Banner + Active Semester Status Card */}
      <Card className="border-amber-200/80 bg-gradient-to-br from-amber-50/70 via-card to-card dark:border-amber-900/50 dark:from-amber-950/35 dark:via-card dark:to-card">
        <CardHeader className="gap-4">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0 space-y-2.5">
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
                {tAdmin("welcomeTitle", { name: adminName })}
              </CardTitle>
              <CardDescription className="max-w-2xl text-sm text-stone-600">
                {tAdmin("subtitle")}
              </CardDescription>
            </div>

            <Link
              href={`/${locale}/admin/semesters`}
              className="group flex shrink-0 items-center justify-between gap-4 rounded-xl border border-emerald-200/90 bg-white/90 px-4 py-3.5 shadow-2xs transition-all hover:border-emerald-300 hover:bg-white hover:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:border-emerald-800/50 dark:bg-stone-900/90 dark:hover:border-emerald-700/70 dark:hover:bg-stone-900 lg:min-w-72"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-900">
                  <CalendarRange className="size-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-stone-500">
                    {tAdmin("kpi.activeSemester")}
                  </p>
                  <p className="truncate text-sm font-bold text-stone-900">
                    {activeSemesterDisplay}
                  </p>
                  <p className="truncate text-xs text-stone-500">
                    {activeSemesterDateRange}
                  </p>
                </div>
              </div>
              <ArrowRight className="size-4 shrink-0 text-stone-400 transition-transform group-hover:translate-x-0.5 group-hover:text-emerald-800" />
            </Link>
          </div>
        </CardHeader>

        {data.hasPartialLoadError ? (
          <CardContent className="pt-0">
            <div
              role="status"
              className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900"
            >
              <AlertTriangle className="size-4 shrink-0 text-amber-700" />
              <span>{tCommon("partialLoadWarning")}</span>
            </div>
          </CardContent>
        ) : null}
      </Card>

      {/* Top Live KPI Stat Cards (Symmetric 1 → 2 → 4 Columns) */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href={`/${locale}/admin/students`}
          className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Card className="h-full justify-between gap-4 py-5 transition-all group-hover:-translate-y-0.5 group-hover:border-amber-300 group-hover:shadow-sm">
            <CardContent className="space-y-3 px-5">
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-medium text-stone-500">
                  {tAdmin("kpi.students")}
                </p>
                <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-900">
                  <GraduationCap className="size-4" />
                </span>
              </div>
              <p className="text-3xl font-bold tracking-tight tabular-nums text-stone-900">
                {formatMetricCount(data.activeStudentsCount)}
              </p>
            </CardContent>
            <CardFooter className="px-5 pt-0">
              <p className="text-xs text-stone-500">
                {tAdmin("kpi.studentsSub")}
              </p>
            </CardFooter>
          </Card>
        </Link>

        <Link
          href={`/${locale}/admin/grades`}
          className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Card
            className={`h-full justify-between gap-4 py-5 transition-all group-hover:-translate-y-0.5 group-hover:border-amber-300 group-hover:shadow-sm ${
              hasPendingGrades ? "border-amber-300/90 bg-amber-50/40" : ""
            }`}
          >
            <CardContent className="space-y-3 px-5">
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-medium text-stone-500">
                  {tAdmin("kpi.pendingGrades")}
                </p>
                <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-900">
                  <ClipboardCheck className="size-4" />
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-3xl font-bold tracking-tight tabular-nums text-stone-900">
                  {formatMetricCount(data.pendingGradeCount)}
                </p>
                {hasPendingGrades ? (
                  <Badge variant="warning">
                    {tAcademic("gradeStatus.SUBMITTED")}
                  </Badge>
                ) : null}
              </div>
            </CardContent>
            <CardFooter className="px-5 pt-0">
              <p className="text-xs text-stone-500">
                {tAdmin("kpi.pendingGradesSub")}
              </p>
            </CardFooter>
          </Card>
        </Link>

        <Link
          href={`/${locale}/admin/holidays`}
          className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Card className="h-full justify-between gap-4 py-5 transition-all group-hover:-translate-y-0.5 group-hover:border-amber-300 group-hover:shadow-sm">
            <CardContent className="space-y-3 px-5">
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-medium text-stone-500">
                  {tAdmin("kpi.upcomingHolidays")}
                </p>
                <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-900">
                  <CalendarOff className="size-4" />
                </span>
              </div>
              <p className="text-3xl font-bold tracking-tight tabular-nums text-stone-900">
                {formatMetricCount(data.upcomingHolidaysCount)}
              </p>
            </CardContent>
            <CardFooter className="px-5 pt-0">
              <p className="line-clamp-2 text-xs text-stone-500">
                {nextHolidaySummary}
              </p>
            </CardFooter>
          </Card>
        </Link>

        <Link
          href={`/${locale}/admin/users`}
          className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Card className="h-full justify-between gap-4 py-5 transition-all group-hover:-translate-y-0.5 group-hover:border-amber-300 group-hover:shadow-sm">
            <CardContent className="space-y-3 px-5">
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-medium text-stone-500">
                  {tAdmin("kpi.portalUsers")}
                </p>
                <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-orange-900">
                  <ShieldCheck className="size-4" />
                </span>
              </div>
              <p className="text-3xl font-bold tracking-tight tabular-nums text-stone-900">
                {formatMetricCount(data.activeUsersCount)}
              </p>
            </CardContent>
            <CardFooter className="px-5 pt-0">
              <p className="text-xs text-stone-500">
                {data.totalUsersCount === null
                  ? tCommon("none")
                  : tAdmin("kpi.portalUsersSub", {
                      total: numberFormatter.format(data.totalUsersCount),
                    })}
              </p>
            </CardFooter>
          </Card>
        </Link>
      </section>

      {/* Operational Summary Panels: Pending Grade Reviews & Recent Audit Activity */}
      <section className="grid gap-6 lg:grid-cols-2">
        {/* Pending Grade Review Panel */}
        <Card className="flex flex-col">
          <CardHeader>
            <div className="flex items-center gap-2">
              <ClipboardCheck className="size-4 text-amber-800" />
              <CardTitle className="text-lg text-stone-900">
                {tAdmin("pendingGradesPanelTitle")}
              </CardTitle>
            </div>
            <CardDescription>
              {tAdmin("pendingGradesPanelDesc")}
            </CardDescription>
            {data.pendingGradeCount !== null ? (
              <CardAction>
                <Badge variant={hasPendingGrades ? "warning" : "success"}>
                  {numberFormatter.format(data.pendingGradeCount)}
                </Badge>
              </CardAction>
            ) : null}
          </CardHeader>

          <Separator />

          <CardContent className="flex-1">
            {data.pendingGradeSections.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-stone-200 bg-stone-50/70 px-4 py-8 text-center">
                <CheckCircle2 className="size-6 text-emerald-700" />
                <p className="text-sm text-stone-600">
                  {tAdmin("pendingGradesEmpty")}
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-stone-100">
                {data.pendingGradeSections.map((section) => {
                  const courseTitle = localizePair(
                    section.course.title_kh,
                    section.course.title_en,
                    locale,
                  );
                  const instructorName = section.instructor
                    ? localizePair(
                        section.instructor.full_name_kh,
                        section.instructor.full_name_en,
                        locale,
                      )
                    : tAcademic("unassignedInstructor");
                  const daysLabel = section.days_of_week
                    .map((day) => tAcademic(`days.${day}`))
                    .join(" · ");

                  return (
                    <li
                      key={section.id}
                      className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-amber-900">
                            {section.course.course_code}
                          </span>
                          <span className="truncate text-sm font-semibold text-stone-900">
                            {courseTitle}
                          </span>
                          <Badge variant="outline" className="text-[11px]">
                            {section.section_code}
                          </Badge>
                        </div>
                        <p className="text-xs text-stone-600">
                          {instructorName} •{" "}
                          {tAcademic(`shifts.${section.shift}`)} • {daysLabel}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Badge variant="info">
                          {tInstructorGrades("rosterProgress", {
                            graded: section.graded_count,
                            total: section.enrolled_count,
                          })}
                        </Badge>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>

          <CardFooter className="justify-end border-t border-stone-100 pt-4">
            <Button asChild variant="outline" size="sm">
              <Link href={`/${locale}/admin/grades`}>
                {tAdmin("reviewGradesButton")}
                <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </CardFooter>
        </Card>

        {/* Recent Campus Audit Activity Panel */}
        <Card className="flex flex-col">
          <CardHeader>
            <div className="flex items-center gap-2">
              <History className="size-4 text-amber-800" />
              <CardTitle className="text-lg text-stone-900">
                {tAdmin("recentAuditPanelTitle")}
              </CardTitle>
            </div>
            <CardDescription>{tAdmin("recentAuditPanelDesc")}</CardDescription>
          </CardHeader>

          <Separator />

          <CardContent className="flex-1">
            {data.recentAuditLogs.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-stone-200 bg-stone-50/70 px-4 py-8 text-center">
                <History className="size-6 text-stone-400" />
                <p className="text-sm text-stone-600">
                  {tAdmin("recentAuditEmpty")}
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-stone-100">
                {data.recentAuditLogs.map((entry) => {
                  const actionLabel = KNOWN_AUDIT_ACTIONS.has(entry.action)
                    ? tAudit(`actions.${entry.action}`)
                    : entry.action;
                  const entityLabel = KNOWN_AUDIT_ENTITY_TYPES.has(
                    entry.entity_type,
                  )
                    ? tAudit(`entityTypes.${entry.entity_type}`)
                    : entry.entity_type;
                  const actorName = entry.actor
                    ? localizePair(
                        entry.actor.full_name_kh,
                        entry.actor.full_name_en,
                        locale,
                      )
                    : tAudit("systemActor");

                  return (
                    <li
                      key={entry.id}
                      className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={auditBadgeVariant(entry.action)}>
                            {actionLabel}
                          </Badge>
                          <span className="text-xs font-medium text-stone-500">
                            {entityLabel}
                          </span>
                        </div>
                        <span className="text-xs text-stone-500">
                          {formatAuditTimestampShort(entry.created_at, locale)}
                        </span>
                      </div>
                      <p className="text-xs text-stone-700">
                        <span className="font-medium text-stone-900">
                          {actorName}
                        </span>
                        {entry.reason ? (
                          <span className="text-stone-600">
                            {" "}
                            — {entry.reason}
                          </span>
                        ) : null}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>

          <CardFooter className="justify-end border-t border-stone-100 pt-4">
            <Button asChild variant="outline" size="sm">
              <Link href={`/${locale}/admin/audit-logs`}>
                {tAdmin("openAuditButton")}
                <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </CardFooter>
        </Card>
      </section>

      {/* Registrar Quick-Action Modules Launcher Grid */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-stone-900">
            {tAdmin("quickActionsTitle")}
          </h2>
          <p className="text-sm text-stone-600">
            {tAdmin("quickActionsDesc")}
          </p>
        </div>

        <div className="grid gap-3.5 md:grid-cols-2">
          {quickModules.map((mod) => {
            const Icon = mod.icon;
            return (
              <Link
                key={mod.key}
                href={mod.href}
                className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Card className="h-full gap-0 py-4 transition-all group-hover:-translate-y-0.5 group-hover:border-amber-300/90 group-hover:shadow-sm">
                  <CardContent className="flex h-full items-start gap-4 px-5">
                    <span
                      className={`mt-0.5 inline-flex size-10 shrink-0 items-center justify-center rounded-xl ${mod.accentClass}`}
                    >
                      <Icon className="size-5" />
                    </span>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <h3 className="truncate text-sm font-semibold text-stone-900 group-hover:text-amber-900">
                            {tAdmin(`modules.${mod.key}.title`)}
                          </h3>
                          {mod.badgeCount ? (
                            <Badge variant="warning">
                              {numberFormatter.format(mod.badgeCount)}
                            </Badge>
                          ) : null}
                        </div>
                        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-stone-500 transition-colors group-hover:text-amber-900">
                          <span className="hidden sm:inline">
                            {tCommon("openModule")}
                          </span>
                          <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                        </span>
                      </div>
                      <p className="line-clamp-2 text-xs leading-relaxed text-stone-600">
                        {tAdmin(`modules.${mod.key}.desc`)}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
