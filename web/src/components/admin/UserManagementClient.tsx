"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { z } from "zod";
import {
  createUser,
  updateUser,
  type LocaleCode,
  type User,
  type UserRole,
} from "@/lib/api-client";

interface UserManagementClientProps {
  initialUsers: User[];
  currentUserId: string;
  initialError?: string | null;
}

type RoleFilter = "ALL" | UserRole;
type StatusFilter = "ALL" | "ACTIVE" | "INACTIVE";

function roleBadgeClass(role: UserRole): string {
  switch (role) {
    case "ADMIN":
      return "bg-amber-100 text-amber-900 ring-1 ring-amber-200";
    case "INSTRUCTOR":
      return "bg-sky-100 text-sky-900 ring-1 ring-sky-200";
    case "STUDENT":
      return "bg-emerald-100 text-emerald-900 ring-1 ring-emerald-200";
  }
}

export function UserManagementClient({
  initialUsers,
  currentUserId,
  initialError = null,
}: UserManagementClientProps) {
  const locale = useLocale();
  const router = useRouter();
  const t = useTranslations("adminUsers");
  const tRoles = useTranslations("roles");
  const tAuth = useTranslations("auth");

  const [users, setUsers] = useState<User[]>(initialUsers);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("ALL");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [bannerError, setBannerError] = useState<string | null>(initialError);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<UserRole>("INSTRUCTOR");
  const [fullNameKh, setFullNameKh] = useState("");
  const [fullNameEn, setFullNameEn] = useState("");
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [preferredLocale, setPreferredLocale] = useState<LocaleCode>("km");
  const [modalError, setModalError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [creating, setCreating] = useState(false);

  const createSchema = z.object({
    email: z.string().trim().email(tAuth("validation.emailInvalid")),
    role: z.enum(["ADMIN", "INSTRUCTOR", "STUDENT"]),
    full_name_kh: z.string().trim().min(1, tAuth("validation.required")),
    full_name_en: z.string().trim().min(1, tAuth("validation.required")),
    temporary_password: z.string().min(8, tAuth("validation.passwordMin")),
    preferred_locale: z.enum(["en", "km"]),
  });

  const filteredUsers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "ALL" && u.role !== roleFilter) {
        return false;
      }
      if (statusFilter === "ACTIVE" && !u.is_active) {
        return false;
      }
      if (statusFilter === "INACTIVE" && u.is_active) {
        return false;
      }
      if (query) {
        return (
          u.email.toLowerCase().includes(query) ||
          u.full_name_kh.toLowerCase().includes(query) ||
          u.full_name_en.toLowerCase().includes(query)
        );
      }
      return true;
    });
  }, [users, search, roleFilter, statusFilter]);

  function openModal() {
    setEmail("");
    setRole("INSTRUCTOR");
    setFullNameKh("");
    setFullNameEn("");
    setTemporaryPassword("");
    setPreferredLocale("km");
    setFieldErrors({});
    setModalError(null);
    setModalOpen(true);
  }

  async function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setModalError(null);

    const parsed = createSchema.safeParse({
      email,
      role,
      full_name_kh: fullNameKh,
      full_name_en: fullNameEn,
      temporary_password: temporaryPassword,
      preferred_locale: preferredLocale,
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
    setCreating(true);

    try {
      const result = await createUser(parsed.data);
      if (result.status === 401) {
        router.push(`/${locale}/login`);
        router.refresh();
        return;
      }
      if (result.status === 409) {
        setModalError(t("duplicateEmailError"));
        return;
      }
      if (!result.ok || !("user" in result.data)) {
        setModalError(t("saveError"));
        return;
      }

      const createdUser = result.data.user;
      setUsers((prev) => [createdUser, ...prev]);
      setModalOpen(false);
    } catch {
      setModalError(t("saveError"));
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleActive(target: User) {
    if (target.id === currentUserId) {
      setBannerError(t("selfDeactivateError"));
      return;
    }

    const confirmMessage = target.is_active
      ? t("confirmDeactivate")
      : t("confirmReactivate");
    if (!window.confirm(confirmMessage)) {
      return;
    }

    setBannerError(null);
    setBusyUserId(target.id);

    try {
      const result = await updateUser(target.id, {
        is_active: !target.is_active,
      });

      if (result.status === 401) {
        router.push(`/${locale}/login`);
        router.refresh();
        return;
      }

      if (!result.ok || !("user" in result.data)) {
        setBannerError(
          result.status === 400 ? t("selfDeactivateError") : t("saveError"),
        );
        return;
      }

      const updatedUser = result.data.user;
      setUsers((prev) =>
        prev.map((u) => (u.id === updatedUser.id ? updatedUser : u)),
      );
    } catch {
      setBannerError(t("saveError"));
    } finally {
      setBusyUserId(null);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-amber-200/80 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-stone-900">{t("title")}</h1>
            <p className="mt-1 text-sm text-stone-600">{t("subtitle")}</p>
          </div>
          <button
            type="button"
            onClick={openModal}
            className="rounded-xl bg-amber-800 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-amber-900"
          >
            {t("createButton")}
          </button>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("searchPlaceholder")}
            className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-700 focus:ring-2 focus:ring-amber-200 focus:outline-none"
          />

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as RoleFilter)}
            className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 focus:border-amber-700 focus:ring-2 focus:ring-amber-200 focus:outline-none"
          >
            <option value="ALL">{t("allRoles")}</option>
            <option value="ADMIN">{tRoles("ADMIN")}</option>
            <option value="INSTRUCTOR">{tRoles("INSTRUCTOR")}</option>
            <option value="STUDENT">{tRoles("STUDENT")}</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 focus:border-amber-700 focus:ring-2 focus:ring-amber-200 focus:outline-none"
          >
            <option value="ALL">{t("allStatuses")}</option>
            <option value="ACTIVE">{t("active")}</option>
            <option value="INACTIVE">{t("inactive")}</option>
          </select>
        </div>

        {bannerError ? (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {bannerError}
          </div>
        ) : null}

        <div className="mt-6 overflow-x-auto">
          <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
            <thead>
              <tr className="bg-stone-50 text-xs font-semibold tracking-wider text-stone-600 uppercase">
                <th className="px-4 py-3">{t("columns.name")}</th>
                <th className="px-4 py-3">{t("columns.email")}</th>
                <th className="px-4 py-3">{t("columns.role")}</th>
                <th className="px-4 py-3">{t("columns.status")}</th>
                <th className="px-4 py-3 text-right">{t("columns.actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200 bg-white">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-8 text-center text-sm text-stone-500"
                  >
                    {t("emptyState")}
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => {
                  const primaryName =
                    locale === "km"
                      ? u.full_name_kh || u.full_name_en
                      : u.full_name_en || u.full_name_kh;
                  const secondaryName =
                    locale === "km" ? u.full_name_en : u.full_name_kh;
                  const isSelf = u.id === currentUserId;
                  const isBusy = busyUserId === u.id;

                  return (
                    <tr key={u.id} className="hover:bg-stone-50/60">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-stone-900">
                          {primaryName}
                        </p>
                        {secondaryName ? (
                          <p className="text-xs text-stone-500">
                            {secondaryName}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-stone-700">
                        {u.email}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${roleBadgeClass(u.role)}`}
                        >
                          {tRoles(u.role)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              u.is_active
                                ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                                : "bg-stone-200 text-stone-700"
                            }`}
                          >
                            {u.is_active ? t("active") : t("inactive")}
                          </span>
                          {u.must_change_password ? (
                            <span className="inline-flex rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800 ring-1 ring-amber-200">
                              {t("mustChangePassword")}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={isSelf || isBusy}
                          onClick={() => handleToggleActive(u)}
                          className={`inline-flex items-center whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                            u.is_active
                              ? "border border-red-200 bg-red-50 text-red-800 hover:bg-red-100"
                              : "border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                          }`}
                        >
                          {u.is_active ? t("deactivate") : t("reactivate")}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {modalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-user-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4"
        >
          <div className="w-full max-w-lg rounded-2xl border border-stone-200 bg-white p-6 shadow-xl">
            <h2
              id="create-user-modal-title"
              className="text-lg font-bold text-stone-900"
            >
              {t("modal.title")}
            </h2>

            {modalError ? (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              >
                {modalError}
              </div>
            ) : null}

            <form
              onSubmit={handleCreateSubmit}
              noValidate
              className="mt-4 space-y-4"
            >
              <div>
                <label
                  htmlFor="create-email"
                  className="mb-1 block text-sm font-medium text-stone-800"
                >
                  {t("modal.email")}
                </label>
                <input
                  id="create-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm text-stone-900 focus:border-amber-700 focus:ring-2 focus:ring-amber-200 focus:outline-none"
                />
                {fieldErrors.email ? (
                  <p className="mt-1 text-xs text-red-700">
                    {fieldErrors.email}
                  </p>
                ) : null}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="create-name-kh"
                    className="mb-1 block text-sm font-medium text-stone-800"
                  >
                    {t("modal.fullNameKh")}
                  </label>
                  <input
                    id="create-name-kh"
                    type="text"
                    value={fullNameKh}
                    onChange={(e) => setFullNameKh(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm text-stone-900 focus:border-amber-700 focus:ring-2 focus:ring-amber-200 focus:outline-none"
                  />
                  {fieldErrors.full_name_kh ? (
                    <p className="mt-1 text-xs text-red-700">
                      {fieldErrors.full_name_kh}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label
                    htmlFor="create-name-en"
                    className="mb-1 block text-sm font-medium text-stone-800"
                  >
                    {t("modal.fullNameEn")}
                  </label>
                  <input
                    id="create-name-en"
                    type="text"
                    value={fullNameEn}
                    onChange={(e) => setFullNameEn(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm text-stone-900 focus:border-amber-700 focus:ring-2 focus:ring-amber-200 focus:outline-none"
                  />
                  {fieldErrors.full_name_en ? (
                    <p className="mt-1 text-xs text-red-700">
                      {fieldErrors.full_name_en}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="create-role"
                    className="mb-1 block text-sm font-medium text-stone-800"
                  >
                    {t("modal.role")}
                  </label>
                  <select
                    id="create-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 focus:border-amber-700 focus:ring-2 focus:ring-amber-200 focus:outline-none"
                  >
                    <option value="ADMIN">{tRoles("ADMIN")}</option>
                    <option value="INSTRUCTOR">{tRoles("INSTRUCTOR")}</option>
                    <option value="STUDENT">{tRoles("STUDENT")}</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="create-locale"
                    className="mb-1 block text-sm font-medium text-stone-800"
                  >
                    {t("modal.preferredLocale")}
                  </label>
                  <select
                    id="create-locale"
                    value={preferredLocale}
                    onChange={(e) =>
                      setPreferredLocale(e.target.value as LocaleCode)
                    }
                    className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 focus:border-amber-700 focus:ring-2 focus:ring-amber-200 focus:outline-none"
                  >
                    <option value="km">ខ្មែរ (km)</option>
                    <option value="en">English (en)</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="create-temp-password"
                  className="mb-1 block text-sm font-medium text-stone-800"
                >
                  {t("modal.temporaryPassword")}
                </label>
                <input
                  id="create-temp-password"
                  type="password"
                  autoComplete="new-password"
                  value={temporaryPassword}
                  onChange={(e) => setTemporaryPassword(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm text-stone-900 focus:border-amber-700 focus:ring-2 focus:ring-amber-200 focus:outline-none"
                />
                {fieldErrors.temporary_password ? (
                  <p className="mt-1 text-xs text-red-700">
                    {fieldErrors.temporary_password}
                  </p>
                ) : null}
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  disabled={creating}
                  className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-60"
                >
                  {t("modal.cancel")}
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-xl bg-amber-800 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-900 disabled:opacity-60"
                >
                  {creating ? t("modal.submitting") : t("modal.submit")}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
