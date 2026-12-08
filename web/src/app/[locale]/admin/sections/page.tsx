import { getTranslations, setRequestLocale } from "next-intl/server";
import { AppShell } from "@/components/AppShell";
import { SectionsClient } from "@/components/admin/SectionsClient";
import {
  listCourses,
  listManagedSections,
  listSemesters,
  listUsers,
  type Course,
  type ManagedSection,
  type Semester,
  type User,
} from "@/lib/api-client";
import { getServerCookieHeader, requireServerUser } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export default async function AdminSectionsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const currentUser = await requireServerUser(locale, ["ADMIN"]);
  const t = await getTranslations("adminSections");

  let initialSections: ManagedSection[] = [];
  let semesters: Semester[] = [];
  let courses: Course[] = [];
  let instructors: User[] = [];
  let initialError: string | null = null;

  try {
    const cookieHeader = await getServerCookieHeader();
    const [secRes, semRes, courseRes, instRes] = await Promise.all([
      listManagedSections({}, cookieHeader),
      listSemesters({}, cookieHeader),
      listCourses({ is_active: true }, cookieHeader),
      listUsers({ role: "INSTRUCTOR", is_active: true }, cookieHeader),
    ]);
    if (secRes.ok && "items" in secRes.data) {
      initialSections = secRes.data.items;
    } else {
      initialError = t("errors.loadFailed");
    }
    if (semRes.ok && "items" in semRes.data) {
      semesters = semRes.data.items;
    }
    if (courseRes.ok && "items" in courseRes.data) {
      courses = courseRes.data.items;
    }
    if (instRes.ok && "items" in instRes.data) {
      instructors = instRes.data.items;
    }
  } catch {
    initialError = t("errors.loadFailed");
  }

  return (
    <AppShell user={currentUser}>
      <SectionsClient
        initialSections={initialSections}
        semesters={semesters}
        courses={courses}
        instructors={instructors}
        initialError={initialError}
      />
    </AppShell>
  );
}
