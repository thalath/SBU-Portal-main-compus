import { setRequestLocale } from "next-intl/server";
import { AppShell } from "@/components/AppShell";
import {
  StudentOverviewView,
  type StudentOverviewData,
} from "@/components/student/StudentOverviewView";
import {
  getMyGrades,
  getMyStudentProfile,
  getStudentSchedule,
  listHolidays,
  type AcademicSummary,
  type Holiday,
  type ScheduleDay,
  type StudentProfile,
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

function isUnlinkedStudentResponse(
  status: number,
  data: unknown,
): boolean {
  if (status === 404) {
    return true;
  }
  if (
    typeof data === "object" &&
    data !== null &&
    "error" in data &&
    (data as { error?: unknown }).error === "student_profile_not_linked"
  ) {
    return true;
  }
  return false;
}

export default async function StudentDashboardPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const user = await requireServerUser(locale, ["STUDENT"]);
  const cookieHeader = await getServerCookieHeader();
  const todayPhnomPenh = getTodayPhnomPenhIsoDate();

  const [profileRes, gradesRes, scheduleRes, holidaysRes] =
    await Promise.allSettled([
      getMyStudentProfile(cookieHeader),
      getMyGrades(cookieHeader),
      getStudentSchedule({}, cookieHeader),
      listHolidays({ from: todayPhnomPenh }, cookieHeader),
    ]);

  let isUnlinkedProfile = false;
  let hasPartialLoadError = false;

  let profile: StudentProfile | null = null;
  if (profileRes.status === "fulfilled") {
    if (profileRes.value.ok && "student" in profileRes.value.data) {
      profile = profileRes.value.data.student;
    } else if (
      isUnlinkedStudentResponse(profileRes.value.status, profileRes.value.data)
    ) {
      isUnlinkedProfile = true;
    } else {
      hasPartialLoadError = true;
    }
  } else {
    hasPartialLoadError = true;
  }

  let summary: AcademicSummary | null = null;
  if (gradesRes.status === "fulfilled") {
    if (gradesRes.value.ok && "summary" in gradesRes.value.data) {
      summary = gradesRes.value.data.summary;
    } else if (
      isUnlinkedStudentResponse(gradesRes.value.status, gradesRes.value.data)
    ) {
      isUnlinkedProfile = true;
    } else {
      hasPartialLoadError = true;
    }
  } else {
    hasPartialLoadError = true;
  }

  let weeklyDays: ScheduleDay[] = [];
  let weeklyClassesCount: number | null = null;
  let pausedDaysThisWeek = 0;
  let upcomingHolidays: Holiday[] = [];

  if (scheduleRes.status === "fulfilled") {
    if (scheduleRes.value.ok && "days" in scheduleRes.value.data) {
      weeklyDays = scheduleRes.value.data.days;
      weeklyClassesCount = weeklyDays.reduce(
        (acc, day) => acc + day.slots.length,
        0,
      );
      pausedDaysThisWeek = weeklyDays.filter(
        (day) => day.is_paused_holiday && day.slots.length > 0,
      ).length;
      upcomingHolidays = scheduleRes.value.data.upcoming_holidays;
    } else if (
      isUnlinkedStudentResponse(
        scheduleRes.value.status,
        scheduleRes.value.data,
      )
    ) {
      isUnlinkedProfile = true;
    } else {
      hasPartialLoadError = true;
    }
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

  const overviewData: StudentOverviewData = {
    profile,
    summary,
    weeklyDays,
    weeklyClassesCount,
    pausedDaysThisWeek,
    upcomingHolidays,
    isUnlinkedProfile,
    hasPartialLoadError,
  };

  return (
    <AppShell user={user}>
      <StudentOverviewView locale={locale} user={user} data={overviewData} />
    </AppShell>
  );
}
