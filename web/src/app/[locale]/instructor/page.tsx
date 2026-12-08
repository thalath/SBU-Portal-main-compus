import { setRequestLocale } from "next-intl/server";
import { AppShell } from "@/components/AppShell";
import {
  InstructorOverviewView,
  type InstructorOverviewData,
} from "@/components/instructor/InstructorOverviewView";
import {
  getInstructorSchedule,
  listHolidays,
  listInstructorSections,
  type Holiday,
  type SectionSummary,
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

export default async function InstructorDashboardPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const user = await requireServerUser(locale, ["INSTRUCTOR"]);
  const cookieHeader = await getServerCookieHeader();
  const todayPhnomPenh = getTodayPhnomPenhIsoDate();

  const [sectionsRes, scheduleRes, holidaysRes] = await Promise.allSettled([
    listInstructorSections({}, cookieHeader),
    getInstructorSchedule({}, cookieHeader),
    listHolidays({ from: todayPhnomPenh }, cookieHeader),
  ]);

  let hasPartialLoadError = false;

  let sections: SectionSummary[] = [];
  let assignedSectionsCount: number | null = null;
  let draftCount: number | null = null;
  let submittedCount: number | null = null;
  let lockedCount: number | null = null;
  let totalEnrolledCount: number | null = null;

  if (
    sectionsRes.status === "fulfilled" &&
    sectionsRes.value.ok &&
    "items" in sectionsRes.value.data
  ) {
    sections = sectionsRes.value.data.items;
    assignedSectionsCount = sectionsRes.value.data.total;
    draftCount = sections.filter((s) => s.grade_status === "DRAFT").length;
    submittedCount = sections.filter(
      (s) => s.grade_status === "SUBMITTED",
    ).length;
    lockedCount = sections.filter(
      (s) => s.grade_status === "PUBLISHED_LOCKED",
    ).length;
    totalEnrolledCount = sections.reduce(
      (acc, sec) => acc + sec.enrolled_count,
      0,
    );
  } else {
    hasPartialLoadError = true;
  }

  let pausedDaysThisWeek: number | null = null;
  let upcomingHolidays: Holiday[] = [];

  if (
    scheduleRes.status === "fulfilled" &&
    scheduleRes.value.ok &&
    "days" in scheduleRes.value.data
  ) {
    pausedDaysThisWeek = scheduleRes.value.data.days.filter(
      (day) => day.is_paused_holiday,
    ).length;
    upcomingHolidays = scheduleRes.value.data.upcoming_holidays;
  } else {
    hasPartialLoadError = true;
  }

  if (
    upcomingHolidays.length === 0 &&
    holidaysRes.status === "fulfilled" &&
    holidaysRes.value.ok &&
    "items" in holidaysRes.value.data
  ) {
    upcomingHolidays = holidaysRes.value.data.items;
  }

  const overviewData: InstructorOverviewData = {
    sections,
    assignedSectionsCount,
    draftCount,
    submittedCount,
    lockedCount,
    totalEnrolledCount,
    pausedDaysThisWeek,
    upcomingHolidays,
    hasPartialLoadError,
  };

  return (
    <AppShell user={user}>
      <InstructorOverviewView
        locale={locale}
        user={user}
        data={overviewData}
      />
    </AppShell>
  );
}
