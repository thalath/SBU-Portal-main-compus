import { getTranslations, setRequestLocale } from "next-intl/server";
import { AppShell } from "@/components/AppShell";
import { SectionGradesClient } from "@/components/instructor/SectionGradesClient";
import {
  getSectionGrades,
  type SectionGradeSheetResponse,
} from "@/lib/api-client";
import { getServerCookieHeader, requireServerUser } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export default async function InstructorSectionGradesPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const user = await requireServerUser(locale, ["INSTRUCTOR"]);
  const t = await getTranslations("instructorGrades");

  let initialSheet: SectionGradeSheetResponse | null = null;
  let initialError: string | null = null;

  try {
    const cookieHeader = await getServerCookieHeader();
    const result = await getSectionGrades(id, cookieHeader);
    if (result.ok && "section" in result.data) {
      initialSheet = result.data;
    } else if ("message" in result.data && result.data.message) {
      initialError = result.data.message;
    } else {
      initialError = t("loadSheetError");
    }
  } catch {
    initialError = t("loadSheetError");
  }

  return (
    <AppShell user={user}>
      <SectionGradesClient
        initialSheet={initialSheet}
        initialError={initialError}
      />
    </AppShell>
  );
}
