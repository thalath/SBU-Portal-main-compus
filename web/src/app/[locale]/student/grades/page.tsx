import { getTranslations, setRequestLocale } from "next-intl/server";
import { AppShell } from "@/components/AppShell";
import { StudentGradesClient } from "@/components/student/StudentGradesClient";
import {
  getMyGrades,
  type StudentAcademicSummaryResponse,
} from "@/lib/api-client";
import { getServerCookieHeader, requireServerUser } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export default async function StudentGradesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const user = await requireServerUser(locale, ["STUDENT"]);
  const t = await getTranslations("studentGrades");

  let initialData: StudentAcademicSummaryResponse | null = null;
  let initialError: string | null = null;

  try {
    const cookieHeader = await getServerCookieHeader();
    const result = await getMyGrades(cookieHeader);
    if (result.ok && "summary" in result.data) {
      initialData = result.data;
    } else if ("message" in result.data && result.data.message) {
      initialError = result.data.message;
    } else {
      initialError = t("loadError");
    }
  } catch {
    initialError = t("loadError");
  }

  return (
    <AppShell user={user} studentCode={initialData?.student.student_code}>
      <StudentGradesClient
        initialData={initialData}
        initialError={initialError}
      />
    </AppShell>
  );
}
