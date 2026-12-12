"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { z } from "zod";
import {
  AcademicSubNav,
  type AcademicCatalogTab,
} from "@/components/admin/AcademicSubNav";
import {
  createCourse,
  createFaculty,
  createMajor,
  updateCourse,
  updateFaculty,
  updateMajor,
  type Course,
  type Faculty,
  type Major,
} from "@/lib/api-client";

interface AcademicCatalogClientProps {
  tab: AcademicCatalogTab;
  initialFaculties: Faculty[];
  initialMajors?: Major[];
  initialCourses?: Course[];
  initialError?: string | null;
}

type StatusFilter = "ALL" | "ACTIVE" | "INACTIVE";

const CODE_REGEX = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/;
const CREDITS_REGEX = /^\d{1,2}(\.\d)?$/;

function isValidDecimalCredits(raw: string): boolean {
  const trimmed = raw.trim();
  if (!CREDITS_REGEX.test(trimmed)) {
    return false;
  }
  const [wholePart, fracPart = "0"] = trimmed.split(".");
  const tenths = Number(wholePart) * 10 + Number(fracPart);
  return tenths > 0 && tenths <= 120;
}

function localizedPair(
  locale: string,
  kh: string,
  en: string,
): { primary: string; secondary: string } {
  if (locale === "km") {
    return { primary: kh || en, secondary: en };
  }
  return { primary: en || kh, secondary: kh };
}

