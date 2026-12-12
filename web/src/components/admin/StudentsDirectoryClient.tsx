"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  getStudentsExportCsvUrl,
  listStudents,
  type DegreeLevel,
  type Faculty,
  type FoundationYearStatus,
  type ListStudentsFilters,
  type Major,
  type StudentEnrollmentStatus,
  type StudentListResponse,
  type StudentProfile,
  type StudentType,
  type StudentsExportFilters,
  type StudyShift,
} from "@/lib/api-client";

interface StudentsDirectoryClientProps {
  initialData: StudentListResponse;
  faculties: Faculty[];
  majors: Major[];
  initialError?: string | null;
}

const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;

function localizedPair(
  locale: string,
  kh: string | null | undefined,
  en: string | null | undefined,
): { primary: string; secondary: string } {
  const khVal = kh ?? "";
  const enVal = en ?? "";
  if (locale === "km") {
    return { primary: khVal || enVal, secondary: enVal };
  }
  return { primary: enVal || khVal, secondary: khVal };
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

function foundationBadgeClass(status: FoundationYearStatus): string {
  switch (status) {
    case "COMPLETED":
      return "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200";
    case "EXEMPT":
      return "bg-stone-100 text-stone-700 ring-1 ring-stone-200";
    case "IN_PROGRESS":
      return "bg-amber-50 text-amber-900 ring-1 ring-amber-200";
  }
}

export function StudentsDirectoryClient({
  initialData,
  faculties,
  majors,
  initialError = null,
}: StudentsDirectoryClientProps) {
  const locale = useLocale();
  const router = useRouter();
  const t = useTranslations("adminStudents");
  const tAcad = useTranslations("academic");
  const tExports = useTranslations("csvExports");

  const [students, setStudents] = useState<StudentProfile[]>(initialData.items);
  const [total, setTotal] = useState(initialData.total);
  const [page, setPage] = useState(initialData.page);
  const [pageSize, setPageSize] = useState<number>(initialData.page_size || 25);
  const [totalPages, setTotalPages] = useState(initialData.total_pages);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [facultyId, setFacultyId] = useState("");
  const [majorId, setMajorId] = useState("");
  const [degreeLevel, setDegreeLevel] = useState<"" | DegreeLevel>("");
  const [generationInput, setGenerationInput] = useState("");
  const [studentType, setStudentType] = useState<"" | StudentType>("");
  const [foundationStatus, setFoundationStatus] = useState<
    "" | FoundationYearStatus
  >("");
  const [studyShift, setStudyShift] = useState<"" | StudyShift>("");
  const [enrollmentStatus, setEnrollmentStatus] = useState<
    "" | StudentEnrollmentStatus
  >("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  const isFirstRender = useRef(true);
  const requestSeq = useRef(0);

  // Debounce live search input so Khmer/English typing triggers smooth server queries
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQ(searchInput.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const majorOptions = useMemo(() => {
    if (!facultyId) return majors;
    return majors.filter((m) => m.faculty_id === facultyId);
  }, [majors, facultyId]);

  const hasActiveFilters = Boolean(
    searchInput.trim() ||
      facultyId ||
      majorId ||
      degreeLevel ||
      generationInput.trim() ||
      studentType ||
      foundationStatus ||
      studyShift ||
      enrollmentStatus,
  );

  const fetchDirectory = useCallback(
    async (nextPage: number, nextPageSize: number) => {
      const seq = ++requestSeq.current;
      setLoading(true);
      setError(null);

      const filters: ListStudentsFilters = {
        page: nextPage,
        page_size: nextPageSize,
      };
      if (debouncedQ) filters.q = debouncedQ;
      if (facultyId) filters.faculty_id = facultyId;
      if (majorId) filters.major_id = majorId;
      if (degreeLevel) filters.degree_level = degreeLevel;
      const parsedGen = Number(generationInput.trim());
      if (
        generationInput.trim() &&
        Number.isInteger(parsedGen) &&
        parsedGen > 0
      ) {
        filters.generation = parsedGen;
      }
      if (studentType) filters.student_type = studentType;
      if (foundationStatus) filters.foundation_year_status = foundationStatus;
      if (studyShift) filters.study_shift = studyShift;
      if (enrollmentStatus) filters.enrollment_status = enrollmentStatus;

      try {
        const res = await listStudents(filters);
        if (seq !== requestSeq.current) return;

        if (res.status === 401) {
          router.push(`/${locale}/login`);
          router.refresh();
          return;
        }
        if (!res.ok || !("items" in res.data)) {
          setError(t("loadError"));
          return;
        }
        setStudents(res.data.items);
        setTotal(res.data.total);
        setPage(res.data.page);
        setPageSize(res.data.page_size);
        setTotalPages(res.data.total_pages);
      } catch {
        if (seq === requestSeq.current) {
          setError(t("loadError"));
        }
      } finally {
        if (seq === requestSeq.current) {
          setLoading(false);
        }
      }
    },
    [
      debouncedQ,
      facultyId,
      majorId,
      degreeLevel,
      generationInput,
      studentType,
      foundationStatus,
      studyShift,
      enrollmentStatus,
      locale,
      router,
      t,
    ],
  );

  // Refetch page 1 whenever search or facet filters change (skipping initial SSR hydration)
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    void fetchDirectory(1, pageSize);
  }, [fetchDirectory, pageSize]);

  function handleResetFilters() {
    setSearchInput("");
    setDebouncedQ("");
    setFacultyId("");
    setMajorId("");
    setDegreeLevel("");
    setGenerationInput("");
    setStudentType("");
    setFoundationStatus("");
    setStudyShift("");
    setEnrollmentStatus("");
  }

  function handlePageChange(nextPage: number) {
    if (nextPage < 1 || (totalPages > 0 && nextPage > totalPages)) return;
    void fetchDirectory(nextPage, pageSize);
  }

  function handlePageSizeChange(nextSize: number) {
    setPageSize(nextSize);
  }

  const exportCsvUrl = useMemo(() => {
    const filters: StudentsExportFilters = {};
    const q = searchInput.trim();
    if (q) filters.q = q;
    if (facultyId) filters.faculty_id = facultyId;
    if (majorId) filters.major_id = majorId;
    if (degreeLevel) filters.degree_level = degreeLevel;
    const parsedGen = Number(generationInput.trim());
    if (
      generationInput.trim() &&
      Number.isInteger(parsedGen) &&
      parsedGen > 0
    ) {
      filters.generation = parsedGen;
    }
    if (studentType) filters.student_type = studentType;
    if (foundationStatus) filters.foundation_year_status = foundationStatus;
    if (studyShift) filters.study_shift = studyShift;
    if (enrollmentStatus) filters.enrollment_status = enrollmentStatus;
    return getStudentsExportCsvUrl(filters);
  }, [
    searchInput,
    facultyId,
    majorId,
    degreeLevel,
    generationInput,
    studentType,
    foundationStatus,
    studyShift,
    enrollmentStatus,
  ]);

  const fromIdx = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const toIdx = Math.min(page * pageSize, total);

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-stone-900">{t("title")}</h1>
            <p className="mt-1 text-sm text-stone-600">{t("subtitle")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={exportCsvUrl}
              download
              title={tExports("exportFilteredHint")}
              className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 transition-colors hover:bg-stone-100"
            >
              {tExports("exportStudentsCsv")}
            </a>
            <Link
              href={`/${locale}/admin/students/new`}
              className="rounded-lg bg-amber-800 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-amber-900"
            >
              + {t("newStudentButton")}
            </Link>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        {/* Search + Reset toolbar */}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={t("searchPlaceholder")}
            className="min-w-[260px] flex-1 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-700/20"
          />
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="rounded-lg border border-stone-300 px-3.5 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100"
            >
              {tAcad("resetFilters")}
            </button>
          )}
        </div>

        {/* 8 Facet Filters */}
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <select
            value={facultyId}
            onChange={(e) => {
              setFacultyId(e.target.value);
              setMajorId("");
            }}
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus:border-amber-700 focus:outline-none"
          >
            <option value="">{t("filters.allFaculties")}</option>
            {faculties.map((f) => {
              const names = localizedPair(locale, f.name_kh, f.name_en);
              return (
                <option key={f.id} value={f.id}>
                  {f.code} — {names.primary}
                </option>
              );
            })}
          </select>

          <select
            value={majorId}
            onChange={(e) => setMajorId(e.target.value)}
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus:border-amber-700 focus:outline-none"
          >
            <option value="">{t("filters.allMajors")}</option>
            {majorOptions.map((m) => {
              const names = localizedPair(locale, m.name_kh, m.name_en);
              return (
                <option key={m.id} value={m.id}>
                  {m.code} — {names.primary}
                </option>
              );
            })}
          </select>

          <select
            value={degreeLevel}
            onChange={(e) => setDegreeLevel(e.target.value as "" | DegreeLevel)}
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus:border-amber-700 focus:outline-none"
          >
            <option value="">{t("filters.allDegrees")}</option>
            <option value="ASSOCIATE">{tAcad("degreeLevels.ASSOCIATE")}</option>
            <option value="BACHELOR">{tAcad("degreeLevels.BACHELOR")}</option>
            <option value="MASTER">{tAcad("degreeLevels.MASTER")}</option>
            <option value="PHD">{tAcad("degreeLevels.PHD")}</option>
          </select>

          <input
            type="number"
            min={1}
            value={generationInput}
            onChange={(e) => setGenerationInput(e.target.value)}
            placeholder={t("filters.generationPlaceholder")}
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 placeholder:text-stone-400 focus:border-amber-700 focus:outline-none"
          />

          <select
            value={studentType}
            onChange={(e) => setStudentType(e.target.value as "" | StudentType)}
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus:border-amber-700 focus:outline-none"
          >
            <option value="">{t("filters.allTypes")}</option>
            <option value="MONK_NOVICE">
              {tAcad("studentTypes.MONK_NOVICE")}
            </option>
            <option value="LAY">{tAcad("studentTypes.LAY")}</option>
          </select>

          <select
            value={foundationStatus}
            onChange={(e) =>
              setFoundationStatus(e.target.value as "" | FoundationYearStatus)
            }
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus:border-amber-700 focus:outline-none"
          >
            <option value="">{t("filters.allFoundation")}</option>
            <option value="IN_PROGRESS">
              {tAcad("foundationStatus.IN_PROGRESS")}
            </option>
            <option value="COMPLETED">
              {tAcad("foundationStatus.COMPLETED")}
            </option>
            <option value="EXEMPT">{tAcad("foundationStatus.EXEMPT")}</option>
          </select>

          <select
            value={studyShift}
            onChange={(e) => setStudyShift(e.target.value as "" | StudyShift)}
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus:border-amber-700 focus:outline-none"
          >
            <option value="">{t("filters.allShifts")}</option>
            <option value="MORNING">{tAcad("shifts.MORNING")}</option>
            <option value="AFTERNOON">{tAcad("shifts.AFTERNOON")}</option>
          </select>

          <select
            value={enrollmentStatus}
            onChange={(e) =>
              setEnrollmentStatus(
                e.target.value as "" | StudentEnrollmentStatus,
              )
            }
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus:border-amber-700 focus:outline-none"
          >
            <option value="">{t("filters.allStatuses")}</option>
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

        {/* Table */}
        <div
          className={`mt-5 overflow-x-auto transition-opacity ${
            loading ? "opacity-60" : "opacity-100"
          }`}
        >
          <table className="min-w-full divide-y divide-stone-200 text-sm">
            <thead>
              <tr className="bg-stone-50 text-left text-xs font-semibold uppercase tracking-wide text-stone-600">
                <th className="px-4 py-3">{t("columns.studentCode")}</th>
                <th className="px-4 py-3">{t("columns.name")}</th>
                <th className="px-4 py-3">{t("columns.type")}</th>
                <th className="px-4 py-3">{t("columns.academic")}</th>
                <th className="px-4 py-3">{t("columns.cohortShift")}</th>
                <th className="px-4 py-3">{t("columns.foundation")}</th>
                <th className="px-4 py-3">{t("columns.status")}</th>
                <th className="px-4 py-3 text-right">{t("columns.actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {students.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-10 text-center text-stone-500"
                  >
                    {t("emptyState")}
                  </td>
                </tr>
              ) : (
                students.map((student) => {
                  const names = localizedPair(
                    locale,
                    student.full_name_kh,
                    student.full_name_en,
                  );
                  const facultyNames = localizedPair(
                    locale,
                    student.faculty.name_kh,
                    student.faculty.name_en,
                  );
                  const majorNames = localizedPair(
                    locale,
                    student.major.name_kh,
                    student.major.name_en,
                  );
                  const pagodaNames = localizedPair(
                    locale,
                    student.pagoda_name_kh,
                    student.pagoda_name_en,
                  );
                  const monasticTitles = localizedPair(
                    locale,
                    student.monastic_title_kh,
                    student.monastic_title_en,
                  );

                  return (
                    <tr key={student.id} className="hover:bg-stone-50/70">
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-amber-900">
                        {student.student_code}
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
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            student.student_type === "MONK_NOVICE"
                              ? "bg-amber-100 text-amber-900"
                              : "bg-sky-100 text-sky-900"
                          }`}
                        >
                          {tAcad(`studentTypes.${student.student_type}`)}
                        </span>
                        {student.student_type === "MONK_NOVICE" &&
                          (monasticTitles.primary || pagodaNames.primary) && (
                            <div className="mt-1 text-xs text-stone-600">
                              {[monasticTitles.primary, pagodaNames.primary]
                                .filter(Boolean)
                                .join(" · ")}
                            </div>
                          )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-stone-900">
                          {majorNames.primary}
                        </div>
                        <div className="text-xs text-stone-500">
                          {student.faculty.code} · {facultyNames.primary}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-stone-700">
                        <div className="text-xs font-semibold text-stone-800">
                          {tAcad(`degreeLevels.${student.degree_level}`)} ·{" "}
                          {t("generationValue", {
                            generation: student.generation,
                          })}
                        </div>
                        <div className="text-xs text-stone-500">
                          {tAcad(`shifts.${student.study_shift}`)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${foundationBadgeClass(student.foundation_year_status)}`}
                        >
                          {tAcad(
                            `foundationStatus.${student.foundation_year_status}`,
                          )}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${enrollmentBadgeClass(student.enrollment_status)}`}
                        >
                          {tAcad(
                            `studentEnrollmentStatus.${student.enrollment_status}`,
                          )}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/${locale}/admin/students/${student.id}`}
                          className="inline-flex items-center whitespace-nowrap rounded-md border border-stone-300 bg-white px-3 py-1 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100"
                        >
                          {t("viewProfile")}
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Server Pagination Footer */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-stone-100 pt-4 text-sm text-stone-600">
          <div>
            {t("showingSummary", { from: fromIdx, to: toIdx, total })}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-stone-600">
              <span>{t("rowsPerPage")}</span>
              <select
                value={pageSize}
                onChange={(e) => handlePageSizeChange(Number(e.target.value))}
                className="rounded-md border border-stone-300 bg-white px-2 py-1 text-xs text-stone-800 focus:border-amber-700 focus:outline-none"
              >
                {PAGE_SIZE_OPTIONS.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>

            <span className="text-xs text-stone-600">
              {t("pageOf", {
                page: totalPages === 0 ? 0 : page,
                totalPages,
              })}
            </span>

            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={loading || page <= 1}
                onClick={() => handlePageChange(page - 1)}
                className="rounded-md border border-stone-300 px-3 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-40"
              >
                {t("previousPage")}
              </button>
              <button
                type="button"
                disabled={loading || totalPages === 0 || page >= totalPages}
                onClick={() => handlePageChange(page + 1)}
                className="rounded-md border border-stone-300 px-3 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-40"
              >
                {t("nextPage")}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
