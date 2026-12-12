"use client";

import { useEffect, useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { AuditLogItem } from "@/lib/api-client";

interface AuditDiffDrawerProps {
  entry: AuditLogItem | null;
  onClose: () => void;
}

const KNOWN_ACTIONS = new Set([
  "USER_CREATED",
  "USER_UPDATED",
  "USER_DEACTIVATED",
  "PASSWORD_CHANGED",
  "STUDENT_CREATED",
  "STUDENT_UPDATED",
  "ENROLLMENT_CREATED",
  "ENROLLMENT_UPDATED",
  "GRADE_DRAFT_SAVED",
  "GRADE_SUBMITTED",
  "GRADE_RETURNED",
  "GRADE_LOCKED",
  "GRADE_OVERRIDDEN",
  "CSV_IMPORT_COMMITTED",
]);

const KNOWN_ENTITY_TYPES = new Set([
  "user",
  "student",
  "enrollment",
  "section",
  "grade",
  "csv_import_job",
]);

const KNOWN_ROLES = new Set(["ADMIN", "INSTRUCTOR", "STUDENT"]);

export function formatAuditTimestamp(iso: string, locale: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return new Intl.DateTimeFormat(locale === "km" ? "km-KH" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "Asia/Phnom_Penh",
  }).format(dt);
}

export function actionBadgeClass(action: string): string {
  switch (action) {
    case "GRADE_OVERRIDDEN":
      return "border border-rose-200 bg-rose-100 text-rose-800";
    case "GRADE_LOCKED":
      return "border border-emerald-200 bg-emerald-100 text-emerald-800";
    case "GRADE_SUBMITTED":
    case "GRADE_RETURNED":
    case "GRADE_DRAFT_SAVED":
      return "border border-sky-200 bg-sky-100 text-sky-800";
    case "CSV_IMPORT_COMMITTED":
      return "border border-indigo-200 bg-indigo-100 text-indigo-800";
    case "USER_DEACTIVATED":
      return "border border-amber-300 bg-amber-100 text-amber-950";
    default:
      return "border border-stone-200 bg-stone-100 text-stone-800";
  }
}

function formatCellValue(value: unknown): string {
  if (value === undefined) return "—";
  if (value === null) return "null";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value);
}

interface DiffRow {
  field: string;
  beforeVal: unknown;
  afterVal: unknown;
  changed: boolean;
}