export function AcademicCatalogClient({
  tab,
  initialFaculties,
  initialMajors = [],
  initialCourses = [],
  initialError = null,
}: AcademicCatalogClientProps) {
  const locale = useLocale();
  const router = useRouter();
  const t = useTranslations("adminAcademic");
  const tAcad = useTranslations("academic");

  const [faculties, setFaculties] = useState<Faculty[]>(initialFaculties);
  const [majors, setMajors] = useState<Major[]>(initialMajors);
  const [courses, setCourses] = useState<Course[]>(initialCourses);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [facultyFilter, setFacultyFilter] = useState<string>("");
  const [majorFilter, setMajorFilter] = useState<string>("");

  const [bannerError, setBannerError] = useState<string | null>(initialError);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Shared Create/Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [nameKh, setNameKh] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [selectedFacultyId, setSelectedFacultyId] = useState("");
  const [selectedMajorId, setSelectedMajorId] = useState("");
  const [credits, setCredits] = useState("3.0");
  const [isActive, setIsActive] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [modalError, setModalError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const facultySchema = z.object({
    code: z
      .string()
      .trim()
      .regex(CODE_REGEX, t("validation.codeRequired")),
    name_kh: z.string().trim().min(1, t("validation.nameKhRequired")),
    name_en: z.string().trim().min(1, t("validation.nameEnRequired")),
    is_active: z.boolean(),
  });

  const majorSchema = z.object({
    faculty_id: z.string().min(1, t("validation.facultyRequired")),
    code: z
      .string()
      .trim()
      .regex(CODE_REGEX, t("validation.codeRequired")),
    name_kh: z.string().trim().min(1, t("validation.nameKhRequired")),
    name_en: z.string().trim().min(1, t("validation.nameEnRequired")),
    is_active: z.boolean(),
  });

  const courseSchema = z.object({
    major_id: z.string().min(1, t("validation.majorRequired")),
    course_code: z
      .string()
      .trim()
      .regex(CODE_REGEX, t("validation.codeRequired")),
    title_kh: z.string().trim().min(1, t("validation.nameKhRequired")),
    title_en: z.string().trim().min(1, t("validation.nameEnRequired")),
    credits: z
      .string()
      .trim()
      .refine(isValidDecimalCredits, t("validation.creditsInvalid")),
    is_active: z.boolean(),
  });

  const filteredFaculties = useMemo(() => {
    const q = search.trim().toLowerCase();
    return faculties.filter((item) => {
      if (statusFilter === "ACTIVE" && !item.is_active) return false;
      if (statusFilter === "INACTIVE" && item.is_active) return false;
      if (q) {
        return (
          item.code.toLowerCase().includes(q) ||
          item.name_kh.toLowerCase().includes(q) ||
          item.name_en.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [faculties, search, statusFilter]);

  const filteredMajors = useMemo(() => {
    const q = search.trim().toLowerCase();
    return majors.filter((item) => {
      if (facultyFilter && item.faculty_id !== facultyFilter) return false;
      if (statusFilter === "ACTIVE" && !item.is_active) return false;
      if (statusFilter === "INACTIVE" && item.is_active) return false;
      if (q) {
        return (
          item.code.toLowerCase().includes(q) ||
          item.name_kh.toLowerCase().includes(q) ||
          item.name_en.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [majors, facultyFilter, search, statusFilter]);

  const majorOptionsForFilter = useMemo(() => {
    if (!facultyFilter) return majors;
    return majors.filter((m) => m.faculty_id === facultyFilter);
  }, [majors, facultyFilter]);

  const filteredCourses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courses.filter((item) => {
      if (facultyFilter && item.faculty_id !== facultyFilter) return false;
      if (majorFilter && item.major_id !== majorFilter) return false;
      if (statusFilter === "ACTIVE" && !item.is_active) return false;
      if (statusFilter === "INACTIVE" && item.is_active) return false;
      if (q) {
        return (
          item.course_code.toLowerCase().includes(q) ||
          item.title_kh.toLowerCase().includes(q) ||
          item.title_en.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [courses, facultyFilter, majorFilter, search, statusFilter]);

  function openCreateModal() {
    setEditingId(null);
    setCode("");
    setNameKh("");
    setNameEn("");
    setSelectedFacultyId(facultyFilter || faculties[0]?.id || "");
    setSelectedMajorId(majorFilter || majors[0]?.id || "");
    setCredits("3.0");
    setIsActive(true);
    setFieldErrors({});
    setModalError(null);
    setModalOpen(true);
  }

  function openEditFacultyModal(item: Faculty) {
    setEditingId(item.id);
    setCode(item.code);
    setNameKh(item.name_kh);
    setNameEn(item.name_en);
    setIsActive(item.is_active);
    setFieldErrors({});
    setModalError(null);
    setModalOpen(true);
  }

  function openEditMajorModal(item: Major) {
    setEditingId(item.id);
    setSelectedFacultyId(item.faculty_id);
    setCode(item.code);
    setNameKh(item.name_kh);
    setNameEn(item.name_en);
    setIsActive(item.is_active);
    setFieldErrors({});
    setModalError(null);
    setModalOpen(true);
  }

  function openEditCourseModal(item: Course) {
    setEditingId(item.id);
    setSelectedMajorId(item.major_id);
    setCode(item.course_code);
    setNameKh(item.title_kh);
    setNameEn(item.title_en);
    setCredits(item.credits);
    setIsActive(item.is_active);
    setFieldErrors({});
    setModalError(null);
    setModalOpen(true);
  }

  function collectZodErrors(issues: z.ZodIssue[]): Record<string, string> {
    const next: Record<string, string> = {};
    for (const issue of issues) {
      const key = String(issue.path[0] ?? "");
      if (key && !next[key]) {
        next[key] = issue.message;
      }
    }
    return next;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setModalError(null);
    setBannerError(null);
    setBannerSuccess(null);

    if (tab === "faculties") {
      const parsed = facultySchema.safeParse({
        code,
        name_kh: nameKh,
        name_en: nameEn,
        is_active: isActive,
      });
      if (!parsed.success) {
        setFieldErrors(collectZodErrors(parsed.error.issues));
        return;
      }
      setFieldErrors({});
      setSaving(true);
      try {
        const result = editingId
          ? await updateFaculty(editingId, parsed.data)
          : await createFaculty(parsed.data);

        if (result.status === 401) {
          router.push(`/${locale}/login`);
          router.refresh();
          return;
        }
        if (result.status === 409) {
          setModalError(t("errors.duplicateCode"));
          return;
        }
        if (!result.ok || !("faculty" in result.data)) {
          setModalError(t("errors.saveFailed"));
          return;
        }
        const saved = result.data.faculty;
        setFaculties((prev) =>
          editingId
            ? prev.map((f) => (f.id === saved.id ? saved : f))
            : [...prev, saved].sort((a, b) => a.code.localeCompare(b.code)),
        );
        setModalOpen(false);
        setBannerSuccess(
          editingId ? t("faculties.updatedSuccess") : t("faculties.createdSuccess"),
        );
      } catch {
        setModalError(t("errors.saveFailed"));
      } finally {
        setSaving(false);
      }
      return;
    }

    if (tab === "majors") {
      const parsed = majorSchema.safeParse({
        faculty_id: selectedFacultyId,
        code,
        name_kh: nameKh,
        name_en: nameEn,
        is_active: isActive,
      });
      if (!parsed.success) {
        setFieldErrors(collectZodErrors(parsed.error.issues));
        return;
      }
      setFieldErrors({});
      setSaving(true);
      try {
        const result = editingId
          ? await updateMajor(editingId, parsed.data)
          : await createMajor(parsed.data);

        if (result.status === 401) {
          router.push(`/${locale}/login`);
          router.refresh();
          return;
        }
        if (result.status === 409) {
          setModalError(t("errors.duplicateCode"));
          return;
        }
        if (!result.ok || !("major" in result.data)) {
          setModalError(t("errors.saveFailed"));
          return;
        }
        const saved = result.data.major;
        setMajors((prev) =>
          editingId
            ? prev.map((m) => (m.id === saved.id ? saved : m))
            : [...prev, saved].sort((a, b) => a.code.localeCompare(b.code)),
        );
        setModalOpen(false);
        setBannerSuccess(
          editingId ? t("majors.updatedSuccess") : t("majors.createdSuccess"),
        );
      } catch {
        setModalError(t("errors.saveFailed"));
      } finally {
        setSaving(false);
      }
      return;
    }

    // Courses tab
    const parsed = courseSchema.safeParse({
      major_id: selectedMajorId,
      course_code: code,
      title_kh: nameKh,
      title_en: nameEn,
      credits,
      is_active: isActive,
    });
    if (!parsed.success) {
      setFieldErrors(collectZodErrors(parsed.error.issues));
      return;
    }
    setFieldErrors({});
    setSaving(true);
    try {
      const result = editingId
        ? await updateCourse(editingId, parsed.data)
        : await createCourse(parsed.data);

      if (result.status === 401) {
        router.push(`/${locale}/login`);
        router.refresh();
        return;
      }
      if (result.status === 409) {
        setModalError(t("errors.duplicateCode"));
        return;
      }
      if (!result.ok || !("course" in result.data)) {
        setModalError(t("errors.saveFailed"));
        return;
      }
      const saved = result.data.course;
      setCourses((prev) =>
        editingId
          ? prev.map((c) => (c.id === saved.id ? saved : c))
          : [...prev, saved].sort((a, b) =>
              a.course_code.localeCompare(b.course_code),
            ),
      );
      setModalOpen(false);
      setBannerSuccess(
        editingId ? t("courses.updatedSuccess") : t("courses.createdSuccess"),
      );
    } catch {
      setModalError(t("errors.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(
    id: string,
    nextActive: boolean,
  ) {
    setBusyId(id);
    setBannerError(null);
    setBannerSuccess(null);
    try {
      if (tab === "faculties") {
        const res = await updateFaculty(id, { is_active: nextActive });
        if (res.status === 401) {
          router.push(`/${locale}/login`);
          return;
        }
        if (res.ok && "faculty" in res.data) {
          const updated = res.data.faculty;
          setFaculties((prev) =>
            prev.map((f) => (f.id === updated.id ? updated : f)),
          );
          setBannerSuccess(t("faculties.updatedSuccess"));
        } else {
          setBannerError(t("errors.saveFailed"));
        }
      } else if (tab === "majors") {
        const res = await updateMajor(id, { is_active: nextActive });
        if (res.status === 401) {
          router.push(`/${locale}/login`);
          return;
        }
        if (res.ok && "major" in res.data) {
          const updated = res.data.major;
          setMajors((prev) =>
            prev.map((m) => (m.id === updated.id ? updated : m)),
          );
          setBannerSuccess(t("majors.updatedSuccess"));
        } else {
          setBannerError(t("errors.saveFailed"));
        }
      } else {
        const res = await updateCourse(id, { is_active: nextActive });
        if (res.status === 401) {
          router.push(`/${locale}/login`);
          return;
        }
        if (res.ok && "course" in res.data) {
          const updated = res.data.course;
          setCourses((prev) =>
            prev.map((c) => (c.id === updated.id ? updated : c)),
          );
          setBannerSuccess(t("courses.updatedSuccess"));
        } else {
          setBannerError(t("errors.saveFailed"));
        }
      }
    } catch {
      setBannerError(t("errors.saveFailed"));
    } finally {
      setBusyId(null);
    }
  }

  const heading =
    tab === "faculties"
      ? t("faculties.heading")
      : tab === "majors"
        ? t("majors.heading")
        : t("courses.heading");

  const createButtonLabel =
    tab === "faculties"
      ? t("faculties.createButton")
      : tab === "majors"
        ? t("majors.createButton")
        : t("courses.createButton");

  const searchPlaceholder =
    tab === "faculties"
      ? t("faculties.searchPlaceholder")
      : tab === "majors"
        ? t("majors.searchPlaceholder")
        : t("courses.searchPlaceholder");

  const modalTitle =
    tab === "faculties"
      ? editingId
        ? t("faculties.editTitle")
        : t("faculties.createTitle")
      : tab === "majors"
        ? editingId
          ? t("majors.editTitle")
          : t("majors.createTitle")
        : editingId
          ? t("courses.editTitle")
          : t("courses.createTitle");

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
            + {createButtonLabel}
          </button>
        </div>

        <div className="mt-5">
          <AcademicSubNav activeTab={tab} />
        </div>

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

        {/* Filter toolbar */}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={searchPlaceholder}
            className="min-w-[220px] flex-1 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-700/20"
          />

          {(tab === "majors" || tab === "courses") && (
            <select
              value={facultyFilter}
              onChange={(e) => {
                setFacultyFilter(e.target.value);
                setMajorFilter("");
              }}
              className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus:border-amber-700 focus:outline-none"
            >
              <option value="">{t("majors.allFaculties")}</option>
              {faculties.map((f) => {
                const label = localizedPair(locale, f.name_kh, f.name_en);
                return (
                  <option key={f.id} value={f.id}>
                    {f.code} — {label.primary}
                  </option>
                );
              })}
            </select>
          )}

          {tab === "courses" && (
            <select
              value={majorFilter}
              onChange={(e) => setMajorFilter(e.target.value)}
              className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus:border-amber-700 focus:outline-none"
            >
              <option value="">{t("courses.allMajors")}</option>
              {majorOptionsForFilter.map((m) => {
                const label = localizedPair(locale, m.name_kh, m.name_en);
                return (
                  <option key={m.id} value={m.id}>
                    {m.code} — {label.primary}
                  </option>
                );
              })}
            </select>
          )}

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus:border-amber-700 focus:outline-none"
          >
            <option value="ALL">{t("allStatuses")}</option>
            <option value="ACTIVE">{tAcad("active")}</option>
            <option value="INACTIVE">{tAcad("inactive")}</option>
          </select>
        </div>

        {/* Table */}
        <div className="mt-5 overflow-x-auto">
          <h2 className="sr-only">{heading}</h2>

          {tab === "faculties" && (
            <table className="min-w-full divide-y divide-stone-200 text-sm">
              <thead>
                <tr className="bg-stone-50 text-left text-xs font-semibold uppercase tracking-wide text-stone-600">
                  <th className="px-4 py-3">{t("columns.code")}</th>
                  <th className="px-4 py-3">{t("columns.name")}</th>
                  <th className="px-4 py-3">{t("columns.status")}</th>
                  <th className="px-4 py-3 text-right">{t("columns.actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filteredFaculties.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-4 py-8 text-center text-stone-500"
                    >
                      {t("faculties.emptyState")}
                    </td>
                  </tr>
                ) : (
                  filteredFaculties.map((item) => {
                    const names = localizedPair(
                      locale,
                      item.name_kh,
                      item.name_en,
                    );
                    return (
                      <tr key={item.id} className="hover:bg-stone-50/70">
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-amber-900">
                          {item.code}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-stone-900">
                            {names.primary}
                          </div>
                          {names.secondary && (
                            <div className="text-xs text-stone-500">
                              {names.secondary}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() =>
                              handleToggleActive(item.id, !item.is_active)
                            }
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold transition-opacity disabled:opacity-50 ${
                              item.is_active
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-stone-200 text-stone-700"
                            }`}
                          >
                            {item.is_active
                              ? tAcad("active")
                              : tAcad("inactive")}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => openEditFacultyModal(item)}
                            className="inline-flex items-center whitespace-nowrap rounded-md border border-stone-300 bg-white px-3 py-1 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100"
                          >
                            {tAcad("edit")}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}

          {tab === "majors" && (
            <table className="min-w-full divide-y divide-stone-200 text-sm">
              <thead>
                <tr className="bg-stone-50 text-left text-xs font-semibold uppercase tracking-wide text-stone-600">
                  <th className="px-4 py-3">{t("columns.code")}</th>
                  <th className="px-4 py-3">{t("columns.name")}</th>
                  <th className="px-4 py-3">{t("columns.faculty")}</th>
                  <th className="px-4 py-3">{t("columns.status")}</th>
                  <th className="px-4 py-3 text-right">{t("columns.actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filteredMajors.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-stone-500"
                    >
                      {t("majors.emptyState")}
                    </td>
                  </tr>
                ) : (
                  filteredMajors.map((item) => {
                    const names = localizedPair(
                      locale,
                      item.name_kh,
                      item.name_en,
                    );
                    const facNames = localizedPair(
                      locale,
                      item.faculty_name_kh,
                      item.faculty_name_en,
                    );
                    return (
                      <tr key={item.id} className="hover:bg-stone-50/70">
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-amber-900">
                          {item.code}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-stone-900">
                            {names.primary}
                          </div>
                          {names.secondary && (
                            <div className="text-xs text-stone-500">
                              {names.secondary}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-stone-700">
                          <span className="font-mono text-xs font-semibold text-stone-600">
                            {item.faculty_code}
                          </span>{" "}
                          · {facNames.primary}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() =>
                              handleToggleActive(item.id, !item.is_active)
                            }
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold transition-opacity disabled:opacity-50 ${
                              item.is_active
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-stone-200 text-stone-700"
                            }`}
                          >
                            {item.is_active
                              ? tAcad("active")
                              : tAcad("inactive")}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => openEditMajorModal(item)}
                            className="inline-flex items-center whitespace-nowrap rounded-md border border-stone-300 bg-white px-3 py-1 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100"
                          >
                            {tAcad("edit")}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}

          {tab === "courses" && (
            <table className="min-w-full divide-y divide-stone-200 text-sm">
              <thead>
                <tr className="bg-stone-50 text-left text-xs font-semibold uppercase tracking-wide text-stone-600">
                  <th className="px-4 py-3">{t("columns.code")}</th>
                  <th className="px-4 py-3">{t("columns.title")}</th>
                  <th className="px-4 py-3">{t("columns.major")}</th>
                  <th className="px-4 py-3">{t("columns.credits")}</th>
                  <th className="px-4 py-3">{t("columns.status")}</th>
                  <th className="px-4 py-3 text-right">{t("columns.actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filteredCourses.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-8 text-center text-stone-500"
                    >
                      {t("courses.emptyState")}
                    </td>
                  </tr>
                ) : (
                  filteredCourses.map((item) => {
                    const titles = localizedPair(
                      locale,
                      item.title_kh,
                      item.title_en,
                    );
                    const majNames = localizedPair(
                      locale,
                      item.major_name_kh,
                      item.major_name_en,
                    );
                    return (
                      <tr key={item.id} className="hover:bg-stone-50/70">
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-amber-900">
                          {item.course_code}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-stone-900">
                            {titles.primary}
                          </div>
                          {titles.secondary && (
                            <div className="text-xs text-stone-500">
                              {titles.secondary}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-stone-700">
                          <div className="font-medium">{majNames.primary}</div>
                          <div className="text-xs text-stone-500">
                            {item.faculty_code} · {item.major_code}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-stone-800">
                          {item.credits}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() =>
                              handleToggleActive(item.id, !item.is_active)
                            }
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold transition-opacity disabled:opacity-50 ${
                              item.is_active
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-stone-200 text-stone-700"
                            }`}
                          >
                            {item.is_active
                              ? tAcad("active")
                              : tAcad("inactive")}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => openEditCourseModal(item)}
                            className="inline-flex items-center whitespace-nowrap rounded-md border border-stone-300 bg-white px-3 py-1 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100"
                          >
                            {tAcad("edit")}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-stone-900">{modalTitle}</h2>

            {modalError && (
              <div
                role="alert"
                className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
              >
                {modalError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {tab === "majors" && (
                <div>
                  <label className="block text-sm font-medium text-stone-700">
                    {t("fields.faculty")}
                  </label>
                  <select
                    value={selectedFacultyId}
                    onChange={(e) => setSelectedFacultyId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                  >
                    <option value="">{t("selectFaculty")}</option>
                    {faculties.map((f) => {
                      const label = localizedPair(locale, f.name_kh, f.name_en);
                      return (
                        <option key={f.id} value={f.id}>
                          {f.code} — {label.primary}
                        </option>
                      );
                    })}
                  </select>
                  {fieldErrors.faculty_id && (
                    <p className="mt-1 text-xs text-red-600">
                      {fieldErrors.faculty_id}
                    </p>
                  )}
                </div>
              )}

              {tab === "courses" && (
                <div>
                  <label className="block text-sm font-medium text-stone-700">
                    {t("fields.major")}
                  </label>
                  <select
                    value={selectedMajorId}
                    onChange={(e) => setSelectedMajorId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                  >
                    <option value="">{t("selectMajor")}</option>
                    {majors.map((m) => {
                      const label = localizedPair(locale, m.name_kh, m.name_en);
                      return (
                        <option key={m.id} value={m.id}>
                          {m.faculty_code} / {m.code} — {label.primary}
                        </option>
                      );
                    })}
                  </select>
                  {fieldErrors.major_id && (
                    <p className="mt-1 text-xs text-red-600">
                      {fieldErrors.major_id}
                    </p>
                  )}
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-stone-700">
                  {tab === "courses" ? t("fields.courseCode") : t("fields.code")}
                </label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder={
                    tab === "courses"
                      ? "PALI-201"
                      : tab === "majors"
                        ? "PALI"
                        : "FPSFL"
                  }
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm uppercase text-stone-900 focus:border-amber-700 focus:outline-none"
                />
                {(fieldErrors.code || fieldErrors.course_code) && (
                  <p className="mt-1 text-xs text-red-600">
                    {fieldErrors.code || fieldErrors.course_code}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-stone-700">
                  {tab === "courses"
                    ? t("fields.titleKh")
                    : t("fields.nameKh")}
                </label>
                <input
                  type="text"
                  value={nameKh}
                  onChange={(e) => setNameKh(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                />
                {(fieldErrors.name_kh || fieldErrors.title_kh) && (
                  <p className="mt-1 text-xs text-red-600">
                    {fieldErrors.name_kh || fieldErrors.title_kh}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-stone-700">
                  {tab === "courses"
                    ? t("fields.titleEn")
                    : t("fields.nameEn")}
                </label>
                <input
                  type="text"
                  value={nameEn}
                  onChange={(e) => setNameEn(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                />
                {(fieldErrors.name_en || fieldErrors.title_en) && (
                  <p className="mt-1 text-xs text-red-600">
                    {fieldErrors.name_en || fieldErrors.title_en}
                  </p>
                )}
              </div>

              {tab === "courses" && (
                <div>
                  <label className="block text-sm font-medium text-stone-700">
                    {t("fields.credits")}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={credits}
                    onChange={(e) => setCredits(e.target.value)}
                    placeholder="3.0"
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                  />
                  {fieldErrors.credits && (
                    <p className="mt-1 text-xs text-red-600">
                      {fieldErrors.credits}
                    </p>
                  )}
                </div>
              )}

              <label className="flex items-center gap-2 text-sm text-stone-700">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 rounded border-stone-300 text-amber-800 focus:ring-amber-700"
                />
                {t("fields.isActive")}
              </label>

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
