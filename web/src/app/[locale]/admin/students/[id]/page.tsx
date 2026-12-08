import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AppShell } from "@/components/AppShell";
import { StudentFormClient } from "@/components/admin/StudentFormClient";
import {
  getStudent,
  getStudentAcademicSummary,
  listFaculties,
  listMajors,
  listUsers,
  type AcademicSummary,
  type Faculty,
  type Major,
  type StudentProfile,
  type User,
} from "@/lib/api-client";
import { getServerCookieHeader, requireServerUser } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export default async function AdminStudentDetailPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const currentUser = await requireServerUser(locale, ["ADMIN"]);
  const t = await getTranslations("adminStudents.form");

  let student: StudentProfile | null = null;
  let summary: AcademicSummary | null = null;
  let faculties: Faculty[] = [];
  let majors: Major[] = [];
  let studentUsers: User[] = [];
  let initialError: string | null = null;

  let isNotFound = false;

  try {
    const cookieHeader = await getServerCookieHeader();
    const [studentRes, summaryRes, facRes, majRes, userRes] = await Promise.all([
      getStudent(id, cookieHeader),
      getStudentAcademicSummary(id, cookieHeader),
      listFaculties({}, cookieHeader),
      listMajors({}, cookieHeader),
      listUsers({ role: "STUDENT" }, cookieHeader),
    ]);

    if (studentRes.status === 404) {
      isNotFound = true;
    } else if (studentRes.ok && "student" in studentRes.data) {
      student = studentRes.data.student;
    } else {
      initialError = t("errors.loadFailed");
    }

    if (summaryRes.ok && "summary" in summaryRes.data) {
      summary = summaryRes.data.summary;
    }
    if (facRes.ok && "items" in facRes.data) {
      faculties = facRes.data.items;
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

  if (isNotFound || !student) {
    notFound();
  }

  return (
    <AppShell user={currentUser}>
      <StudentFormClient
        mode="edit"
        initialStudent={student}
        initialSummary={summary}
        faculties={faculties}
        majors={majors}
        studentUsers={studentUsers}
        initialError={initialError}
      />
    </AppShell>
  );
}
