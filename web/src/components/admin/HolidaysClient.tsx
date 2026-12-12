"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { z } from "zod";
import {
  createHoliday,
  deleteHoliday,
  updateHoliday,
  type Holiday,
  type HolidayCategory,
} from "@/lib/api-client";

interface HolidaysClientProps {
  initialHolidays: Holiday[];
  initialError?: string | null;
}

type CategoryTab = "ALL" | HolidayCategory;

const CATEGORY_TABS: readonly CategoryTab[] = [
  "ALL",
  "NATIONAL",
  "BUDDHIST",
  "INTERNATIONAL",
];

const KNOWN_API_ERROR_CODES = new Set([
  "holiday_not_found",
  "invalid_date_range",
  "invalid_category",
]);

function categoryBadgeClass(category: HolidayCategory): string {
  switch (category) {
    case "BUDDHIST":
      return "border border-amber-200 bg-amber-100 text-amber-900";
    case "NATIONAL":
      return "border border-rose-200 bg-rose-100 text-rose-800";
    case "INTERNATIONAL":
      return "border border-sky-200 bg-sky-100 text-sky-800";
  }
}

function todayPhnomPenhIso(): string {
  const now = new Date();
  // Asia/Phnom_Penh is fixed UTC+07:00 (no DST).
  const pp = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pp.getUTCFullYear()}-${pad(pp.getUTCMonth() + 1)}-${pad(pp.getUTCDate())}`;
}

function computeInclusiveDays(startIso: string, endIso: string): number {
  const startMs = Date.parse(`${startIso}T00:00:00Z`);
  const endMs = Date.parse(`${endIso}T00:00:00Z`);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
    return 1;
  }
  return Math.round((endMs - startMs) / (24 * 60 * 60 * 1000)) + 1;
}

function formatDateRange(startIso: string, endIso: string): string {
  return startIso === endIso ? startIso : `${startIso} → ${endIso}`;
}

function sortHolidays(items: Holiday[]): Holiday[] {
  return [...items].sort((a, b) => {
    const startCmp = a.start_date.localeCompare(b.start_date);
    if (startCmp !== 0) return startCmp;
    const endCmp = a.end_date.localeCompare(b.end_date);
    if (endCmp !== 0) return endCmp;
    return a.name_en.localeCompare(b.name_en);
  });
}

export function HolidaysClient({
  initialHolidays,
  initialError = null,
}: HolidaysClientProps) {
  const locale = useLocale();
  const router = useRouter();
  const t = useTranslations("adminHolidays");
  const tAcad = useTranslations("academic");

  const [holidays, setHolidays] = useState<Holiday[]>(() =>
    sortHolidays(initialHolidays),
  );
  const [categoryFilter, setCategoryFilter] = useState<CategoryTab>("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [bannerError, setBannerError] = useState<string | null>(initialError);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  // Create / Edit Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nameKh, setNameKh] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [category, setCategory] = useState<HolidayCategory>("BUDDHIST");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [modalError, setModalError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Delete Confirmation Modal State
  const [deleteTarget, setDeleteTarget] = useState<Holiday | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const holidaySchema = z
    .object({
      name_kh: z.string().trim().min(1, t("validation.nameKhRequired")),
      name_en: z.string().trim().min(1, t("validation.nameEnRequired")),
      start_date: z.string().trim().min(1, t("validation.startDateRequired")),
      end_date: z.string().trim().min(1, t("validation.endDateRequired")),
      category: z.enum(["NATIONAL", "BUDDHIST", "INTERNATIONAL"], {
        errorMap: () => ({ message: t("validation.categoryRequired") }),
      }),
    })
    .refine(
      (data) =>
        !data.start_date ||
        !data.end_date ||
        data.end_date >= data.start_date,
      {
        path: ["end_date"],
        message: t("validation.dateRangeInvalid"),
      },
    );

  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryTab, number> = {
      ALL: holidays.length,
      NATIONAL: 0,
      BUDDHIST: 0,
      INTERNATIONAL: 0,
    };
    for (const item of holidays) {
      counts[item.category] += 1;
    }
    return counts;
  }, [holidays]);

  const filteredHolidays = useMemo(() => {
    return holidays.filter((item) => {
      if (categoryFilter !== "ALL" && item.category !== categoryFilter) {
        return false;
      }
      if (fromDate && item.end_date < fromDate) {
        return false;
      }
      if (toDate && item.start_date > toDate) {
        return false;
      }
      return true;
    });
  }, [holidays, categoryFilter, fromDate, toDate]);

  const hasActiveFilters =
    categoryFilter !== "ALL" || fromDate !== "" || toDate !== "";

  function resetFilters() {
    setCategoryFilter("ALL");
    setFromDate("");
    setToDate("");
  }

  function resolveApiError(data: unknown, fallbackKey: "saveFailed" | "deleteFailed"): string {
    if (
      data &&
      typeof data === "object" &&
      "error" in data &&
      typeof (data as { error?: unknown }).error === "string"
    ) {
      const code = (data as { error: string }).error;
      if (KNOWN_API_ERROR_CODES.has(code)) {
        return t(`errors.${code}`);
      }
    }
    return t(`errors.${fallbackKey}`);
  }

  function openCreateModal() {
    const today = todayPhnomPenhIso();
    setEditingId(null);
    setNameKh("");
    setNameEn("");
    setStartDate(today);
    setEndDate(today);
    setCategory("BUDDHIST");
    setFieldErrors({});
    setModalError(null);
    setModalOpen(true);
  }

  function openEditModal(item: Holiday) {
    setEditingId(item.id);
    setNameKh(item.name_kh);
    setNameEn(item.name_en);
    setStartDate(item.start_date);
    setEndDate(item.end_date);
    setCategory(item.category);
    setFieldErrors({});
    setModalError(null);
    setModalOpen(true);
  }

  function openDeleteModal(item: Holiday) {
    setDeleteTarget(item);
    setDeleteError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setModalError(null);
    setBannerError(null);
    setBannerSuccess(null);

    const parsed = holidaySchema.safeParse({
      name_kh: nameKh,
      name_en: nameEn,
      start_date: startDate,
      end_date: endDate,
      category,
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
      const payload = {
        name_kh: parsed.data.name_kh,
        name_en: parsed.data.name_en,
        start_date: parsed.data.start_date,
        end_date: parsed.data.end_date,
        category: parsed.data.category,
      };
      const result = editingId
        ? await updateHoliday(editingId, payload)
        : await createHoliday(payload);

      if (result.status === 401) {
        router.push(`/${locale}/login`);
        router.refresh();
        return;
      }
      if (!result.ok || !("holiday" in result.data)) {
        setModalError(resolveApiError(result.data, "saveFailed"));
        return;
      }

      const saved = result.data.holiday;
      setHolidays((prev) =>
        sortHolidays(
          editingId
            ? prev.map((h) => (h.id === saved.id ? saved : h))
            : [...prev, saved],
        ),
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

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleteError(null);
    setBannerError(null);
    setBannerSuccess(null);
    setDeleting(true);
    try {
      const result = await deleteHoliday(deleteTarget.id);
      if (result.status === 401) {
        router.push(`/${locale}/login`);
        router.refresh();
        return;
      }
      if (!result.ok) {
        setDeleteError(resolveApiError(result.data, "deleteFailed"));
        return;
      }

      setHolidays((prev) => prev.filter((h) => h.id !== deleteTarget.id));
      setDeleteTarget(null);
      setBannerSuccess(t("deletedSuccess"));
    } catch {
      setDeleteError(t("errors.deleteFailed"));
    } finally {
      setDeleting(false);
    }
  }

  function localizedHolidayName(item: Holiday): {
    primary: string;
    secondary: string;
  } {
    if (locale === "km") {
      return {
        primary: item.name_kh || item.name_en,
        secondary: item.name_en,
      };
    }
    return {
      primary: item.name_en || item.name_kh,
      secondary: item.name_kh,
    };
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

        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-sm text-amber-950">
          {t("pauseNotice")}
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

        {/* Category Filter Tabs */}
        <div
          role="tablist"
          aria-label={t("columns.category")}
          className="mt-5 flex flex-wrap gap-2"
        >
          {CATEGORY_TABS.map((tab) => {
            const isActive = categoryFilter === tab;
            const label =
              tab === "ALL" ? t("allCategories") : t(`categories.${tab}`);
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setCategoryFilter(tab)}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-amber-800 text-white"
                    : "border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100"
                }`}
              >
                <span>{label}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                    isActive
                      ? "bg-white/20 text-white"
                      : "bg-stone-200 text-stone-700"
                  }`}
                >
                  {categoryCounts[tab]}
                </span>
              </button>
            );
          })}
        </div>

        {/* Date Range Filters */}
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div>
            <label
              htmlFor="holiday-filter-from"
              className="block text-xs font-medium text-stone-600"
            >
              {t("filters.fromDate")}
            </label>
            <input
              id="holiday-filter-from"
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="mt-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
            />
          </div>
          <div>
            <label
              htmlFor="holiday-filter-to"
              className="block text-xs font-medium text-stone-600"
            >
              {t("filters.toDate")}
            </label>
            <input
              id="holiday-filter-to"
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="mt-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
            />
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="rounded-lg border border-stone-300 px-3.5 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100"
            >
              {t("filters.reset")}
            </button>
          )}
        </div>

        {/* Holidays Table */}
        <div className="mt-5 overflow-x-auto">
          <table className="min-w-full divide-y divide-stone-200 text-sm">
            <thead>
              <tr className="bg-stone-50 text-left text-xs font-semibold uppercase tracking-wide text-stone-600">
                <th className="px-4 py-3">{t("columns.name")}</th>
                <th className="px-4 py-3">{t("columns.dates")}</th>
                <th className="px-4 py-3">{t("columns.duration")}</th>
                <th className="px-4 py-3">{t("columns.category")}</th>
                <th className="px-4 py-3 text-right">{t("columns.actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filteredHolidays.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-8 text-center text-stone-500"
                  >
                    {t("emptyState")}
                  </td>
                </tr>
              ) : (
                filteredHolidays.map((item) => {
                  const { primary, secondary } = localizedHolidayName(item);
                  const days = computeInclusiveDays(
                    item.start_date,
                    item.end_date,
                  );
                  return (
                    <tr key={item.id} className="hover:bg-stone-50/70">
                      <td className="px-4 py-3">
                        <div className="font-medium text-stone-900">
                          {primary}
                        </div>
                        {secondary && secondary !== primary && (
                          <div className="mt-0.5 text-xs text-stone-500">
                            {secondary}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-stone-700">
                        {formatDateRange(item.start_date, item.end_date)}
                      </td>
                      <td className="px-4 py-3 text-stone-700">
                        {days === 1
                          ? t("singleDay")
                          : t("multiDay", { days })}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${categoryBadgeClass(item.category)}`}
                        >
                          {t(`categories.${item.category}`)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="inline-flex items-center whitespace-nowrap rounded-md border border-stone-300 bg-white px-3 py-1 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100"
                          >
                            {tAcad("edit")}
                          </button>
                          <button
                            type="button"
                            onClick={() => openDeleteModal(item)}
                            className="inline-flex items-center whitespace-nowrap rounded-md border border-red-200 bg-red-50 px-3 py-1 text-xs font-medium text-red-700 transition-colors hover:bg-red-100"
                          >
                            {t("deleteButton")}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Holiday Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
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
              <div>
                <label
                  htmlFor="holiday-name-kh"
                  className="block text-sm font-medium text-stone-700"
                >
                  {t("fields.nameKh")}
                </label>
                <input
                  id="holiday-name-kh"
                  type="text"
                  value={nameKh}
                  onChange={(e) => setNameKh(e.target.value)}
                  placeholder={t("fields.nameKhPlaceholder")}
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                />
                {fieldErrors.name_kh && (
                  <p className="mt-1 text-xs text-red-600">
                    {fieldErrors.name_kh}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="holiday-name-en"
                  className="block text-sm font-medium text-stone-700"
                >
                  {t("fields.nameEn")}
                </label>
                <input
                  id="holiday-name-en"
                  type="text"
                  value={nameEn}
                  onChange={(e) => setNameEn(e.target.value)}
                  placeholder={t("fields.nameEnPlaceholder")}
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                />
                {fieldErrors.name_en && (
                  <p className="mt-1 text-xs text-red-600">
                    {fieldErrors.name_en}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="holiday-start-date"
                    className="block text-sm font-medium text-stone-700"
                  >
                    {t("fields.startDate")}
                  </label>
                  <input
                    id="holiday-start-date"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                  />
                  {fieldErrors.start_date && (
                    <p className="mt-1 text-xs text-red-600">
                      {fieldErrors.start_date}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="holiday-end-date"
                    className="block text-sm font-medium text-stone-700"
                  >
                    {t("fields.endDate")}
                  </label>
                  <input
                    id="holiday-end-date"
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                  />
                  {fieldErrors.end_date && (
                    <p className="mt-1 text-xs text-red-600">
                      {fieldErrors.end_date}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="holiday-category"
                  className="block text-sm font-medium text-stone-700"
                >
                  {t("fields.category")}
                </label>
                <select
                  id="holiday-category"
                  value={category}
                  onChange={(e) =>
                    setCategory(e.target.value as HolidayCategory)
                  }
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
                >
                  <option value="BUDDHIST">{t("categories.BUDDHIST")}</option>
                  <option value="NATIONAL">{t("categories.NATIONAL")}</option>
                  <option value="INTERNATIONAL">
                    {t("categories.INTERNATIONAL")}
                  </option>
                </select>
                {fieldErrors.category && (
                  <p className="mt-1 text-xs text-red-600">
                    {fieldErrors.category}
                  </p>
                )}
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

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-stone-900">
              {t("deleteModal.title")}
            </h2>
            <p className="mt-2 text-sm text-stone-600">
              {t("deleteModal.description", {
                name: localizedHolidayName(deleteTarget).primary,
                dates: formatDateRange(
                  deleteTarget.start_date,
                  deleteTarget.end_date,
                ),
              })}
            </p>

            {deleteError && (
              <div
                role="alert"
                className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
              >
                {deleteError}
              </div>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100"
              >
                {t("deleteModal.cancel")}
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60"
              >
                {deleting
                  ? t("deleteModal.confirming")
                  : t("deleteModal.confirm")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
