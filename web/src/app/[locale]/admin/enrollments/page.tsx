import { getTranslations, setRequestLocale } from "next-intl/server";
import { AppShell } from "@/components/AppShell";
import { EnrollmentsClient } from "@/components/admin/EnrollmentsClient";
import {
  listEnrollments,
  listManagedSections,
  listSemesters,
  listStudents,
  type EnrollmentListResponse,
  type ManagedSection,
  type Semester,
  type StudentProfile,
} from "@/lib/api-client";
import { getServerCookieHeader, requireServerUser } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export default async function AdminEnrollmentsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const currentUser = await requireServerUser(locale, ["ADMIN"]);
  const t = await getTranslations("adminEnrollments");

  let initialData: EnrollmentListResponse = {
    items: [],
    total: 0,
    page: 1,
    page_size: 25,
    total_pages: 0,
  };
  let semesters: Semester[] = [];
  let sections: ManagedSection[] = [];
  let initialStudents: StudentProfile[] = [];
  let initialError: string | null = null;

  try {
    const cookieHeader = await getServerCookieHeader();
    const [enrRes, semRes, secRes, stuRes] = await Promise.all([
      listEnrollments({ page: 1, page_size: 25 }, cookieHeader),
      listSemesters({}, cookieHeader),
      listManagedSections({}, cookieHeader),
      listStudents({ page: 1, page_size: 25 }, cookieHeader),
    ]);
    if (enrRes.ok && "items" in enrRes.data) {
      initialData = enrRes.data;
    } else {
      initialError = t("errors.loadFailed");
    }
    if (semRes.ok && "items" in semRes.data) {
      semesters = semRes.data.items;
    }
    if (secRes.ok && "items" in secRes.data) {
      sections = secRes.data.items;
    }
    if (stuRes.ok && "items" in stuRes.data) {
      initialStudents = stuRes.data.items;
    }
  } catch {
    initialError = t("errors.loadFailed");
  }

  return (
    <AppShell user={currentUser}>
      <EnrollmentsClient
        initialData={initialData}
        semesters={semesters}
        sections={sections}
        initialStudents={initialStudents}
        initialError={initialError}
      />
    </AppShell>
  );
}
