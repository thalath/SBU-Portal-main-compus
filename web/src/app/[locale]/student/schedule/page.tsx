import { getTranslations, setRequestLocale } from "next-intl/server";
import { AppShell } from "@/components/AppShell";
import { ScheduleGrid } from "@/components/schedule/ScheduleGrid";
import {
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

  try {
    const cookieHeader = await getServerCookieHeader();
    const res = await getStudentSchedule(
      {
        date: resolvedSearch.date,
        semester_id: resolvedSearch.semester_id,
      },
      cookieHeader,
    );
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
  } catch {
    initialError = t("loadError");
  }

  return (
    <AppShell user={user}>
      <ScheduleGrid
        role="STUDENT"
        initialSchedule={initialSchedule}
        initialError={initialError}
      />
    </AppShell>
  );
}
