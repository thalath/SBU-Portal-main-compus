import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AppShell } from "@/components/AppShell";
import {
  getMyStudentProfile,
  type FoundationYearStatus,
  type StudentEnrollmentStatus,
  type StudentProfile,
} from "@/lib/api-client";
import { getServerCookieHeader, requireServerUser } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

function localizedPair(
  locale: string,
  kh: string | null | undefined,
  en: string | null | undefined,
): { primary: string; secondary: string } {
  const k = kh ?? "";
  const e = en ?? "";
  if (locale === "km") {
    return { primary: k || e, secondary: e };
  }
  return { primary: e || k, secondary: k };
}

function foundationBadgeClass(status: FoundationYearStatus): string {
  switch (status) {
    case "COMPLETED":
      return "bg-emerald-100 text-emerald-800";
    case "EXEMPT":
      return "bg-stone-200 text-stone-700";
    case "IN_PROGRESS":
      return "bg-amber-100 text-amber-900";
  }
}

function enrollmentBadgeClass(status: StudentEnrollmentStatus): string {
  switch (status) {
    case "ACTIVE":
      return "bg-emerald-100 text-emerald-800";
    case "GRADUATED":
      return "bg-sky-100 text-sky-800";
    case "ON_LEAVE":
      return "bg-amber-100 text-amber-900";
    case "SUSPENDED":
    case "WITHDRAWN":
      return "bg-rose-100 text-rose-800";
  }
}