export function AuditDiffDrawer({ entry, onClose }: AuditDiffDrawerProps) {
  const locale = useLocale();
  const t = useTranslations("adminAuditLogs");
  const tRoles = useTranslations("roles");

  useEffect(() => {
    if (!entry) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [entry, onClose]);

  const diffRows = useMemo<DiffRow[]>(() => {
    if (!entry) return [];
    const beforeObj =
      entry.before_data && typeof entry.before_data === "object"
        ? entry.before_data
        : null;
    const afterObj =
      entry.after_data && typeof entry.after_data === "object"
        ? entry.after_data
        : null;

    const keys = new Set<string>([
      ...(beforeObj ? Object.keys(beforeObj) : []),
      ...(afterObj ? Object.keys(afterObj) : []),
    ]);

    const rows: DiffRow[] = [...keys].sort().map((field) => {
      const beforeVal = beforeObj ? beforeObj[field] : undefined;
      const afterVal = afterObj ? afterObj[field] : undefined;
      const changed =
        JSON.stringify(beforeVal) !== JSON.stringify(afterVal);
      return { field, beforeVal, afterVal, changed };
    });

    // Show changed fields first while keeping alphabetical order within groups
    return rows.sort((a, b) => {
      if (a.changed !== b.changed) return a.changed ? -1 : 1;
      return a.field.localeCompare(b.field);
    });
  }, [entry]);

  if (!entry) return null;

  const changedCount = diffRows.filter((row) => row.changed).length;
  const actorName = entry.actor
    ? locale === "km"
      ? entry.actor.full_name_kh || entry.actor.full_name_en
      : entry.actor.full_name_en || entry.actor.full_name_kh
    : t("systemActor");
  const roleLabel = KNOWN_ROLES.has(entry.actor_role)
    ? tRoles(entry.actor_role)
    : entry.actor_role;
  const actionLabel = KNOWN_ACTIONS.has(entry.action)
    ? t(`actions.${entry.action}`)
    : entry.action;
  const entityKey = entry.entity_type.toLowerCase();
  const entityLabel = KNOWN_ENTITY_TYPES.has(entityKey)
    ? t(`entityTypes.${entityKey}`)
    : entry.entity_type;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("drawer.title")}
      className="fixed inset-0 z-50 flex justify-end bg-stone-950/50"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-stone-200 px-6 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-stone-900">
                {t("drawer.title")}
              </h2>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${actionBadgeClass(entry.action)}`}
              >
                {actionLabel}
              </span>
            </div>
            <p className="mt-1 font-mono text-xs text-stone-500">{entry.id}</p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100"
          >
            {t("drawer.close")}
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* Metadata Grid */}
          <dl className="grid grid-cols-1 gap-3 rounded-xl border border-stone-200 bg-stone-50/80 p-4 text-xs sm:grid-cols-2">
            <div>
              <dt className="font-medium text-stone-500">
                {t("drawer.timestampLabel")}
              </dt>
              <dd className="mt-0.5 font-semibold text-stone-900">
                {formatAuditTimestamp(entry.created_at, locale)}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-stone-500">
                {t("drawer.actorLabel")}
              </dt>
              <dd className="mt-0.5 font-semibold text-stone-900">
                {actorName}
                {entry.actor?.email && (
                  <span className="block font-normal text-stone-500">
                    {entry.actor.email}
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-stone-500">
                {t("drawer.actorRoleLabel")}
              </dt>
              <dd className="mt-0.5 font-semibold text-stone-900">
                {roleLabel}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-stone-500">
                {t("drawer.ipAddressLabel")}
              </dt>
              <dd className="mt-0.5 font-mono text-stone-800">
                {entry.ip_address || t("drawer.notRecorded")}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-stone-500">
                {t("drawer.entityTypeLabel")}
              </dt>
              <dd className="mt-0.5 font-semibold text-stone-900">
                {entityLabel}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-stone-500">
                {t("drawer.entityIdLabel")}
              </dt>
              <dd className="mt-0.5 break-all font-mono text-stone-800">
                {entry.entity_id || t("drawer.notRecorded")}
              </dd>
            </div>
          </dl>

          {/* Reason / Note */}
          <div
            className={`rounded-xl border px-4 py-3 ${
              entry.reason
                ? "border-amber-200 bg-amber-50/80"
                : "border-stone-200 bg-stone-50/60"
            }`}
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-600">
              {t("drawer.reasonLabel")}
            </p>
            <p className="mt-1 text-sm text-stone-900">
              {entry.reason ? entry.reason : t("drawer.noReasonProvided")}
            </p>
          </div>

          {/* Field-Level Diff Table */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-stone-900">
                {t("drawer.diffHeading")}
              </h3>
              <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                {t("drawer.changedFieldsLabel", { count: changedCount })}
              </span>
            </div>

            {diffRows.length === 0 ? (
              <p className="rounded-xl border border-dashed border-stone-200 bg-stone-50 px-4 py-5 text-center text-xs text-stone-500">
                {t("drawer.noFieldChanges")}
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-stone-200">
                <table className="min-w-full divide-y divide-stone-200 text-xs">
                  <thead>
                    <tr className="bg-stone-50 text-left font-semibold uppercase tracking-wide text-stone-600">
                      <th className="px-3 py-2">{t("drawer.fieldColumn")}</th>
                      <th className="px-3 py-2">{t("drawer.beforeLabel")}</th>
                      <th className="px-3 py-2">{t("drawer.afterLabel")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {diffRows.map((row) => (
                      <tr
                        key={row.field}
                        className={row.changed ? "bg-amber-50/40" : "bg-white"}
                      >
                        <td className="px-3 py-2 font-mono font-semibold text-stone-800">
                          {row.field}
                        </td>
                        <td
                          className={`break-words [overflow-wrap:anywhere] px-3 py-2 font-mono ${
                            row.changed && row.beforeVal !== undefined
                              ? "bg-rose-50/80 text-rose-900"
                              : "text-stone-600"
                          }`}
                        >
                          {formatCellValue(row.beforeVal)}
                        </td>
                        <td
                          className={`break-words [overflow-wrap:anywhere] px-3 py-2 font-mono ${
                            row.changed && row.afterVal !== undefined
                              ? "bg-emerald-50/80 font-semibold text-emerald-900"
                              : "text-stone-600"
                          }`}
                        >
                          {formatCellValue(row.afterVal)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Raw JSON Snapshots Side-by-Side */}
          <section className="space-y-2.5">
            <h3 className="text-sm font-bold text-stone-900">
              {t("drawer.rawJsonHeading")}
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
                <p className="text-xs font-semibold text-stone-700">
                  {t("drawer.beforeLabel")}
                </p>
                {entry.before_data ? (
                  <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-white p-2.5 font-mono text-[11px] leading-relaxed text-stone-800">
                    {JSON.stringify(entry.before_data, null, 2)}
                  </pre>
                ) : (
                  <p className="mt-2 text-xs text-stone-500">
                    {t("drawer.noBeforeData")}
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
                <p className="text-xs font-semibold text-stone-700">
                  {t("drawer.afterLabel")}
                </p>
                {entry.after_data ? (
                  <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-white p-2.5 font-mono text-[11px] leading-relaxed text-stone-800">
                    {JSON.stringify(entry.after_data, null, 2)}
                  </pre>
                ) : (
                  <p className="mt-2 text-xs text-stone-500">
                    {t("drawer.noAfterData")}
                  </p>
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
