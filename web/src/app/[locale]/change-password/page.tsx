"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { z } from "zod";
import { changePassword, type UserRole } from "@/lib/api-client";

function getRoleHomePath(role: UserRole): string {
  switch (role) {
    case "ADMIN":
      return "/admin";
    case "INSTRUCTOR":
      return "/instructor";
    case "STUDENT":
      return "/student";
  }
}

export default function ChangePasswordPage() {
  const locale = useLocale();
  const router = useRouter();
  const tAuth = useTranslations("auth");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const schema = z
    .object({
      currentPassword: z.string().min(1, tAuth("validation.passwordRequired")),
      newPassword: z.string().min(8, tAuth("validation.passwordMin")),
      confirmPassword: z.string().min(1, tAuth("validation.passwordRequired")),
    })
    .refine((data) => data.newPassword !== data.currentPassword, {
      path: ["newPassword"],
      message: tAuth("validation.passwordMustDiffer"),
    })
    .refine((data) => data.newPassword === data.confirmPassword, {
      path: ["confirmPassword"],
      message: tAuth("validation.passwordsMustMatch"),
    });

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const parsed = schema.safeParse({
      currentPassword,
      newPassword,
      confirmPassword,
    });
    if (!parsed.success) {
      const nextErrors: {
        currentPassword?: string;
        newPassword?: string;
        confirmPassword?: string;
      } = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "currentPassword" && !nextErrors.currentPassword) {
          nextErrors.currentPassword = issue.message;
        } else if (key === "newPassword" && !nextErrors.newPassword) {
          nextErrors.newPassword = issue.message;
        } else if (key === "confirmPassword" && !nextErrors.confirmPassword) {
          nextErrors.confirmPassword = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      const result = await changePassword({
        current_password: parsed.data.currentPassword,
        new_password: parsed.data.newPassword,
      });

      if (result.status === 401) {
        router.push(`/${locale}/login`);
        router.refresh();
        return;
      }

      if (!result.ok || !("user" in result.data)) {
        setFormError(
          result.status === 400
            ? tAuth("wrongCurrentPassword")
            : tAuth("networkError"),
        );
        return;
      }

      const { user } = result.data;
      const targetLocale = user.preferred_locale || locale;
      router.push(`/${targetLocale}${getRoleHomePath(user.role)}`);
      router.refresh();
    } catch {
      setFormError(tAuth("networkError"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-md">
      <section className="rounded-2xl border border-amber-200/80 bg-white p-6 shadow-xs sm:p-8">
        <div className="mb-6 space-y-1.5">
          <h1 className="text-xl font-bold text-stone-900 sm:text-2xl">
            {tAuth("changePasswordTitle")}
          </h1>
          <p className="text-sm text-stone-600">
            {tAuth("changePasswordSubtitle")}
          </p>
        </div>

        <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-950">
          {tAuth("changePasswordForcedNotice")}
        </div>

        {formError ? (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {formError}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label
              htmlFor="current-password"
              className="mb-1.5 block text-sm font-medium text-stone-800"
            >
              {tAuth("currentPasswordLabel")}
            </label>
            <input
              id="current-password"
              name="current_password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              aria-invalid={Boolean(fieldErrors.currentPassword)}
              className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-amber-700 focus:ring-2 focus:ring-amber-200 focus:outline-none"
            />
            {fieldErrors.currentPassword ? (
              <p className="mt-1 text-xs text-red-700">
                {fieldErrors.currentPassword}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="new-password"
              className="mb-1.5 block text-sm font-medium text-stone-800"
            >
              {tAuth("newPasswordLabel")}
            </label>
            <input
              id="new-password"
              name="new_password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              aria-invalid={Boolean(fieldErrors.newPassword)}
              className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-amber-700 focus:ring-2 focus:ring-amber-200 focus:outline-none"
            />
            {fieldErrors.newPassword ? (
              <p className="mt-1 text-xs text-red-700">
                {fieldErrors.newPassword}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="confirm-password"
              className="mb-1.5 block text-sm font-medium text-stone-800"
            >
              {tAuth("confirmPasswordLabel")}
            </label>
            <input
              id="confirm-password"
              name="confirm_password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              aria-invalid={Boolean(fieldErrors.confirmPassword)}
              className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-amber-700 focus:ring-2 focus:ring-amber-200 focus:outline-none"
            />
            {fieldErrors.confirmPassword ? (
              <p className="mt-1 text-xs text-red-700">
                {fieldErrors.confirmPassword}
              </p>
            ) : null}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-amber-800 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-amber-900 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting
              ? tAuth("updatingPassword")
              : tAuth("updatePasswordButton")}
          </button>
        </form>
      </section>
    </div>
  );
}
