"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { z } from "zod";
import {
  createStudent,
  getStudentTranscriptPdfUrl,
  updateStudent,
  type AcademicSummary,
  type DegreeLevel,
  type Faculty,
  type FoundationYearStatus,
  type Gender,
  type Major,
  type StudentEnrollmentStatus,
  type StudentProfile,
  type StudentType,
  type StudyShift,
  type User,
} from "@/lib/api-client";

interface StudentFormClientProps {
  mode: "create" | "edit";
  initialStudent?: StudentProfile;
  initialSummary?: AcademicSummary | null;
  faculties: Faculty[];
  majors: Major[];
  studentUsers: User[];
  initialError?: string | null;
}

const DEGREE_CODE_PREFIX: Record<DegreeLevel, string> = {
  ASSOCIATE: "A",
  BACHELOR: "B",
  MASTER: "M",
  PHD: "D",
};

function currentPhnomPenhYear(): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Phnom_Penh",
    year: "numeric",
  }).format(new Date());
}

function localizedText(locale: string, kh: string, en: string): string {
  return locale === "km" ? kh || en : en || kh;
}

function emptyToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export function StudentFormClient({
  mode,
  initialStudent,
  initialSummary = null,
  faculties,
  majors,
  studentUsers,
  initialError = null,
}: StudentFormClientProps) {
  const locale = useLocale();
  const router = useRouter();
  const t = useTranslations("adminStudents.form");
  const tAcad = useTranslations("academic");
  const tGrades = useTranslations("studentGrades");

  const defaultFacultyId =
    initialStudent?.faculty_id ?? faculties[0]?.id ?? "";
  const defaultMajorId =
    initialStudent?.major_id ??
    majors.find((m) => m.faculty_id === defaultFacultyId)?.id ??
    "";

  const [fullNameKh, setFullNameKh] = useState(
    initialStudent?.full_name_kh ?? "",
  );
  const [fullNameEn, setFullNameEn] = useState(
    initialStudent?.full_name_en ?? "",
  );
  const [gender, setGender] = useState<Gender>(
    initialStudent?.gender ?? "MALE",
  );
  const [dateOfBirth, setDateOfBirth] = useState(
    initialStudent?.date_of_birth ?? "",
  );
  const [phone, setPhone] = useState(initialStudent?.phone ?? "");

  const [studentType, setStudentType] = useState<StudentType>(
    initialStudent?.student_type ?? "MONK_NOVICE",
  );
  const [monasticTitleKh, setMonasticTitleKh] = useState(
    initialStudent?.monastic_title_kh ?? "",
  );
  const [monasticTitleEn, setMonasticTitleEn] = useState(
    initialStudent?.monastic_title_en ?? "",
  );
  const [pagodaNameKh, setPagodaNameKh] = useState(
    initialStudent?.pagoda_name_kh ?? "",
  );
  const [pagodaNameEn, setPagodaNameEn] = useState(
    initialStudent?.pagoda_name_en ?? "",
  );
  const [pagodaProvince, setPagodaProvince] = useState(
    initialStudent?.pagoda_province ?? "",
  );

  const [addressKh, setAddressKh] = useState(initialStudent?.address_kh ?? "");
  const [addressEn, setAddressEn] = useState(initialStudent?.address_en ?? "");
  const [emergencyContactName, setEmergencyContactName] = useState(
    initialStudent?.emergency_contact_name ?? "",
  );
  const [emergencyContactPhone, setEmergencyContactPhone] = useState(
    initialStudent?.emergency_contact_phone ?? "",
  );

  const [facultyId, setFacultyId] = useState(defaultFacultyId);
  const [majorId, setMajorId] = useState(defaultMajorId);
  const [degreeLevel, setDegreeLevel] = useState<DegreeLevel>(
    initialStudent?.degree_level ?? "BACHELOR",
  );
  const [generation, setGeneration] = useState(
    String(initialStudent?.generation ?? 21),
  );
  const [studyShift, setStudyShift] = useState<StudyShift>(
    initialStudent?.study_shift ?? "MORNING",
  );
  const [foundationStatus, setFoundationStatus] =
    useState<FoundationYearStatus>(
      initialStudent?.foundation_year_status ?? "IN_PROGRESS",
    );
  const [enrollmentStatus, setEnrollmentStatus] =
    useState<StudentEnrollmentStatus>(
      initialStudent?.enrollment_status ?? "ACTIVE",
    );
  const [admissionDate, setAdmissionDate] = useState(
    initialStudent?.admission_date ?? "",
  );
  const [userId, setUserId] = useState(initialStudent?.user_id ?? "");

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [bannerError, setBannerError] = useState<string | null>(initialError);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const filteredMajors = useMemo(
    () => majors.filter((m) => m.faculty_id === facultyId),
    [majors, facultyId],
  );

  const previewYear = /^\d{4}/.test(admissionDate.trim())
    ? admissionDate.trim().slice(0, 4)
    : currentPhnomPenhYear();
  const degreePrefix = DEGREE_CODE_PREFIX[degreeLevel];
  const studentCodePreview = `${degreePrefix}${previewYear}####`;
  const studentCodeExample = `${degreePrefix}${previewYear}0001`;

  const formSchema = z
    .object({
      full_name_kh: z.string().trim().min(1, t("validation.fullNameKhRequired")),
      full_name_en: z.string().trim().min(1, t("validation.fullNameEnRequired")),
      gender: z.enum(["MALE", "FEMALE", "OTHER"]),
      date_of_birth: z.string().nullable(),
      phone: z.string().nullable(),
      student_type: z.enum(["MONK_NOVICE", "LAY"]),
      monastic_title_kh: z.string().nullable(),
      monastic_title_en: z.string().nullable(),
      pagoda_name_kh: z.string().nullable(),
      pagoda_name_en: z.string().nullable(),
      pagoda_province: z.string().nullable(),
      address_kh: z.string().nullable(),
      address_en: z.string().nullable(),
      emergency_contact_name: z.string().nullable(),
      emergency_contact_phone: z.string().nullable(),
      faculty_id: z.string().min(1, t("validation.facultyRequired")),
      major_id: z.string().min(1, t("validation.majorRequired")),
      degree_level: z.enum(["ASSOCIATE", "BACHELOR", "MASTER", "PHD"]),
      generation: z.coerce
        .number()
        .int(t("validation.generationInvalid"))
        .min(1, t("validation.generationInvalid")),
      study_shift: z.enum(["MORNING", "AFTERNOON"]),
      foundation_year_status: z.enum(["IN_PROGRESS", "COMPLETED", "EXEMPT"]),
      enrollment_status: z.enum([
        "ACTIVE",
        "ON_LEAVE",
        "GRADUATED",
        "SUSPENDED",
        "WITHDRAWN",
      ]),
      admission_date: z.string().nullable(),
      user_id: z.string().nullable(),
    })
    .superRefine((data, ctx) => {
      if (data.student_type === "MONK_NOVICE") {
        if (!data.monastic_title_kh && !data.monastic_title_en) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["monastic_title_kh"],
            message: t("validation.monasticTitleRequired"),
          });
        }
        if (!data.pagoda_name_kh && !data.pagoda_name_en) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["pagoda_name_kh"],
            message: t("validation.pagodaRequired"),
          });
        }
      }
      const chosenMajor = majors.find((m) => m.id === data.major_id);
      if (chosenMajor && chosenMajor.faculty_id !== data.faculty_id) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["major_id"],
          message: t("errors.facultyMajorMismatch"),
        });
      }
    });

  function handleFacultyChange(nextFacultyId: string) {
    setFacultyId(nextFacultyId);
    const matching = majors.filter((m) => m.faculty_id === nextFacultyId);
    if (!matching.some((m) => m.id === majorId)) {
      setMajorId(matching[0]?.id ?? "");
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBannerError(null);
    setBannerSuccess(null);

    const parsed = formSchema.safeParse({
      full_name_kh: fullNameKh,
      full_name_en: fullNameEn,
      gender,
      date_of_birth: emptyToNull(dateOfBirth),
      phone: emptyToNull(phone),
      student_type: studentType,
      monastic_title_kh: emptyToNull(monasticTitleKh),
      monastic_title_en: emptyToNull(monasticTitleEn),
      pagoda_name_kh: emptyToNull(pagodaNameKh),
      pagoda_name_en: emptyToNull(pagodaNameEn),
      pagoda_province: emptyToNull(pagodaProvince),
      address_kh: emptyToNull(addressKh),
      address_en: emptyToNull(addressEn),
      emergency_contact_name: emptyToNull(emergencyContactName),
      emergency_contact_phone: emptyToNull(emergencyContactPhone),
      faculty_id: facultyId,
      major_id: majorId,
      degree_level: degreeLevel,
      generation,
      study_shift: studyShift,
      foundation_year_status: foundationStatus,
      enrollment_status: enrollmentStatus,
      admission_date: emptyToNull(admissionDate),
      user_id: emptyToNull(userId),
    });

    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "");
        if (key && !nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSaving(true);
    try {
      const result =
        mode === "edit" && initialStudent
          ? await updateStudent(initialStudent.id, parsed.data)
          : await createStudent(parsed.data);

      if (result.status === 401) {
        router.push(`/${locale}/login`);
        router.refresh();
        return;
      }
      if (!result.ok || !("student" in result.data)) {
        const errCode = "error" in result.data ? result.data.error : "";
        if (errCode === "student_code_exists") {
          setBannerError(t("errors.duplicateCode"));
        } else if (errCode === "user_already_linked") {
          setBannerError(t("errors.userAlreadyLinked"));
        } else if (errCode === "faculty_major_mismatch") {
          setBannerError(t("errors.facultyMajorMismatch"));
        } else {
          setBannerError(t("errors.saveFailed"));
        }
        return;
      }

      if (mode === "create") {
        router.push(`/${locale}/admin/students/${result.data.student.id}`);
        router.refresh();
      } else {
        setBannerSuccess(t("updatedSuccess"));
        router.refresh();
      }
    } catch {
      setBannerError(t("errors.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/${locale}/admin/students`}
          className="text-sm font-medium text-amber-900 hover:underline"
        >
          ← {t("backToDirectory")}
        </Link>
      </div>

      {/* Published Academic Summary & PDF Transcript Card (Edit mode) */}
      {mode === "edit" && initialStudent && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-stone-900">
                {t("academicSummaryTitle")}
              </h2>
              <p className="text-xs text-stone-600">
                {initialStudent.student_code} ·{" "}
                {localizedText(
                  locale,
                  initialStudent.full_name_kh,
                  initialStudent.full_name_en,
                )}
              </p>
            </div>
            <a
              href={getStudentTranscriptPdfUrl(initialStudent.id)}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg bg-amber-800 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-amber-900"
            >
              {t("downloadTranscript")}
            </a>
          </div>

          {initialSummary && initialSummary.semesters.length > 0 ? (
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-stone-200 bg-white p-4">
                <p className="text-xs font-medium text-stone-500">
                  {tGrades("cumulativeGpa")}
                </p>
                <p className="mt-1 font-mono text-2xl font-bold text-amber-900">
                  {initialSummary.cumulative_gpa ?? tGrades("notAvailable")}
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-white p-4">
                <p className="text-xs font-medium text-stone-500">
                  {tGrades("attemptedCredits")}
                </p>
                <p className="mt-1 font-mono text-2xl font-bold text-stone-900">
                  {initialSummary.total_attempted_credits}
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-white p-4">
                <p className="text-xs font-medium text-stone-500">
                  {tGrades("earnedCredits")}
                </p>
                <p className="mt-1 font-mono text-2xl font-bold text-emerald-800">
                  {initialSummary.total_earned_credits}
                </p>
              </div>
            </div>
          ) : (
            <p className="mt-3 text-sm text-stone-600">
              {t("noPublishedGrades")}
            </p>
          )}
        </div>
      )}

      {/* Main Profile Form */}
      <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs">
        <h1 className="text-2xl font-bold text-stone-900">
          {mode === "create" ? t("createTitle") : t("editTitle")}
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          {mode === "create" ? t("createSubtitle") : t("editSubtitle")}
        </p>

        {bannerError && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {bannerError}
          </div>
        )}
        {bannerSuccess && (
          <div
            role="status"
            className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
          >
            {bannerSuccess}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-8">
          {/* 1. Bilingual Identity */}
          <section className="space-y-4">
            <h2 className="border-b border-stone-200 pb-2 text-base font-semibold text-stone-900">
              {t("identitySection")}
            </h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-sm font-medium text-stone-700">
                  {t("studentCode")}
                </label>
                {mode === "create" ? (
                  <>
                    <div className="mt-1 flex items-center justify-between rounded-lg border border-dashed border-amber-300 bg-amber-50/50 px-3 py-2">
                      <span className="font-mono text-sm font-semibold tracking-wide text-amber-950">
                        {studentCodePreview}
                      </span>
                      <span className="rounded-md bg-amber-200/70 px-2 py-0.5 text-xs font-semibold text-amber-950">
                        {t("studentCodeAutoBadge")}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-stone-500">
                      {t("studentCodeAutoHint", { example: studentCodeExample })}
                    </p>
                  </>
                ) : (
                  <>
                    <input
                      type="text"
                      value={initialStudent?.student_code ?? ""}
                      readOnly
                      aria-readonly="true"
                      className="mt-1 w-full cursor-not-allowed rounded-lg border border-stone-200 bg-stone-100 px-3 py-2 font-mono text-sm font-semibold uppercase text-stone-700 focus:outline-none"
                    />
                    <p className="mt-1 text-xs text-stone-500">
                      {t("studentCodeReadOnlyHint")}
                    </p>
                  </>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-stone-700">
                  {t("fullNameKh")} *
                </label>
                <input
                  type="text"
                  value={fullNameKh}
                  onChange={(e) => setFullNameKh(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                />
                {fieldErrors.full_name_kh && (
                  <p className="mt-1 text-xs text-red-600">
                    {fieldErrors.full_name_kh}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-stone-700">
                  {t("fullNameEn")} *
                </label>
                <input
                  type="text"
                  value={fullNameEn}
                  onChange={(e) => setFullNameEn(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                />
                {fieldErrors.full_name_en && (
                  <p className="mt-1 text-xs text-red-600">
                    {fieldErrors.full_name_en}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
              <div>
                <label className="block text-sm font-medium text-stone-700">
                  {t("studentType")} *
                </label>
                <select
                  value={studentType}
                  onChange={(e) =>
                    setStudentType(e.target.value as StudentType)
                  }
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                >
                  <option value="MONK_NOVICE">
                    {tAcad("studentTypes.MONK_NOVICE")}
                  </option>
                  <option value="LAY">{tAcad("studentTypes.LAY")}</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-stone-700">
                  {t("gender")} *
                </label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as Gender)}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                >
                  <option value="MALE">{tAcad("genders.MALE")}</option>
                  <option value="FEMALE">{tAcad("genders.FEMALE")}</option>
                  <option value="OTHER">{tAcad("genders.OTHER")}</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-stone-700">
                  {t("dateOfBirth")}
                </label>
                <input
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-stone-700">
                  {t("phone")}
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                />
              </div>
            </div>
          </section>

          {/* 2. Conditional Monastic vs. Lay Section */}
          {studentType === "MONK_NOVICE" ? (
            <section className="space-y-4 rounded-xl border border-amber-200 bg-amber-50/40 p-4">
              <h2 className="text-base font-semibold text-amber-950">
                {t("monasticSection")}
              </h2>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-stone-700">
                    {t("monasticTitleKh")} *
                  </label>
                  <input
                    type="text"
                    value={monasticTitleKh}
                    onChange={(e) => setMonasticTitleKh(e.target.value)}
                    placeholder={t("monasticTitleKhPlaceholder")}
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                  />
                  {fieldErrors.monastic_title_kh && (
                    <p className="mt-1 text-xs text-red-600">
                      {fieldErrors.monastic_title_kh}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-stone-700">
                    {t("monasticTitleEn")}
                  </label>
                  <input
                    type="text"
                    value={monasticTitleEn}
                    onChange={(e) => setMonasticTitleEn(e.target.value)}
                    placeholder={t("monasticTitleEnPlaceholder")}
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-sm font-medium text-stone-700">
                    {t("pagodaNameKh")} *
                  </label>
                  <input
                    type="text"
                    value={pagodaNameKh}
                    onChange={(e) => setPagodaNameKh(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                  />
                  {fieldErrors.pagoda_name_kh && (
                    <p className="mt-1 text-xs text-red-600">
                      {fieldErrors.pagoda_name_kh}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-stone-700">
                    {t("pagodaNameEn")}
                  </label>
                  <input
                    type="text"
                    value={pagodaNameEn}
                    onChange={(e) => setPagodaNameEn(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-stone-700">
                    {t("pagodaProvince")}
                  </label>
                  <input
                    type="text"
                    value={pagodaProvince}
                    onChange={(e) => setPagodaProvince(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                  />
                </div>
              </div>
            </section>
          ) : (
            <section className="space-y-4 rounded-xl border border-sky-200 bg-sky-50/40 p-4">
              <h2 className="text-base font-semibold text-sky-950">
                {t("laySection")}
              </h2>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-stone-700">
                    {t("addressKh")}
                  </label>
                  <textarea
                    rows={2}
                    value={addressKh}
                    onChange={(e) => setAddressKh(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-stone-700">
                    {t("addressEn")}
                  </label>
                  <textarea
                    rows={2}
                    value={addressEn}
                    onChange={(e) => setAddressEn(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-stone-700">
                    {t("emergencyContactName")}
                  </label>
                  <input
                    type="text"
                    value={emergencyContactName}
                    onChange={(e) => setEmergencyContactName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-stone-700">
                    {t("emergencyContactPhone")}
                  </label>
                  <input
                    type="text"
                    value={emergencyContactPhone}
                    onChange={(e) => setEmergencyContactPhone(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                  />
                </div>
              </div>
            </section>
          )}

          {/* 3. Academic Placement */}
          <section className="space-y-4">
            <h2 className="border-b border-stone-200 pb-2 text-base font-semibold text-stone-900">
              {t("academicSection")}
            </h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-sm font-medium text-stone-700">
                  {t("faculty")} *
                </label>
                <select
                  value={facultyId}
                  onChange={(e) => handleFacultyChange(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                >
                  <option value="">{t("selectFaculty")}</option>
                  {faculties.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.code} — {localizedText(locale, f.name_kh, f.name_en)}
                    </option>
                  ))}
                </select>
                {fieldErrors.faculty_id && (
                  <p className="mt-1 text-xs text-red-600">
                    {fieldErrors.faculty_id}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-stone-700">
                  {t("major")} *
                </label>
                <select
                  value={majorId}
                  onChange={(e) => setMajorId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                >
                  <option value="">{t("selectMajor")}</option>
                  {filteredMajors.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.code} — {localizedText(locale, m.name_kh, m.name_en)}
                    </option>
                  ))}
                </select>
                {fieldErrors.major_id && (
                  <p className="mt-1 text-xs text-red-600">
                    {fieldErrors.major_id}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-sm font-medium text-stone-700">
                  {t("degreeLevel")} *
                </label>
                <select
                  value={degreeLevel}
                  onChange={(e) =>
                    setDegreeLevel(e.target.value as DegreeLevel)
                  }
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                >
                  <option value="ASSOCIATE">
                    {tAcad("degreeLevels.ASSOCIATE")}
                  </option>
                  <option value="BACHELOR">
                    {tAcad("degreeLevels.BACHELOR")}
                  </option>
                  <option value="MASTER">{tAcad("degreeLevels.MASTER")}</option>
                  <option value="PHD">{tAcad("degreeLevels.PHD")}</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-stone-700">
                  {t("generation")} *
                </label>
                <input
                  type="number"
                  min={1}
                  value={generation}
                  onChange={(e) => setGeneration(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                />
                {fieldErrors.generation && (
                  <p className="mt-1 text-xs text-red-600">
                    {fieldErrors.generation}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-stone-700">
                  {t("studyShift")} *
                </label>
                <select
                  value={studyShift}
                  onChange={(e) => setStudyShift(e.target.value as StudyShift)}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                >
                  <option value="MORNING">{tAcad("shifts.MORNING")}</option>
                  <option value="AFTERNOON">{tAcad("shifts.AFTERNOON")}</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-sm font-medium text-stone-700">
                  {t("foundationYearStatus")}
                </label>
                <select
                  value={foundationStatus}
                  onChange={(e) =>
                    setFoundationStatus(e.target.value as FoundationYearStatus)
                  }
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                >
                  <option value="IN_PROGRESS">
                    {tAcad("foundationStatus.IN_PROGRESS")}
                  </option>
                  <option value="COMPLETED">
                    {tAcad("foundationStatus.COMPLETED")}
                  </option>
                  <option value="EXEMPT">
                    {tAcad("foundationStatus.EXEMPT")}
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-stone-700">
                  {t("enrollmentStatus")}
                </label>
                <select
                  value={enrollmentStatus}
                  onChange={(e) =>
                    setEnrollmentStatus(
                      e.target.value as StudentEnrollmentStatus,
                    )
                  }
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                >
                  <option value="ACTIVE">
                    {tAcad("studentEnrollmentStatus.ACTIVE")}
                  </option>
                  <option value="ON_LEAVE">
                    {tAcad("studentEnrollmentStatus.ON_LEAVE")}
                  </option>
                  <option value="GRADUATED">
                    {tAcad("studentEnrollmentStatus.GRADUATED")}
                  </option>
                  <option value="SUSPENDED">
                    {tAcad("studentEnrollmentStatus.SUSPENDED")}
                  </option>
                  <option value="WITHDRAWN">
                    {tAcad("studentEnrollmentStatus.WITHDRAWN")}
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-stone-700">
                  {t("admissionDate")}
                </label>
                <input
                  type="date"
                  value={admissionDate}
                  onChange={(e) => setAdmissionDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                />
              </div>
            </div>
          </section>

          {/* 4. Optional Portal Account Link */}
          <section className="space-y-3">
            <h2 className="border-b border-stone-200 pb-2 text-base font-semibold text-stone-900">
              {t("accountSection")}
            </h2>
            <div className="max-w-md">
              <label className="block text-sm font-medium text-stone-700">
                {t("linkedUser")}
              </label>
              <select
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
              >
                <option value="">{t("noLinkedUser")}</option>
                {studentUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.email} — {localizedText(locale, u.full_name_kh, u.full_name_en)}
                  </option>
                ))}
              </select>
            </div>
          </section>

          <div className="flex flex-wrap justify-end gap-3 border-t border-stone-200 pt-5">
            <Link
              href={`/${locale}/admin/students`}
              className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100"
            >
              {tAcad("cancel")}
            </Link>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-amber-800 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-amber-900 disabled:opacity-60"
            >
              {saving
                ? mode === "create"
                  ? tAcad("creating")
                  : tAcad("saving")
                : mode === "create"
                  ? t("createSubmit")
                  : t("updateSubmit")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
