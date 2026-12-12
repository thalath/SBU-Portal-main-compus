"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { z } from "zod";
import {
  createSection,
  updateSection,
  type Course,
  type GradeStatus,
  type ManagedSection,
  type Semester,
  type StudyShift,
  type TeachingDay,
  type User,
} from "@/lib/api-client";

interface SectionsClientProps {
  initialSections: ManagedSection[];
  semesters: Semester[];
  courses: Course[];
  instructors: User[];
  initialError?: string | null;
}

const TEACHING_DAYS: TeachingDay[] = ["MON", "TUE", "WED", "THU", "FRI", "SAT"];
const CODE_REGEX = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/;

function localizedText(locale: string, kh: string, en: string): string {
  return locale === "km" ? kh || en : en || kh;
}

function gradeBadgeClass(status: GradeStatus): string {
  switch (status) {
    case "DRAFT":
      return "bg-stone-200 text-stone-700";
    case "SUBMITTED":
      return "bg-amber-100 text-amber-900";
    case "PUBLISHED_LOCKED":
      return "bg-emerald-100 text-emerald-800";
  }
}

export function SectionsClient({
  initialSections,
  semesters,
  courses,
  instructors,
  initialError = null,
}: SectionsClientProps) {
  const locale = useLocale();
  const router = useRouter();
  const t = useTranslations("adminSections");
  const tAcad = useTranslations("academic");

  const [sections, setSections] = useState<ManagedSection[]>(initialSections);
  const [semesterFilter, setSemesterFilter] = useState("");
  const [courseFilter, setCourseFilter] = useState("");
  const [instructorFilter, setInstructorFilter] = useState("");
  const [shiftFilter, setShiftFilter] = useState<"" | StudyShift>("");
  const [gradeStatusFilter, setGradeStatusFilter] = useState<"" | GradeStatus>(
    "",
  );

  const [bannerError, setBannerError] = useState<string | null>(initialError);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [semesterId, setSemesterId] = useState("");
  const [courseId, setCourseId] = useState("");
  const [instructorId, setInstructorId] = useState("");
  const [sectionCode, setSectionCode] = useState("SEC-01");
  const [shift, setShift] = useState<StudyShift>("MORNING");
  const [daysOfWeek, setDaysOfWeek] = useState<TeachingDay[]>([
    "MON",
    "WED",
    "FRI",
  ]);
  const [startTime, setStartTime] = useState("07:30");
  const [endTime, setEndTime] = useState("09:00");
  const [room, setRoom] = useState("");
  const [maxCapacity, setMaxCapacity] = useState("40");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [modalError, setModalError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const sectionSchema = z
    .object({
      semester_id: z.string().min(1, t("validation.semesterRequired")),
      course_id: z.string().min(1, t("validation.courseRequired")),
      instructor_id: z.string().nullable(),
      section_code: z
        .string()
        .trim()
        .regex(CODE_REGEX, t("validation.sectionCodeRequired")),
      shift: z.enum(["MORNING", "AFTERNOON"]),
      days_of_week: z
        .array(z.enum(["MON", "TUE", "WED", "THU", "FRI", "SAT"]))
        .min(1, t("validation.daysRequired")),
      start_time: z.string().min(4, t("validation.timeRangeInvalid")),
      end_time: z.string().min(4, t("validation.timeRangeInvalid")),
      room: z.string().trim().max(64).nullable(),
      max_capacity: z.coerce
        .number()
        .int(t("validation.capacityInvalid"))
        .min(1, t("validation.capacityInvalid")),
    })
    .refine((data) => data.end_time > data.start_time, {
      path: ["end_time"],
      message: t("validation.timeRangeInvalid"),
    });

  const filteredSections = useMemo(() => {
    return sections.filter((sec) => {
      if (semesterFilter && sec.semester_id !== semesterFilter) return false;
      if (courseFilter && sec.course_id !== courseFilter) return false;
      if (instructorFilter && sec.instructor_id !== instructorFilter)
        return false;
      if (shiftFilter && sec.shift !== shiftFilter) return false;
      if (gradeStatusFilter && sec.grade_status !== gradeStatusFilter)
        return false;
      return true;
    });
  }, [
    sections,
    semesterFilter,
    courseFilter,
    instructorFilter,
    shiftFilter,
    gradeStatusFilter,
  ]);

  function openCreateModal() {
    const defaultSem =
      semesters.find((s) => s.status === "ACTIVE") ?? semesters[0];
    setEditingId(null);
    setSemesterId(semesterFilter || defaultSem?.id || "");
    setCourseId(courseFilter || courses[0]?.id || "");
    setInstructorId(instructorFilter || "");
    setSectionCode("SEC-01");
    setShift("MORNING");
    setDaysOfWeek(["MON", "WED", "FRI"]);
    setStartTime("07:30");
    setEndTime("09:00");
    setRoom("");
    setMaxCapacity("40");
    setFieldErrors({});
    setModalError(null);
    setModalOpen(true);
  }

  function openEditModal(sec: ManagedSection) {
    setEditingId(sec.id);
    setSemesterId(sec.semester_id);
    setCourseId(sec.course_id);
    setInstructorId(sec.instructor_id ?? "");
    setSectionCode(sec.section_code);
    setShift(sec.shift);
    setDaysOfWeek([...sec.days_of_week]);
    setStartTime(sec.start_time);
    setEndTime(sec.end_time);
    setRoom(sec.room ?? "");
    setMaxCapacity(String(sec.max_capacity));
    setFieldErrors({});
    setModalError(null);
    setModalOpen(true);
  }

  function toggleDay(day: TeachingDay) {
    setDaysOfWeek((prev) => {
      const next = prev.includes(day)
        ? prev.filter((d) => d !== day)
        : [...prev, day];
      return TEACHING_DAYS.filter((d) => next.includes(d));
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setModalError(null);
    setBannerError(null);
    setBannerSuccess(null);

    const parsed = sectionSchema.safeParse({
      semester_id: semesterId,
      course_id: courseId,
      instructor_id: instructorId.trim() ? instructorId : null,
      section_code: sectionCode,
      shift,
      days_of_week: daysOfWeek,
      start_time: startTime,
      end_time: endTime,
      room: room.trim() ? room.trim() : null,
      max_capacity: maxCapacity,
    });

    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "");
        if (key && !next[key]) {
          next[key] = issue.message;
        }
      }
      setFieldErrors(next);
      return;
    }

    setFieldErrors({});
    setSaving(true);
    try {
      const result = editingId
        ? await updateSection(editingId, parsed.data)
        : await createSection(parsed.data);

      if (result.status === 401) {
        router.push(`/${locale}/login`);
        router.refresh();
        return;
      }
      if (result.status === 409) {
        setModalError(t("errors.duplicateSection"));
        return;
      }
      if (!result.ok || !("section" in result.data)) {
        if (
          "error" in result.data &&
          result.data.error === "invalid_instructor"
        ) {
          setModalError(t("errors.invalidInstructor"));
        } else {
          setModalError(t("errors.saveFailed"));
        }
        return;
      }

      const saved = result.data.section;
      setSections((prev) =>
        editingId
          ? prev.map((s) => (s.id === saved.id ? saved : s))
          : [saved, ...prev],
      );
      setModalOpen(false);
      setBannerSuccess(
        editingId ? t("updatedSuccess") : t("createdSuccess"),
      );
    } catch {
      setModalError(t("errors.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-stone-900">{t("title")}</h1>
            <p className="mt-1 text-sm text-stone-600">{t("subtitle")}</p>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="rounded-lg bg-amber-800 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-amber-900"
          >
            + {t("createButton")}
          </button>
        </div>

        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-900">
          {t("sundayRuleNotice")}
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

        {/* Filters */}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <select
            value={semesterFilter}
            onChange={(e) => setSemesterFilter(e.target.value)}
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus:border-amber-700 focus:outline-none"
          >
            <option value="">{t("allSemesters")}</option>
            {semesters.map((sem) => (
              <option key={sem.id} value={sem.id}>
                {tAcad("semesterLabel", {
                  year: sem.academic_year,
                  term: sem.term_number,
                })}
              </option>
            ))}
          </select>

          <select
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus:border-amber-700 focus:outline-none"
          >
            <option value="">{t("allCourses")}</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.course_code} — {localizedText(locale, c.title_kh, c.title_en)}
              </option>
            ))}
          </select>

          <select
            value={instructorFilter}
            onChange={(e) => setInstructorFilter(e.target.value)}
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus:border-amber-700 focus:outline-none"
          >
            <option value="">{t("allInstructors")}</option>
            {instructors.map((inst) => (
              <option key={inst.id} value={inst.id}>
                {localizedText(locale, inst.full_name_kh, inst.full_name_en)}
              </option>
            ))}
          </select>

          <select
            value={shiftFilter}
            onChange={(e) => setShiftFilter(e.target.value as "" | StudyShift)}
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus:border-amber-700 focus:outline-none"
          >
            <option value="">{t("allShifts")}</option>
            <option value="MORNING">{tAcad("shifts.MORNING")}</option>
            <option value="AFTERNOON">{tAcad("shifts.AFTERNOON")}</option>
          </select>

          <select
            value={gradeStatusFilter}
            onChange={(e) =>
              setGradeStatusFilter(e.target.value as "" | GradeStatus)
            }
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus:border-amber-700 focus:outline-none"
          >
            <option value="">{t("allGradeStatuses")}</option>
            <option value="DRAFT">{tAcad("gradeStatus.DRAFT")}</option>
            <option value="SUBMITTED">{tAcad("gradeStatus.SUBMITTED")}</option>
            <option value="PUBLISHED_LOCKED">
              {tAcad("gradeStatus.PUBLISHED_LOCKED")}
            </option>
          </select>
        </div>

        {/* Table */}
        <div className="mt-5 overflow-x-auto">
          <table className="min-w-full divide-y divide-stone-200 text-sm">
            <thead>
              <tr className="bg-stone-50 text-left text-xs font-semibold uppercase tracking-wide text-stone-600">
                <th className="px-4 py-3">{t("columns.course")}</th>
                <th className="px-4 py-3">{t("columns.semester")}</th>
                <th className="px-4 py-3">{t("columns.schedule")}</th>
                <th className="px-4 py-3">{t("columns.instructor")}</th>
                <th className="px-4 py-3">{t("columns.capacity")}</th>
                <th className="px-4 py-3">{t("columns.gradeStatus")}</th>
                <th className="px-4 py-3 text-right">{t("columns.actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filteredSections.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-8 text-center text-stone-500"
                  >
                    {t("emptyState")}
                  </td>
                </tr>
              ) : (
                filteredSections.map((sec) => (
                  <tr key={sec.id} className="hover:bg-stone-50/70">
                    <td className="px-4 py-3">
                      <div className="font-mono text-xs font-semibold text-amber-900">
                        {sec.course.course_code} · {sec.section_code}
                      </div>
                      <div className="font-medium text-stone-900">
                        {localizedText(
                          locale,
                          sec.course.title_kh,
                          sec.course.title_en,
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-stone-700">
                      {tAcad("semesterLabel", {
                        year: sec.semester.academic_year,
                        term: sec.semester.term_number,
                      })}
                    </td>
                    <td className="px-4 py-3 text-stone-700">
                      <div className="font-medium">
                        {tAcad(`shifts.${sec.shift}`)} ·{" "}
                        {sec.days_of_week
                          .map((d) => tAcad(`days.${d}`))
                          .join(", ")}
                      </div>
                      <div className="font-mono text-xs text-stone-500">
                        {sec.start_time}–{sec.end_time} ·{" "}
                        {sec.room
                          ? tAcad("roomLabel", { room: sec.room })
                          : tAcad("roomTba")}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-stone-700">
                      {sec.instructor
                        ? localizedText(
                            locale,
                            sec.instructor.full_name_kh,
                            sec.instructor.full_name_en,
                          )
                        : tAcad("unassignedInstructor")}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-stone-800">
                      {sec.enrolled_count} / {sec.max_capacity}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${gradeBadgeClass(sec.grade_status)}`}
                      >
                        {tAcad(`gradeStatus.${sec.grade_status}`)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        <Link
                          href={`/${locale}/admin/sections/${sec.id}/roster`}
                          className="inline-flex items-center whitespace-nowrap rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 transition-colors hover:bg-amber-100"
                        >
                          {t("viewRoster")}
                        </Link>
                        <button
                          type="button"
                          onClick={() => openEditModal(sec)}
                          className="inline-flex items-center whitespace-nowrap rounded-md border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100"
                        >
                          {tAcad("edit")}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-stone-900">
              {editingId ? t("editTitle") : t("createTitle")}
            </h2>

            {modalError && (
              <div
                role="alert"
                className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
              >
                {modalError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-stone-700">
                    {t("fields.semester")}
                  </label>
                  <select
                    value={semesterId}
                    onChange={(e) => setSemesterId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                  >
                    <option value="">{t("allSemesters")}</option>
                    {semesters.map((sem) => (
                      <option key={sem.id} value={sem.id}>
                        {tAcad("semesterLabel", {
                          year: sem.academic_year,
                          term: sem.term_number,
                        })}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.semester_id && (
                    <p className="mt-1 text-xs text-red-600">
                      {fieldErrors.semester_id}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-stone-700">
                    {t("fields.course")}
                  </label>
                  <select
                    value={courseId}
                    onChange={(e) => setCourseId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                  >
                    <option value="">{t("allCourses")}</option>
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.course_code} —{" "}
                        {localizedText(locale, c.title_kh, c.title_en)}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.course_id && (
                    <p className="mt-1 text-xs text-red-600">
                      {fieldErrors.course_id}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-stone-700">
                    {t("fields.sectionCode")}
                  </label>
                  <input
                    type="text"
                    value={sectionCode}
                    onChange={(e) => setSectionCode(e.target.value)}
                    placeholder={t("fields.sectionCodePlaceholder")}
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm uppercase text-stone-900 focus:border-amber-700 focus:outline-none"
                  />
                  {fieldErrors.section_code && (
                    <p className="mt-1 text-xs text-red-600">
                      {fieldErrors.section_code}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-stone-700">
                    {t("fields.instructor")}
                  </label>
                  <select
                    value={instructorId}
                    onChange={(e) => setInstructorId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                  >
                    <option value="">{t("fields.unassignedOption")}</option>
                    {instructors.map((inst) => (
                      <option key={inst.id} value={inst.id}>
                        {localizedText(
                          locale,
                          inst.full_name_kh,
                          inst.full_name_en,
                        )}{" "}
                        ({inst.email})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-stone-700">
                    {t("fields.shift")}
                  </label>
                  <select
                    value={shift}
                    onChange={(e) => setShift(e.target.value as StudyShift)}
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                  >
                    <option value="MORNING">{tAcad("shifts.MORNING")}</option>
                    <option value="AFTERNOON">
                      {tAcad("shifts.AFTERNOON")}
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-stone-700">
                    {t("fields.maxCapacity")}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={maxCapacity}
                    onChange={(e) => setMaxCapacity(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                  />
                  {fieldErrors.max_capacity && (
                    <p className="mt-1 text-xs text-red-600">
                      {fieldErrors.max_capacity}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <span className="block text-sm font-medium text-stone-700">
                  {t("fields.daysOfWeek")}
                </span>
                <div className="mt-2 flex flex-wrap gap-2">
                  {TEACHING_DAYS.map((day) => {
                    const selected = daysOfWeek.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => toggleDay(day)}
                        aria-pressed={selected}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                          selected
                            ? "border-amber-800 bg-amber-800 text-white"
                            : "border-stone-300 bg-white text-stone-700 hover:bg-stone-100"
                        }`}
                      >
                        {tAcad(`days.${day}`)}
                      </button>
                    );
                  })}
                </div>
                {fieldErrors.days_of_week && (
                  <p className="mt-1 text-xs text-red-600">
                    {fieldErrors.days_of_week}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-sm font-medium text-stone-700">
                    {t("fields.startTime")}
                  </label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-stone-700">
                    {t("fields.endTime")}
                  </label>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                  />
                  {fieldErrors.end_time && (
                    <p className="mt-1 text-xs text-red-600">
                      {fieldErrors.end_time}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-medium text-stone-700">
                    {t("fields.room")}
                  </label>
                  <input
                    type="text"
                    value={room}
                    onChange={(e) => setRoom(e.target.value)}
                    placeholder={t("fields.roomPlaceholder")}
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  disabled={saving}
                  className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100"
                >
                  {tAcad("cancel")}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-amber-800 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-900 disabled:opacity-60"
                >
                  {saving
                    ? editingId
                      ? tAcad("saving")
                      : tAcad("creating")
                    : editingId
                      ? tAcad("save")
                      : tAcad("create")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
