"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  createEnrollment,
  listEnrollments,
  listStudents,
  updateEnrollment,
  type EnrollmentItem,
  type EnrollmentListResponse,
  type EnrollmentStatus,
  type ManagedSection,
  type MutableEnrollmentStatus,
  type Semester,
  type StudentProfile,
} from "@/lib/api-client";

interface EnrollmentsClientProps {
  initialData: EnrollmentListResponse;
  semesters: Semester[];
  sections: ManagedSection[];
  initialStudents: StudentProfile[];
  initialError?: string | null;
}

function localizedText(
  locale: string,
  kh: string | null | undefined,
  en: string | null | undefined,
): string {
  const k = kh ?? "";
  const e = en ?? "";
  return locale === "km" ? k || e : e || k;
}

function formatDate(iso: string, locale: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return new Intl.DateTimeFormat(locale === "km" ? "km-KH" : "en-GB", {
    dateStyle: "medium",
    timeZone: "Asia/Phnom_Penh",
  }).format(dt);
}

function statusBadgeClass(status: EnrollmentStatus): string {
  switch (status) {
    case "ENROLLED":
      return "bg-emerald-100 text-emerald-800";
    case "COMPLETED":
      return "bg-sky-100 text-sky-800";
    case "WITHDRAWN":
      return "bg-amber-100 text-amber-900";
    case "DROPPED":
      return "bg-stone-200 text-stone-700";
  }
}

