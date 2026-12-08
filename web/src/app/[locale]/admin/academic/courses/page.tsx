import { getTranslations, setRequestLocale } from "next-intl/server";
import { AppShell } from "@/components/AppShell";
import { AcademicCatalogClient } from "@/components/admin/AcademicCatalogClient";
import {
  listCourses,
  listFaculties,
  listMajors,
  type Course,
  type Faculty,
  type Major,
} from "@/lib/api-client";
import { getServerCookieHeader, requireServerUser } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export default async function AdminCoursesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const currentUser = await requireServerUser(locale, ["ADMIN"]);
  const t = await getTranslations("adminAcademic");

  let initialFaculties: Faculty[] = [];
  let initialMajors: Major[] = [];
  let initialCourses: Course[] = [];
  let initialError: string | null = null;

  try {
    const cookieHeader = await getServerCookieHeader();
    const [facRes, majRes, courseRes] = await Promise.all([
      listFaculties({}, cookieHeader),
      listMajors({}, cookieHeader),
      listCourses({}, cookieHeader),
    ]);
    if (facRes.ok && "items" in facRes.data) {
      initialFaculties = facRes.data.items;
    } else {
      initialError = t("errors.loadFailed");
    }
    if (majRes.ok && "items" in majRes.data) {
      initialMajors = majRes.data.items;
    } else {
      initialError = t("errors.loadFailed");
    }
    if (courseRes.ok && "items" in courseRes.data) {
      initialCourses = courseRes.data.items;
    } else {
      initialError = t("errors.loadFailed");
    }
  } catch {
    initialError = t("errors.loadFailed");
  }

  return (
    <AppShell user={currentUser}>
      <AcademicCatalogClient
        tab="courses"
        initialFaculties={initialFaculties}
        initialMajors={initialMajors}
        initialCourses={initialCourses}
        initialError={initialError}
      />
    </AppShell>
  );
}
