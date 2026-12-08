"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { z } from "zod";
import { login, type UserRole } from "@/lib/api-client";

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

export default function LoginPage() {
  const locale = useLocale();
  const router = useRouter();
  const tAuth = useTranslations("auth");
  const tUniversity = useTranslations("university");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    password?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loginSchema = z.object({
    email: z.string().trim().email(tAuth("validation.emailInvalid")),
    password: z.string().min(1, tAuth("validation.passwordRequired")),
  });

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const nextErrors: { email?: string; password?: string } = {};
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === "email" && !nextErrors.email) {
          nextErrors.email = issue.message;
        }
        if (issue.path[0] === "password" && !nextErrors.password) {
          nextErrors.password = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      const result = await login({
        email: parsed.data.email,
        password: parsed.data.password,
      });

      if (!result.ok || !("user" in result.data)) {
        setFormError(tAuth("invalidCredentials"));
        return;
      }

      const { user } = result.data;
      const targetLocale = user.preferred_locale || locale;
      const destination = user.must_change_password
        ? `/${targetLocale}/change-password`
        : `/${targetLocale}${getRoleHomePath(user.role)}`;

      router.push(destination);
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
        <div className="mb-6 space-y-1.5 text-center">
          <div
            aria-hidden="true"
            className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-amber-800 text-base font-bold tracking-wide text-amber-50 shadow-xs"
          >
            SBU
          </div>
          <p className="text-xs font-semibold tracking-wider text-amber-800 uppercase">
            {tUniversity("campusSubtitle")}
          </p>
          <h1 className="text-xl font-bold text-stone-900 sm:text-2xl">
            {tAuth("loginTitle")}
          </h1>
          <p className="text-sm text-stone-600">{tAuth("loginSubtitle")}</p>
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
              htmlFor="login-email"
              className="mb-1.5 block text-sm font-medium text-stone-800"
            >
              {tAuth("emailLabel")}
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={tAuth("emailPlaceholder")}
              aria-invalid={Boolean(fieldErrors.email)}
              className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-700 focus:ring-2 focus:ring-amber-200 focus:outline-none"
            />
            {fieldErrors.email ? (
              <p className="mt-1 text-xs text-red-700">{fieldErrors.email}</p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="mb-1.5 block text-sm font-medium text-stone-800"
            >
              {tAuth("passwordLabel")}
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={tAuth("passwordPlaceholder")}
              aria-invalid={Boolean(fieldErrors.password)}
              className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-700 focus:ring-2 focus:ring-amber-200 focus:outline-none"
            />
            {fieldErrors.password ? (
              <p className="mt-1 text-xs text-red-700">
                {fieldErrors.password}
              </p>
            ) : null}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-amber-800 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-amber-900 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? tAuth("signingIn") : tAuth("signInButton")}
          </button>
        </form>

        <div className="mt-6 border-t border-stone-200 pt-4 text-center">
          <Link
            href={`/${locale}`}
            className="text-xs font-medium text-amber-800 hover:underline"
          >
            {tAuth("backToPortal")}
          </Link>
        </div>
      </section>
    </div>
  );
}
