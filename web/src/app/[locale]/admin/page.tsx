import { setRequestLocale } from "next-intl/server";
import { AppShell } from "@/components/AppShell";
import {
  AdminOverviewView,
  type AdminOverviewData,
} from "@/components/admin/AdminOverviewView";
import {
  listAdminSections,
  listAuditLogs,
  listHolidays,
  listSemesters,
  listStudents,
  listUsers,
  type AuditLogItem,
  type Holiday,
  type SectionSummary,
  type Semester,
} from "@/lib/api-client";
import { getServerCookieHeader, requireServerUser } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

function getTodayPhnomPenhIsoDate(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Phnom_Penh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export default async function AdminDashboardPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const user = await requireServerUser(locale, ["ADMIN"]);
  const cookieHeader = await getServerCookieHeader();
  const todayPhnomPenh = getTodayPhnomPenhIsoDate();

  const [
    studentsRes,
    semestersRes,
    pendingSectionsRes,
    holidaysRes,
    auditLogsRes,
    usersRes,
  ] = await Promise.allSettled([
    listStudents(
      { page: 1, page_size: 1, enrollment_status: "ACTIVE" },
      cookieHeader,
    ),
    listSemesters({}, cookieHeader),
    listAdminSections({ grade_status: "SUBMITTED" }, cookieHeader),
    listHolidays({ from: todayPhnomPenh }, cookieHeader),
    listAuditLogs({ page: 1, page_size: 6 }, cookieHeader),
    listUsers({}, cookieHeader),
  ]);

  let hasPartialLoadError = false;

  let activeStudentsCount: number | null = null;
  if (
    studentsRes.status === "fulfilled" &&
    studentsRes.value.ok &&
    "total" in studentsRes.value.data
  ) {
    activeStudentsCount = studentsRes.value.data.total;
  } else {
    hasPartialLoadError = true;
  }

  let activeSemester: Semester | null = null;
  if (
    semestersRes.status === "fulfilled" &&
    semestersRes.value.ok &&
    "items" in semestersRes.value.data
  ) {
    activeSemester =
      semestersRes.value.data.items.find((sem) => sem.status === "ACTIVE") ??
      null;
  } else {
    hasPartialLoadError = true;
  }

  let pendingGradeCount: number | null = null;
  let pendingGradeSections: SectionSummary[] = [];
  if (
    pendingSectionsRes.status === "fulfilled" &&
    pendingSectionsRes.value.ok &&
    "items" in pendingSectionsRes.value.data
  ) {
    pendingGradeCount = pendingSectionsRes.value.data.total;
    pendingGradeSections = pendingSectionsRes.value.data.items.slice(0, 5);
  } else {
    hasPartialLoadError = true;
  }

  let upcomingHolidaysCount: number | null = null;
  let nextHoliday: Holiday | null = null;
  if (
    holidaysRes.status === "fulfilled" &&
    holidaysRes.value.ok &&
    "items" in holidaysRes.value.data
  ) {
    upcomingHolidaysCount = holidaysRes.value.data.total;
    nextHoliday = holidaysRes.value.data.items[0] ?? null;
  } else {
    hasPartialLoadError = true;
  }

  let recentAuditLogs: AuditLogItem[] = [];
  if (
    auditLogsRes.status === "fulfilled" &&
    auditLogsRes.value.ok &&
    "items" in auditLogsRes.value.data
  ) {
    recentAuditLogs = auditLogsRes.value.data.items;
  } else {
    hasPartialLoadError = true;
  }

  let activeUsersCount: number | null = null;
  let totalUsersCount: number | null = null;
  if (
    usersRes.status === "fulfilled" &&
    usersRes.value.ok &&
    "items" in usersRes.value.data
  ) {
    totalUsersCount = usersRes.value.data.total;
    activeUsersCount = usersRes.value.data.items.filter(
      (item) => item.is_active,
    ).length;
  } else {
    hasPartialLoadError = true;
  }

  const overviewData: AdminOverviewData = {
    activeStudentsCount,
    activeSemester,
    pendingGradeCount,
    pendingGradeSections,
    upcomingHolidaysCount,
    nextHoliday,
    recentAuditLogs,
    activeUsersCount,
    totalUsersCount,
    hasPartialLoadError,
  };

  return (
    <AppShell user={user}>
      <AdminOverviewView locale={locale} user={user} data={overviewData} />
    </AppShell>
  );
}
