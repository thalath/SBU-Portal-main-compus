import { getTranslations, setRequestLocale } from "next-intl/server";
import { AppShell } from "@/components/AppShell";
import { StudentFormClient } from "@/components/admin/StudentFormClient";
import {
  listFaculties,
  listMajors,
  listUsers,
  type Faculty,
  type Major,
  type User,
} from "@/lib/api-client";
import { getServerCookieHeader, requireServerUser } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export default async function AdminNewStudentPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const currentUser = await requireServerUser(locale, ["ADMIN"]);
  const t = await getTranslations("adminStudents.form");

  let faculties: Faculty[] = [];
  let majors: Major[] = [];
  let studentUsers: User[] = [];
  let initialError: string | null = null;

  try {
    const cookieHeader = await getServerCookieHeader();
    const [facRes, majRes, userRes] = await Promise.all([
      listFaculties({ is_active: true }, cookieHeader),
      listMajors({ is_active: true }, cookieHeader),
      listUsers({ role: "STUDENT" }, cookieHeader),
    ]);
    if (facRes.ok && "items" in facRes.data) {
      faculties = facRes.data.items;
    } else {
      initialError = t("errors.loadFailed");
    }
    if (majRes.ok && "items" in majRes.data) {
      majors = majRes.data.items;
    }
    if (userRes.ok && "items" in userRes.data) {
      studentUsers = userRes.data.items;
    }
  } catch {
    initialError = t("errors.loadFailed");
  }

  return (
    <AppShell user={currentUser}>
      <StudentFormClient
        mode="create"
        faculties={faculties}
        majors={majors}
        studentUsers={studentUsers}
        initialError={initialError}
      />
    </AppShell>
  );
}
