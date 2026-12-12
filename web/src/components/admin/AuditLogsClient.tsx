"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  AuditDiffDrawer,
  actionBadgeClass,
  formatAuditTimestamp,
} from "@/components/admin/AuditDiffDrawer";
import {
  listAuditLogs,
  type AuditLogItem,
  type AuditLogListResponse,
  type ListAuditLogsFilters,
} from "@/lib/api-client";

interface AuditLogsClientProps {
  initialData: AuditLogListResponse;
  initialError?: string | null;
}

const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;

const AUDIT_ACTIONS = [
  "GRADE_OVERRIDDEN",
  "GRADE_LOCKED",
  "GRADE_SUBMITTED",
  "GRADE_RETURNED",
  "GRADE_DRAFT_SAVED",
  "CSV_IMPORT_COMMITTED",
  "STUDENT_CREATED",
  "STUDENT_UPDATED",
  "ENROLLMENT_CREATED",
  "ENROLLMENT_UPDATED",
  "USER_CREATED",
  "USER_UPDATED",
  "USER_DEACTIVATED",
  "PASSWORD_CHANGED",
] as const;

const AUDIT_ACTION_SET = new Set<string>(AUDIT_ACTIONS);

const AUDIT_ENTITY_TYPES = [
  "grade",
  "section",
  "student",
  "enrollment",
  "csv_import_job",
  "user",
] as const;

const AUDIT_ENTITY_TYPE_SET = new Set<string>(AUDIT_ENTITY_TYPES);

const KNOWN_ROLES = new Set(["ADMIN", "INSTRUCTOR", "STUDENT"]);