export default async function StudentProfilePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const currentUser = await requireServerUser(locale, ["STUDENT"]);
  const t = await getTranslations("studentProfile");
  const tAcad = await getTranslations("academic");

  let student: StudentProfile | null = null;
  let loadError: string | null = null;

  try {
    const cookieHeader = await getServerCookieHeader();
    const res = await getMyStudentProfile(cookieHeader);
    if (res.ok && "student" in res.data) {
      student = res.data.student;
    } else {
      loadError = t("loadError");
    }
  } catch {
    loadError = t("loadError");
  }

  return (
    <AppShell user={currentUser} studentCode={student?.student_code}>
      {loadError || !student ? (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800"
        >
          {loadError ?? t("loadError")}
        </div>
      ) : (
        <div className="space-y-5">
          {/* Header summary card */}
          <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="font-mono text-xs font-semibold uppercase tracking-wide text-amber-800">
                  {student.student_code}
                </p>
                <h1 className="mt-1 text-2xl font-bold text-stone-900">
                  {localizedPair(
                    locale,
                    student.full_name_kh,
                    student.full_name_en,
                  ).primary}
                </h1>
                <p className="text-sm text-stone-500">
                  {localizedPair(
                    locale,
                    student.full_name_kh,
                    student.full_name_en,
                  ).secondary}
                </p>
                <p className="mt-2 text-xs text-stone-600">{t("subtitle")}</p>
              </div>

              <div className="flex flex-wrap gap-2">
                <span
                  className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${
                    student.student_type === "MONK_NOVICE"
                      ? "bg-amber-100 text-amber-900"
                      : "bg-sky-100 text-sky-900"
                  }`}
                >
                  {tAcad(`studentTypes.${student.student_type}`)}
                </span>
                <span
                  className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${foundationBadgeClass(student.foundation_year_status)}`}
                >
                  {tAcad(`foundationStatus.${student.foundation_year_status}`)}
                </span>
                <span
                  className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${enrollmentBadgeClass(student.enrollment_status)}`}
                >
                  {tAcad(
                    `studentEnrollmentStatus.${student.enrollment_status}`,
                  )}
                </span>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap justify-end border-t border-stone-100 pt-4">
              <Link
                href={`/${locale}/student/grades`}
                className="inline-flex items-center rounded-lg bg-amber-800 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-amber-900"
              >
                {t("viewGradesButton")}
              </Link>
            </div>
          </section>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Personal & Bilingual Identity */}
            <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6">
              <h2 className="border-b border-stone-100 pb-2 text-base font-bold text-stone-900">
                {t("personalSection")}
              </h2>
              <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-stone-500">{t("studentCode")}</dt>
                  <dd className="mt-0.5 font-mono font-semibold text-stone-900">
                    {student.student_code}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-500">{t("studentType")}</dt>
                  <dd className="mt-0.5 font-medium text-stone-900">
                    {tAcad(`studentTypes.${student.student_type}`)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-500">{t("fullNameKh")}</dt>
                  <dd className="mt-0.5 font-medium text-stone-900">
                    {student.full_name_kh}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-500">{t("fullNameEn")}</dt>
                  <dd className="mt-0.5 font-medium text-stone-900">
                    {student.full_name_en}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-500">{t("gender")}</dt>
                  <dd className="mt-0.5 font-medium text-stone-900">
                    {tAcad(`genders.${student.gender}`)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-500">{t("dateOfBirth")}</dt>
                  <dd className="mt-0.5 font-medium text-stone-900">
                    {student.date_of_birth ?? t("notProvided")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-500">{t("phone")}</dt>
                  <dd className="mt-0.5 font-medium text-stone-900">
                    {student.phone ?? t("notProvided")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-500">{t("accountEmail")}</dt>
                  <dd className="mt-0.5 font-medium text-stone-900">
                    {student.user?.email ?? currentUser.email}
                  </dd>
                </div>
              </dl>
            </section>

            {/* Academic Placement */}
            <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6">
              <h2 className="border-b border-stone-100 pb-2 text-base font-bold text-stone-900">
                {t("academicSection")}
              </h2>
              <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-stone-500">{t("faculty")}</dt>
                  <dd className="mt-0.5 font-medium text-stone-900">
                    {localizedPair(
                      locale,
                      student.faculty.name_kh,
                      student.faculty.name_en,
                    ).primary}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-500">{t("major")}</dt>
                  <dd className="mt-0.5 font-medium text-stone-900">
                    {localizedPair(
                      locale,
                      student.major.name_kh,
                      student.major.name_en,
                    ).primary}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-500">{t("degreeLevel")}</dt>
                  <dd className="mt-0.5 font-medium text-stone-900">
                    {tAcad(`degreeLevels.${student.degree_level}`)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-500">{t("generation")}</dt>
                  <dd className="mt-0.5 font-medium text-stone-900">
                    {student.generation}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-500">{t("studyShift")}</dt>
                  <dd className="mt-0.5 font-medium text-stone-900">
                    {tAcad(`shifts.${student.study_shift}`)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-500">
                    {t("admissionDate")}
                  </dt>
                  <dd className="mt-0.5 font-medium text-stone-900">
                    {student.admission_date ?? t("notProvided")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-500">
                    {t("foundationYearStatus")}
                  </dt>
                  <dd className="mt-1">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${foundationBadgeClass(student.foundation_year_status)}`}
                    >
                      {tAcad(
                        `foundationStatus.${student.foundation_year_status}`,
                      )}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-500">
                    {t("enrollmentStatus")}
                  </dt>
                  <dd className="mt-1">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${enrollmentBadgeClass(student.enrollment_status)}`}
                    >
                      {tAcad(
                        `studentEnrollmentStatus.${student.enrollment_status}`,
                      )}
                    </span>
                  </dd>
                </div>
              </dl>
            </section>
          </div>

          {/* Conditional Monastic vs. Lay Affiliation Card */}
          {student.student_type === "MONK_NOVICE" ? (
            <section className="rounded-2xl border border-amber-200 bg-amber-50/40 p-5 shadow-xs sm:p-6">
              <h2 className="border-b border-amber-200/70 pb-2 text-base font-bold text-amber-950">
                {t("monasticSection")}
              </h2>
              <dl className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-xs text-stone-600">
                    {t("monasticTitle")}
                  </dt>
                  <dd className="mt-0.5 font-semibold text-stone-900">
                    {localizedPair(
                      locale,
                      student.monastic_title_kh,
                      student.monastic_title_en,
                    ).primary || t("notProvided")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-600">{t("pagodaName")}</dt>
                  <dd className="mt-0.5 font-semibold text-stone-900">
                    {localizedPair(
                      locale,
                      student.pagoda_name_kh,
                      student.pagoda_name_en,
                    ).primary || t("notProvided")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-600">
                    {t("pagodaProvince")}
                  </dt>
                  <dd className="mt-0.5 font-semibold text-stone-900">
                    {student.pagoda_province ?? t("notProvided")}
                  </dd>
                </div>
              </dl>
            </section>
          ) : (
            <section className="rounded-2xl border border-sky-200 bg-sky-50/40 p-5 shadow-xs sm:p-6">
              <h2 className="border-b border-sky-200/70 pb-2 text-base font-bold text-sky-950">
                {t("residentialSection")}
              </h2>
              <dl className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-stone-600">{t("address")}</dt>
                  <dd className="mt-0.5 font-medium text-stone-900">
                    {localizedPair(
                      locale,
                      student.address_kh,
                      student.address_en,
                    ).primary || t("notProvided")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-600">
                    {t("emergencyContact")}
                  </dt>
                  <dd className="mt-0.5 font-medium text-stone-900">
                    {[
                      student.emergency_contact_name,
                      student.emergency_contact_phone,
                    ]
                      .filter(Boolean)
                      .join(" • ") || t("notProvided")}
                  </dd>
                </div>
              </dl>
            </section>
          )}
        </div>
      )}
    </AppShell>
  );
}
