import { getTranslations, setRequestLocale } from "next-intl/server";
import { AppShell } from "@/components/AppShell";
import { ScheduleGrid } from "@/components/schedule/ScheduleGrid";
import {
  getMyStudentProfile,
  getStudentSchedule,
  type WeeklyScheduleResponse,
} from "@/lib/api-client";
import { getServerCookieHeader, requireServerUser } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export default async function StudentSchedulePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ date?: string; semester_id?: string }>;
}) {
  const { locale } = await params;
  const resolvedSearch = await searchParams;
  setRequestLocale(locale);

  const user = await requireServerUser(locale, ["STUDENT"]);
  const t = await getTranslations("scheduleView");

  let initialSchedule: WeeklyScheduleResponse | null = null;
  let initialError: string | null = null;
  let studentCode: string | null = null;

  try {
    const cookieHeader = await getServerCookieHeader();
    const [scheduleResult, profileResult] = await Promise.allSettled([
      getStudentSchedule(
        {
          date: resolvedSearch.date,
          semester_id: resolvedSearch.semester_id,
        },
        cookieHeader,
      ),
      getMyStudentProfile(cookieHeader),
    ]);

    if (
      profileResult.status === "fulfilled" &&
      profileResult.value.ok &&
      "student" in profileResult.value.data
    ) {
      studentCode = profileResult.value.data.student.student_code;
    }

    if (scheduleResult.status === "fulfilled") {
      const res = scheduleResult.value;
      if (res.ok && "days" in res.data) {
        initialSchedule = res.data;
      } else if (
        "error" in res.data &&
        res.data.error === "student_profile_not_linked"
      ) {
        initialError = t("unlinkedStudentError");
      } else {
        initialError = t("loadError");
      }
    } else {
      initialError = t("loadError");
    }
  } catch {
    initialError = t("loadError");
  }

  return (
    <AppShell user={user} studentCode={studentCode}>
      <ScheduleGrid
        role="STUDENT"
        initialSchedule={initialSchedule}
        initialError={initialError}
      />
    </AppShell>
  );
}
