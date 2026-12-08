import { getTranslations, setRequestLocale } from "next-intl/server";
import { AppShell } from "@/components/AppShell";
import { ScheduleGrid } from "@/components/schedule/ScheduleGrid";
import {
  getInstructorSchedule,
  type WeeklyScheduleResponse,
} from "@/lib/api-client";
import { getServerCookieHeader, requireServerUser } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export default async function InstructorSchedulePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ date?: string; semester_id?: string }>;
}) {
  const { locale } = await params;
  const resolvedSearch = await searchParams;
  setRequestLocale(locale);

  const user = await requireServerUser(locale, ["INSTRUCTOR"]);
  const t = await getTranslations("scheduleView");

  let initialSchedule: WeeklyScheduleResponse | null = null;
  let initialError: string | null = null;

  try {
    const cookieHeader = await getServerCookieHeader();
    const res = await getInstructorSchedule(
      {
        date: resolvedSearch.date,
        semester_id: resolvedSearch.semester_id,
      },
      cookieHeader,
    );
    if (res.ok && "days" in res.data) {
      initialSchedule = res.data;
    } else {
      initialError = t("loadError");
    }
  } catch {
    initialError = t("loadError");
  }

  return (
    <AppShell user={user}>
      <ScheduleGrid
        role="INSTRUCTOR"
        initialSchedule={initialSchedule}
        initialError={initialError}
      />
    </AppShell>
  );
}
