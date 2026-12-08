import { getTranslations, setRequestLocale } from "next-intl/server";
import { AppShell } from "@/components/AppShell";
import { StudentsDirectoryClient } from "@/components/admin/StudentsDirectoryClient";
import {
  listFaculties,
  listMajors,
  listStudents,
  type Faculty,
  type Major,
  type StudentListResponse,
} from "@/lib/api-client";
import { getServerCookieHeader, requireServerUser } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export default async function AdminStudentsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const currentUser = await requireServerUser(locale, ["ADMIN"]);
  const t = await getTranslations("adminStudents");

  let initialData: StudentListResponse = {
    items: [],
    total: 0,
    page: 1,
    page_size: 25,
    total_pages: 0,
  };
  let faculties: Faculty[] = [];
  let majors: Major[] = [];
  let initialError: string | null = null;

  try {
    const cookieHeader = await getServerCookieHeader();
    const [studentsRes, facRes, majRes] = await Promise.all([
      listStudents({ page: 1, page_size: 25 }, cookieHeader),
      listFaculties({}, cookieHeader),
      listMajors({}, cookieHeader),
    ]);

    if (studentsRes.ok && "items" in studentsRes.data) {
      initialData = studentsRes.data;
    } else {
      initialError = t("loadError");
    }
    if (facRes.ok && "items" in facRes.data) {
      faculties = facRes.data.items;
    }
    if (majRes.ok && "items" in majRes.data) {
      majors = majRes.data.items;
    }
  } catch {
    initialError = t("loadError");
  }

  return (
    <AppShell user={currentUser}>
      <StudentsDirectoryClient
        initialData={initialData}
        faculties={faculties}
        majors={majors}
        initialError={initialError}
      />
    </AppShell>
  );
}