export function EnrollmentsClient({
  initialData,
  semesters,
  sections: initialSections,
  initialStudents,
  initialError = null,
}: EnrollmentsClientProps) {
  const locale = useLocale();
  const router = useRouter();
  const t = useTranslations("adminEnrollments");
  const tAcad = useTranslations("academic");

  const [items, setItems] = useState<EnrollmentItem[]>(initialData.items);
  const [total, setTotal] = useState(initialData.total);
  const [page, setPage] = useState(initialData.page);
  const [pageSize] = useState(initialData.page_size || 25);
  const [totalPages, setTotalPages] = useState(initialData.total_pages);
  const [sections, setSections] = useState<ManagedSection[]>(initialSections);

  // Table filters
  const [semesterFilter, setSemesterFilter] = useState("");
  const [sectionFilter, setSectionFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | EnrollmentStatus>("");

  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(initialError);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  // Enroll Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalSemesterId, setModalSemesterId] = useState("");
  const [modalSectionId, setModalSectionId] = useState("");
  const [studentQuery, setStudentQuery] = useState("");
  const [studentOptions, setStudentOptions] =
    useState<StudentProfile[]>(initialStudents);
  const [searchingStudents, setSearchingStudents] = useState(false);
  const [modalStudentId, setModalStudentId] = useState(
    initialStudents[0]?.id ?? "",
  );
  const [overrideCapacity, setOverrideCapacity] = useState(false);
  const [capacityAlert, setCapacityAlert] = useState<{
    enrolled: number;
    max: number;
  } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [enrolling, setEnrolling] = useState(false);

  const isFirstRender = useRef(true);
  const reqSeq = useRef(0);

  const filterSectionOptions = useMemo(() => {
    if (!semesterFilter) return sections;
    return sections.filter((s) => s.semester_id === semesterFilter);
  }, [sections, semesterFilter]);

  const openSectionsForModal = useMemo(() => {
    return sections.filter((s) => {
      if (s.semester.status === "CLOSED") return false;
      if (modalSemesterId && s.semester_id !== modalSemesterId) return false;
      return true;
    });
  }, [sections, modalSemesterId]);

  const selectedModalSection = useMemo(
    () => openSectionsForModal.find((s) => s.id === modalSectionId) ?? null,
    [openSectionsForModal, modalSectionId],
  );

  const fetchEnrollments = useCallback(
    async (targetPage: number) => {
      const seq = ++reqSeq.current;
      setLoading(true);
      setBannerError(null);
      try {
        const res = await listEnrollments({
          page: targetPage,
          page_size: pageSize,
          semester_id: semesterFilter || undefined,
          section_id: sectionFilter || undefined,
          status: statusFilter || undefined,
        });
        if (seq !== reqSeq.current) return;
        if (res.status === 401) {
          router.push(`/${locale}/login`);
          router.refresh();
          return;
        }
        if (!res.ok || !("items" in res.data)) {
          setBannerError(t("errors.loadFailed"));
          return;
        }
        setItems(res.data.items);
        setTotal(res.data.total);
        setPage(res.data.page);
        setTotalPages(res.data.total_pages);
      } catch {
        if (seq === reqSeq.current) {
          setBannerError(t("errors.loadFailed"));
        }
      } finally {
        if (seq === reqSeq.current) {
          setLoading(false);
        }
      }
    },
    [semesterFilter, sectionFilter, statusFilter, pageSize, locale, router, t],
  );

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    void fetchEnrollments(1);
  }, [fetchEnrollments]);

  // Live student search inside modal
  useEffect(() => {
    if (!modalOpen) return;
    const timer = setTimeout(async () => {
      setSearchingStudents(true);
      try {
        const res = await listStudents({
          page: 1,
          page_size: 25,
          q: studentQuery.trim() || undefined,
        });
        if (res.ok && "items" in res.data) {
          setStudentOptions(res.data.items);
          if (
            res.data.items.length > 0 &&
            !res.data.items.some((s) => s.id === modalStudentId)
          ) {
            setModalStudentId(res.data.items[0].id);
          }
        }
      } finally {
        setSearchingStudents(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [modalOpen, studentQuery, modalStudentId]);

  function openEnrollModal() {
    const activeSem =
      semesters.find((s) => s.status === "ACTIVE") ??
      semesters.find((s) => s.status !== "CLOSED");
    const nextSemId = activeSem?.id ?? "";
    const matchingSections = sections.filter(
      (s) =>
        s.semester.status !== "CLOSED" &&
        (!nextSemId || s.semester_id === nextSemId),
    );
    setModalSemesterId(nextSemId);
    setModalSectionId(matchingSections[0]?.id ?? "");
    setStudentQuery("");
    setStudentOptions(initialStudents);
    setModalStudentId(initialStudents[0]?.id ?? "");
    setOverrideCapacity(false);
    setCapacityAlert(null);
    setModalError(null);
    setModalOpen(true);
  }

  async function handleEnrollSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setModalError(null);
    setBannerError(null);
    setBannerSuccess(null);

    if (!modalSectionId || !modalStudentId) {
      setModalError(t("errors.saveFailed"));
      return;
    }

    setEnrolling(true);
    try {
      const res = await createEnrollment({
        section_id: modalSectionId,
        student_id: modalStudentId,
        override_capacity: overrideCapacity,
      });

      if (res.status === 401) {
        router.push(`/${locale}/login`);
        router.refresh();
        return;
      }

      if (res.status === 409 && "error" in res.data) {
        if (res.data.error === "section_at_capacity") {
          const enrolled =
            "enrolled_count" in res.data &&
            typeof res.data.enrolled_count === "number"
              ? res.data.enrolled_count
              : (selectedModalSection?.enrolled_count ?? 0);
          const max =
            "max_capacity" in res.data &&
            typeof res.data.max_capacity === "number"
              ? res.data.max_capacity
              : (selectedModalSection?.max_capacity ?? 0);
          setCapacityAlert({ enrolled, max });
          setModalError(t("errors.atCapacity", { enrolled, max }));
          return;
        }
        if (res.data.error === "enrollment_already_exists") {
          setModalError(t("errors.duplicate"));
          return;
        }
        if (res.data.error === "semester_closed") {
          setModalError(t("errors.closedSemester"));
          return;
        }
      }

      if (!res.ok || !("enrollment" in res.data)) {
        setModalError(t("errors.saveFailed"));
        return;
      }

      const wasWarning = res.data.capacity_warning;
      setSections((prev) =>
        prev.map((sec) =>
          sec.id === modalSectionId
            ? { ...sec, enrolled_count: sec.enrolled_count + 1 }
            : sec,
        ),
      );
      setModalOpen(false);
      setBannerSuccess(
        wasWarning ? t("overEnrolledSuccess") : t("enrolledSuccess"),
      );
      await fetchEnrollments(1);
    } catch {
      setModalError(t("errors.saveFailed"));
    } finally {
      setEnrolling(false);
    }
  }

  async function handleStatusTransition(
    item: EnrollmentItem,
    nextStatus: MutableEnrollmentStatus,
  ) {
    const studentName = localizedText(
      locale,
      item.student.full_name_kh,
      item.student.full_name_en,
    );
    const confirmKey =
      nextStatus === "DROPPED"
        ? "confirmDrop"
        : nextStatus === "WITHDRAWN"
          ? "confirmWithdraw"
          : "confirmReenroll";
    const confirmed = window.confirm(
      t(confirmKey, {
        student: studentName,
        course: item.section.course.course_code,
        section: item.section.section_code,
      }),
    );
    if (!confirmed) return;

    setBusyId(item.id);
    setBannerError(null);
    setBannerSuccess(null);
    try {
      const res = await updateEnrollment(item.id, { status: nextStatus });
      if (res.status === 401) {
        router.push(`/${locale}/login`);
        router.refresh();
        return;
      }
      if (!res.ok || !("enrollment" in res.data)) {
        if ("error" in res.data && res.data.error === "semester_closed") {
          setBannerError(t("errors.closedSemester"));
        } else {
          setBannerError(t("errors.saveFailed"));
        }
        return;
      }

      const updated = res.data.enrollment;
      setItems((prev) =>
        prev.map((row) => (row.id === updated.id ? updated : row)),
      );
      if (item.status === "ENROLLED" && nextStatus !== "ENROLLED") {
        setSections((prev) =>
          prev.map((sec) =>
            sec.id === item.section_id
              ? { ...sec, enrolled_count: Math.max(0, sec.enrolled_count - 1) }
              : sec,
          ),
        );
      } else if (item.status !== "ENROLLED" && nextStatus === "ENROLLED") {
        setSections((prev) =>
          prev.map((sec) =>
            sec.id === item.section_id
              ? { ...sec, enrolled_count: sec.enrolled_count + 1 }
              : sec,
          ),
        );
      }
      setBannerSuccess(t("updatedSuccess"));
    } catch {
      setBannerError(t("errors.saveFailed"));
    } finally {
      setBusyId(null);
    }
  }

  const fromIdx = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const toIdx = Math.min(page * pageSize, total);

  const showCapacityWarning =
    capacityAlert !== null ||
    (selectedModalSection !== null &&
      selectedModalSection.enrolled_count >= selectedModalSection.max_capacity);
  const warningEnrolled =
    capacityAlert?.enrolled ?? selectedModalSection?.enrolled_count ?? 0;
  const warningMax =
    capacityAlert?.max ?? selectedModalSection?.max_capacity ?? 0;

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
            onClick={openEnrollModal}
            className="rounded-lg bg-amber-800 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-amber-900"
          >
            + {t("enrollButton")}
          </button>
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

        {/* Filters */}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <select
            value={semesterFilter}
            onChange={(e) => {
              setSemesterFilter(e.target.value);
              setSectionFilter("");
            }}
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
            value={sectionFilter}
            onChange={(e) => setSectionFilter(e.target.value)}
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus:border-amber-700 focus:outline-none"
          >
            <option value="">{t("allSections")}</option>
            {filterSectionOptions.map((sec) => (
              <option key={sec.id} value={sec.id}>
                {sec.course.course_code} ({sec.section_code}) —{" "}
                {localizedText(locale, sec.course.title_kh, sec.course.title_en)}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as "" | EnrollmentStatus)
            }
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus:border-amber-700 focus:outline-none"
          >
            <option value="">{t("allStatuses")}</option>
            <option value="ENROLLED">{tAcad("enrollmentStatus.ENROLLED")}</option>
            <option value="DROPPED">{tAcad("enrollmentStatus.DROPPED")}</option>
            <option value="WITHDRAWN">
              {tAcad("enrollmentStatus.WITHDRAWN")}
            </option>
            <option value="COMPLETED">
              {tAcad("enrollmentStatus.COMPLETED")}
            </option>
          </select>
        </div>

        {/* Enrollments Table */}
        <div
          className={`mt-5 overflow-x-auto transition-opacity ${
            loading ? "opacity-60" : "opacity-100"
          }`}
        >
          <table className="min-w-full divide-y divide-stone-200 text-sm">
            <thead>
              <tr className="bg-stone-50 text-left text-xs font-semibold uppercase tracking-wide text-stone-600">
                <th className="px-4 py-3">{t("columns.student")}</th>
                <th className="px-4 py-3">{t("columns.section")}</th>
                <th className="px-4 py-3">{t("columns.semester")}</th>
                <th className="px-4 py-3">{t("columns.status")}</th>
                <th className="px-4 py-3">{t("columns.enrolledAt")}</th>
                <th className="px-4 py-3 text-right">{t("columns.actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {items.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-stone-500"
                  >
                    {t("emptyState")}
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const isClosed = item.section.semester.status === "CLOSED";
                  return (
                    <tr key={item.id} className="hover:bg-stone-50/70">
                      <td className="px-4 py-3">
                        <Link
                          href={`/${locale}/admin/students/${item.student.id}`}
                          className="font-medium text-stone-900 hover:text-amber-900 hover:underline"
                        >
                          {localizedText(
                            locale,
                            item.student.full_name_kh,
                            item.student.full_name_en,
                          )}
                        </Link>
                        <div className="font-mono text-xs text-stone-500">
                          {item.student.student_code} ·{" "}
                          {tAcad(`studentTypes.${item.student.student_type}`)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/${locale}/admin/sections/${item.section.id}/roster`}
                          className="font-mono text-xs font-semibold text-amber-900 hover:underline"
                        >
                          {item.section.course.course_code} ·{" "}
                          {item.section.section_code}
                        </Link>
                        <div className="text-xs text-stone-600">
                          {localizedText(
                            locale,
                            item.section.course.title_kh,
                            item.section.course.title_en,
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-stone-700">
                        {tAcad("semesterLabel", {
                          year: item.section.semester.academic_year,
                          term: item.section.semester.term_number,
                        })}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(item.status)}`}
                        >
                          {tAcad(`enrollmentStatus.${item.status}`)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-stone-600">
                        {formatDate(item.enrolled_at, locale)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {!isClosed && (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {item.status === "ENROLLED" ? (
                              <>
                                <button
                                  type="button"
                                  disabled={busyId === item.id}
                                  onClick={() =>
                                    handleStatusTransition(item, "DROPPED")
                                  }
                                  className="inline-flex items-center whitespace-nowrap rounded-md border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {t("dropAction")}
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === item.id}
                                  onClick={() =>
                                    handleStatusTransition(item, "WITHDRAWN")
                                  }
                                  className="inline-flex items-center whitespace-nowrap rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 transition-colors hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {t("withdrawAction")}
                                </button>
                              </>
                            ) : item.status === "DROPPED" ||
                              item.status === "WITHDRAWN" ? (
                              <button
                                type="button"
                                disabled={busyId === item.id}
                                onClick={() =>
                                  handleStatusTransition(item, "ENROLLED")
                                }
                                className="inline-flex items-center whitespace-nowrap rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-900 transition-colors hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {t("reenrollAction")}
                              </button>
                            ) : null}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-stone-100 pt-4 text-sm text-stone-600">
          <div>
            {t("showingSummary", { from: fromIdx, to: toIdx, total })}
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs">
              {t("pageOf", {
                page: totalPages === 0 ? 0 : page,
                totalPages,
              })}
            </span>
            <button
              type="button"
              disabled={loading || page <= 1}
              onClick={() => void fetchEnrollments(page - 1)}
              className="rounded-md border border-stone-300 px-3 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-40"
            >
              {t("previousPage")}
            </button>
            <button
              type="button"
              disabled={loading || totalPages === 0 || page >= totalPages}
              onClick={() => void fetchEnrollments(page + 1)}
              className="rounded-md border border-stone-300 px-3 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-40"
            >
              {t("nextPage")}
            </button>
          </div>
        </div>
      </div>

      {/* Enroll Student Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-stone-900">
              {t("modal.title")}
            </h2>

            {modalError && (
              <div
                role="alert"
                className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
              >
                {modalError}
              </div>
            )}

            <form onSubmit={handleEnrollSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-stone-700">
                  {t("modal.semesterLabel")}
                </label>
                <select
                  value={modalSemesterId}
                  onChange={(e) => {
                    const nextSem = e.target.value;
                    setModalSemesterId(nextSem);
                    const match = sections.find(
                      (s) =>
                        s.semester.status !== "CLOSED" &&
                        (!nextSem || s.semester_id === nextSem),
                    );
                    setModalSectionId(match?.id ?? "");
                    setCapacityAlert(null);
                    setOverrideCapacity(false);
                  }}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                >
                  <option value="">{t("allSemesters")}</option>
                  {semesters
                    .filter((sem) => sem.status !== "CLOSED")
                    .map((sem) => (
                      <option key={sem.id} value={sem.id}>
                        {tAcad("semesterLabel", {
                          year: sem.academic_year,
                          term: sem.term_number,
                        })}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-stone-700">
                  {t("modal.sectionLabel")}
                </label>
                <select
                  value={modalSectionId}
                  onChange={(e) => {
                    setModalSectionId(e.target.value);
                    setCapacityAlert(null);
                    setOverrideCapacity(false);
                  }}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                >
                  <option value="">{t("modal.selectSection")}</option>
                  {openSectionsForModal.map((sec) => (
                    <option key={sec.id} value={sec.id}>
                      {sec.course.course_code} ({sec.section_code}) —{" "}
                      {localizedText(
                        locale,
                        sec.course.title_kh,
                        sec.course.title_en,
                      )}{" "}
                      [{sec.enrolled_count}/{sec.max_capacity}]
                    </option>
                  ))}
                </select>
                {selectedModalSection && (
                  <p className="mt-1 text-xs text-stone-600">
                    {t("modal.capacityInfo", {
                      enrolled: selectedModalSection.enrolled_count,
                      max: selectedModalSection.max_capacity,
                    })}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-stone-700">
                  {t("modal.studentSearchLabel")}
                </label>
                <input
                  type="search"
                  value={studentQuery}
                  onChange={(e) => setStudentQuery(e.target.value)}
                  placeholder={t("modal.studentSearchPlaceholder")}
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-700 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-stone-700">
                  {t("modal.studentLabel")}
                </label>
                <select
                  value={modalStudentId}
                  onChange={(e) => setModalStudentId(e.target.value)}
                  disabled={searchingStudents}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                >
                  <option value="">{t("modal.selectStudent")}</option>
                  {studentOptions.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.student_code} —{" "}
                      {localizedText(locale, st.full_name_kh, st.full_name_en)}
                    </option>
                  ))}
                </select>
              </div>

              {showCapacityWarning && (
                <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-950">
                  <p className="font-semibold">
                    {t("modal.capacityWarningTitle")}
                  </p>
                  <p className="text-xs">
                    {t("modal.capacityWarningDesc", {
                      enrolled: warningEnrolled,
                      max: warningMax,
                    })}
                  </p>
                  <label className="flex items-start gap-2 pt-1 text-xs font-medium">
                    <input
                      type="checkbox"
                      checked={overrideCapacity}
                      onChange={(e) => setOverrideCapacity(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-amber-400 text-amber-800 focus:ring-amber-700"
                    />
                    <span>{t("modal.overrideCheckbox")}</span>
                  </label>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  disabled={enrolling}
                  className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100"
                >
                  {tAcad("cancel")}
                </button>
                <button
                  type="submit"
                  disabled={
                    enrolling ||
                    !modalSectionId ||
                    !modalStudentId ||
                    (showCapacityWarning && !overrideCapacity)
                  }
                  className="rounded-lg bg-amber-800 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-900 disabled:opacity-50"
                >
                  {enrolling ? t("modal.submitting") : t("modal.submit")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