export function AuditLogsClient({
  initialData,
  initialError = null,
}: AuditLogsClientProps) {
  const locale = useLocale();
  const router = useRouter();
  const t = useTranslations("adminAuditLogs");
  const tRoles = useTranslations("roles");

  const [items, setItems] = useState<AuditLogItem[]>(initialData.items);
  const [total, setTotal] = useState(initialData.total);
  const [page, setPage] = useState(initialData.page);
  const [pageSize, setPageSize] = useState<number>(
    initialData.page_size || 25,
  );
  const [totalPages, setTotalPages] = useState(initialData.total_pages);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [entityTypeFilter, setEntityTypeFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [studentIdInput, setStudentIdInput] = useState("");
  const [debouncedStudentId, setDebouncedStudentId] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [selectedEntry, setSelectedEntry] = useState<AuditLogItem | null>(null);

  const isFirstRender = useRef(true);
  const requestSeq = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQ(searchInput.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedStudentId(studentIdInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [studentIdInput]);

  const hasActiveFilters = Boolean(
    searchInput.trim() ||
      actionFilter ||
      entityTypeFilter ||
      dateFrom ||
      dateTo ||
      studentIdInput.trim(),
  );

  const fetchLogs = useCallback(
    async (nextPage: number, nextPageSize: number) => {
      if (dateFrom && dateTo && dateTo < dateFrom) {
        setError(t("invalidDateRange"));
        return;
      }

      const seq = ++requestSeq.current;
      setLoading(true);
      setError(null);

      const filters: ListAuditLogsFilters = {
        page: nextPage,
        page_size: nextPageSize,
      };
      if (debouncedQ) filters.q = debouncedQ;
      if (actionFilter) filters.action = actionFilter;
      if (entityTypeFilter) filters.entity_type = entityTypeFilter;
      if (dateFrom) filters.from = dateFrom;
      if (dateTo) filters.to = dateTo;
      if (debouncedStudentId) filters.student_id = debouncedStudentId;

      try {
        const res = await listAuditLogs(filters);
        if (seq !== requestSeq.current) return;

        if (res.status === 401) {
          router.push(`/${locale}/login`);
          router.refresh();
          return;
        }
        if (!res.ok || !("items" in res.data)) {
          if (
            "error" in res.data &&
            res.data.error === "invalid_date_range"
          ) {
            setError(t("invalidDateRange"));
          } else if ("message" in res.data && res.data.message) {
            setError(res.data.message);
          } else {
            setError(t("loadError"));
          }
          return;
        }

        setItems(res.data.items);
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
      actionFilter,
      entityTypeFilter,
      dateFrom,
      dateTo,
      debouncedStudentId,
      locale,
      router,
      t,
    ],
  );

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    void fetchLogs(1, pageSize);
  }, [fetchLogs, pageSize]);

  function handleResetFilters() {
    setSearchInput("");
    setDebouncedQ("");
    setActionFilter("");
    setEntityTypeFilter("");
    setDateFrom("");
    setDateTo("");
    setStudentIdInput("");
    setDebouncedStudentId("");
    setError(null);
  }

  function handlePageChange(nextPage: number) {
    if (nextPage < 1 || (totalPages > 0 && nextPage > totalPages)) return;
    void fetchLogs(nextPage, pageSize);
  }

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
          <span className="inline-flex items-center rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-xs font-medium text-stone-600">
            {t("phnomPenhTz")}
          </span>
        </div>

        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs font-medium text-amber-950">
          {t("immutableNotice")}
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        {/* Filter Bar */}
        <div className="mt-5 space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t("filters.searchPlaceholder")}
              className="min-w-[240px] flex-1 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-700 focus:outline-none"
            />
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="rounded-lg border border-stone-300 px-3.5 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100"
              >
                {t("filters.reset")}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            <select
              aria-label={t("columns.action")}
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus:border-amber-700 focus:outline-none"
            >
              <option value="">{t("filters.allActions")}</option>
              {AUDIT_ACTIONS.map((act) => (
                <option key={act} value={act}>
                  {t(`actions.${act}`)} ({act})
                </option>
              ))}
            </select>

            <select
              aria-label={t("columns.entity")}
              value={entityTypeFilter}
              onChange={(e) => setEntityTypeFilter(e.target.value)}
              className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus:border-amber-700 focus:outline-none"
            >
              <option value="">{t("filters.allEntityTypes")}</option>
              {AUDIT_ENTITY_TYPES.map((ent) => (
                <option key={ent} value={ent}>
                  {t(`entityTypes.${ent}`)}
                </option>
              ))}
            </select>

            <input
              type="date"
              aria-label={t("filters.dateFrom")}
              title={t("filters.dateFrom")}
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus:border-amber-700 focus:outline-none"
            />

            <input
              type="date"
              aria-label={t("filters.dateTo")}
              title={t("filters.dateTo")}
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus:border-amber-700 focus:outline-none"
            />

            <input
              type="text"
              value={studentIdInput}
              onChange={(e) => setStudentIdInput(e.target.value)}
              placeholder={t("filters.studentIdPlaceholder")}
              className="rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-xs text-stone-900 placeholder:font-sans placeholder:text-stone-400 focus:border-amber-700 focus:outline-none"
            />
          </div>
        </div>

        {/* Audit Table */}
        <div
          className={`mt-5 overflow-x-auto transition-opacity ${
            loading ? "opacity-60" : "opacity-100"
          }`}
        >
          <table className="min-w-full divide-y divide-stone-200 text-sm">
            <thead>
              <tr className="bg-stone-50 text-left text-xs font-semibold uppercase tracking-wide text-stone-600">
                <th className="px-4 py-3">{t("columns.timestamp")}</th>
                <th className="px-4 py-3">{t("columns.actor")}</th>
                <th className="px-4 py-3">{t("columns.action")}</th>
                <th className="px-4 py-3">{t("columns.entity")}</th>
                <th className="px-4 py-3">{t("columns.reason")}</th>
                <th className="px-4 py-3 text-right">{t("columns.details")}</th>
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
                items.map((entry) => {
                  const actorName = entry.actor
                    ? locale === "km"
                      ? entry.actor.full_name_kh || entry.actor.full_name_en
                      : entry.actor.full_name_en || entry.actor.full_name_kh
                    : t("systemActor");
                  const roleLabel = KNOWN_ROLES.has(entry.actor_role)
                    ? tRoles(entry.actor_role)
                    : entry.actor_role;
                  const actionLabel = AUDIT_ACTION_SET.has(entry.action)
                    ? t(`actions.${entry.action}`)
                    : entry.action;
                  const entityKey = entry.entity_type.toLowerCase();
                  const entityLabel = AUDIT_ENTITY_TYPE_SET.has(entityKey)
                    ? t(`entityTypes.${entityKey}`)
                    : entry.entity_type;

                  return (
                    <tr key={entry.id} className="hover:bg-stone-50/70">
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-stone-700">
                        {formatAuditTimestamp(entry.created_at, locale)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-stone-900">
                          {actorName}
                        </div>
                        <div className="text-xs text-stone-500">
                          {roleLabel}
                          {entry.actor?.email ? ` · ${entry.actor.email}` : ""}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${actionBadgeClass(entry.action)}`}
                        >
                          {actionLabel}
                        </span>
                        <div className="mt-0.5 font-mono text-[11px] text-stone-400">
                          {entry.action}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className="font-medium text-stone-900">
                          {entityLabel}
                        </div>
                        {entry.entity_id && (
                          <div className="font-mono text-[11px] text-stone-500">
                            {entry.entity_id.slice(0, 8)}…
                          </div>
                        )}
                      </td>
                      <td className="max-w-xs px-4 py-3 text-xs text-stone-700">
                        {entry.reason ? (
                          <span className="line-clamp-2">{entry.reason}</span>
                        ) : (
                          <span className="text-stone-400">
                            {t("noReason")}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedEntry(entry)}
                          className="inline-flex items-center whitespace-nowrap rounded-md border border-stone-300 bg-white px-3 py-1 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100"
                        >
                          {t("viewDiff")}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-stone-100 pt-4 text-xs text-stone-600">
          <div>
            {t("showingSummary", { from: fromIdx, to: toIdx, total })}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2">
              <span>{t("rowsPerPage")}</span>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="rounded-md border border-stone-300 bg-white px-2 py-1 text-xs text-stone-800 focus:border-amber-700 focus:outline-none"
              >
                {PAGE_SIZE_OPTIONS.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={loading || page <= 1}
                onClick={() => handlePageChange(page - 1)}
                className="rounded-md border border-stone-300 px-3 py-1 font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-50"
              >
                {t("previousPage")}
              </button>
              <span className="font-medium text-stone-700">
                {t("pageOf", {
                  page: totalPages === 0 ? 0 : page,
                  totalPages,
                })}
              </span>
              <button
                type="button"
                disabled={loading || totalPages === 0 || page >= totalPages}
                onClick={() => handlePageChange(page + 1)}
                className="rounded-md border border-stone-300 px-3 py-1 font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-50"
              >
                {t("nextPage")}
              </button>
            </div>
          </div>
        </div>
      </div>

      <AuditDiffDrawer
        entry={selectedEntry}
        onClose={() => setSelectedEntry(null)}
      />
    </div>
  );
}
