"use client";

import { useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
} from "lucide-react";
import { z } from "zod";
import { LanguageToggle } from "@/components/LanguageToggle";
import { ThemeToggle } from "@/components/ThemeToggle";
import { login, type UserRole } from "@/lib/api-client";

export interface AuthPortalViewProps {
  systemStatus?: "ok" | "degraded" | "error" | null;
  campusName?: string | null;
}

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

export function AuthPortalView({
  systemStatus = null,
  campusName = null,
}: AuthPortalViewProps) {
  const locale = useLocale();
  const router = useRouter();
  const tAuth = useTranslations("auth");
  const tPortal = useTranslations("auth.portal");
  const tUniversity = useTranslations("university");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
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

  const features = [
    tPortal("featureGrades"),
    tPortal("featureSchedule"),
    tPortal("featureTranscripts"),
    tPortal("featureSecurity"),
  ];

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-stone-50 text-stone-900 transition-colors dark:bg-[#060913] dark:text-slate-100">
      {/* Light-mode atmospheric SBU backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden dark:hidden"
      >
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 75% 60% at 15% 78%, rgba(245, 158, 11, 0.16) 0%, rgba(254, 243, 199, 0.25) 45%, transparent 72%), radial-gradient(ellipse 70% 60% at 86% 24%, rgba(59, 130, 246, 0.12) 0%, rgba(219, 234, 254, 0.2) 45%, transparent 72%), linear-gradient(150deg, #fafaf9 0%, #fffbeb 48%, #f8fafc 100%)",
          }}
        />
        <div
          className="absolute inset-0 opacity-[0.35]"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(180, 83, 9, 0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(180, 83, 9, 0.08) 1px, transparent 1px)",
            backgroundSize: "56px 56px",
            maskImage:
              "radial-gradient(ellipse 90% 80% at 50% 50%, black 20%, transparent 90%)",
          }}
        />
        <div className="absolute -bottom-44 -left-44 size-[540px] rounded-full border border-amber-500/15 bg-amber-300/10 blur-xs" />
        <div className="absolute -top-32 right-[18%] size-[420px] rounded-full bg-sky-300/15 blur-3xl" />
      </div>

      {/* Dark-mode atmospheric nocturnal backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden overflow-hidden dark:block"
      >
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 80% 60% at 18% 72%, rgba(217, 119, 6, 0.24) 0%, rgba(120, 53, 15, 0.1) 42%, transparent 72%), radial-gradient(ellipse 75% 65% at 84% 28%, rgba(59, 130, 246, 0.22) 0%, rgba(29, 78, 216, 0.08) 45%, transparent 75%), linear-gradient(150deg, #050811 0%, #0b1122 50%, #140f12 100%)",
          }}
        />
        <div
          className="absolute inset-0 opacity-[0.14]"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(148, 163, 184, 0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(148, 163, 184, 0.16) 1px, transparent 1px)",
            backgroundSize: "56px 56px",
            maskImage:
              "radial-gradient(ellipse 90% 80% at 50% 50%, black 20%, transparent 90%)",
          }}
        />
        <div className="absolute -bottom-44 -left-44 size-[540px] rounded-full border border-amber-400/10 bg-amber-500/[0.03] blur-xs" />
        <div className="absolute -top-32 right-[18%] size-[420px] rounded-full bg-blue-500/[0.08] blur-3xl" />
      </div>

      {/* Top Navigation Bar */}
      <header className="relative z-10 w-full border-b border-amber-200/80 bg-white/85 backdrop-blur-md dark:border-white/[0.08] dark:bg-[#070b17]/70">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
          <Link
            href={`/${locale}`}
            className="group flex min-w-0 items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 dark:focus-visible:ring-blue-400"
          >
            <Image
              src="/sbu-crest.svg"
              alt={tUniversity("title")}
              width={40}
              height={40}
              unoptimized
              priority
              className="h-10 w-10 shrink-0 drop-shadow-sm transition-transform group-hover:scale-105"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-stone-900 sm:text-base dark:text-white">
                {tUniversity("title")}
              </p>
              <p className="truncate text-xs font-medium text-amber-900/85 dark:text-slate-300/90">
                {campusName || tUniversity("campusSubtitle")}
              </p>
            </div>
          </Link>

          <div className="flex shrink-0 items-center gap-2.5">
            {systemStatus !== null ? (
              <span
                className={`hidden items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium sm:inline-flex ${
                  systemStatus === "ok"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                    : "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`size-2 rounded-full ${
                    systemStatus === "ok"
                      ? "bg-emerald-500 dark:bg-emerald-400 dark:shadow-[0_0_8px_rgba(52,211,153,0.8)]"
                      : "bg-rose-500 dark:bg-rose-400"
                  }`}
                />
                {systemStatus === "ok"
                  ? tPortal("systemOnline")
                  : tPortal("systemDegraded")}
              </span>
            ) : null}
            <ThemeToggle />
            <LanguageToggle />
          </div>
        </div>
      </header>

      {/* Main Split-Screen Hero + Unified Sign-In Card */}
      <main className="relative z-10 mx-auto flex w-full max-w-7xl flex-1 items-center px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        <div className="grid w-full items-center gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Left Column: Hero Narrative */}
          <section className="space-y-7 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full bg-amber-800 px-4 py-1.5 text-xs font-semibold tracking-wide text-white shadow-md shadow-amber-900/15 dark:bg-blue-500/90 dark:shadow-blue-500/25">
              <span
                aria-hidden="true"
                className="size-1.5 rounded-full bg-amber-200 dark:bg-white"
              />
              {tPortal("badge")}
            </div>

            <div className="space-y-4">
              <h1 className="text-4xl font-extrabold leading-[1.12] tracking-tight text-stone-900 sm:text-5xl lg:text-6xl dark:text-white">
                <span className="block">{tPortal("heroLine1")}</span>
                <span className="block">{tPortal("heroLine2")}</span>
                <span className="block">
                  {tPortal("heroLine3")}{" "}
                  <span className="bg-gradient-to-r from-amber-700 via-amber-600 to-blue-600 bg-clip-text text-transparent dark:from-blue-400 dark:via-sky-400 dark:to-amber-300">
                    {tPortal("heroAccent")}
                  </span>
                </span>
              </h1>

              <p className="max-w-xl text-base leading-relaxed text-stone-600 sm:text-lg dark:text-slate-300">
                {tPortal("heroSubtitle")}
              </p>
            </div>

            <div className="h-px max-w-xl bg-gradient-to-r from-amber-300/80 via-stone-200 to-transparent dark:from-white/20 dark:via-white/10 dark:to-transparent" />

            <ul className="grid max-w-xl gap-3.5 sm:grid-cols-2">
              {features.map((feature) => (
                <li
                  key={feature}
                  className="flex items-center gap-2.5 text-sm font-medium text-stone-700 dark:text-slate-200"
                >
                  <CheckCircle2
                    aria-hidden="true"
                    className="size-4.5 shrink-0 text-amber-700 dark:text-blue-400"
                  />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Right Column: Unified Single Sign-In Card */}
          <section className="lg:col-span-5">
            <div className="mx-auto w-full max-w-md overflow-hidden rounded-3xl border border-amber-200/90 bg-white/95 shadow-xl shadow-stone-900/10 ring-1 ring-amber-500/10 backdrop-blur-xl dark:border-white/12 dark:bg-[#080e1f]/90 dark:shadow-2xl dark:shadow-black/60 dark:ring-blue-500/15">
              {/* Top Brand Accent Bar */}
              <div className="h-1.5 w-full bg-gradient-to-r from-amber-700 via-amber-500 to-amber-800 dark:from-blue-500 dark:via-sky-400 dark:to-amber-400" />

              <div className="p-6 sm:p-8">
                {/* SBU Crest & Unified Sign-In Header */}
                <div className="flex flex-col items-center text-center">
                  <Image
                    src="/sbu-crest.svg"
                    alt={tUniversity("title")}
                    width={64}
                    height={64}
                    unoptimized
                    priority
                    className="size-16 drop-shadow-xs"
                  />
                  <h2 className="mt-4 text-xl font-bold text-stone-900 sm:text-2xl dark:text-white">
                    {tAuth("loginTitle")}
                  </h2>
                  <p className="mt-1.5 text-sm text-stone-600 dark:text-slate-400">
                    {tAuth("loginSubtitle")}
                  </p>
                </div>

                {/* Error Alert */}
                {formError ? (
                  <div
                    role="alert"
                    className="mt-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200"
                  >
                    <AlertCircle className="mt-0.5 size-4 shrink-0 text-rose-600 dark:text-rose-400" />
                    <span>{formError}</span>
                  </div>
                ) : null}

                {/* Single Unified Sign-In Form */}
                <form
                  onSubmit={handleSubmit}
                  noValidate
                  className="mt-6 space-y-4"
                >
                  <div>
                    <label
                      htmlFor="portal-login-email"
                      className="mb-1.5 block text-sm font-medium text-stone-800 dark:text-slate-200"
                    >
                      {tAuth("emailLabel")}
                    </label>
                    <div className="relative">
                      <Mail
                        aria-hidden="true"
                        className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-stone-400 dark:text-slate-400"
                      />
                      <input
                        id="portal-login-email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={tAuth("emailPlaceholder")}
                        aria-invalid={Boolean(fieldErrors.email)}
                        className="auth-portal-input w-full rounded-xl border border-stone-300 bg-white py-3 pr-4 pl-10 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-700 focus:ring-2 focus:ring-amber-200 focus:outline-none dark:border-slate-700/80 dark:bg-[#0b1326] dark:text-white dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:ring-blue-500/30"
                      />
                    </div>
                    {fieldErrors.email ? (
                      <p className="mt-1.5 text-xs text-rose-700 dark:text-rose-400">
                        {fieldErrors.email}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <label
                      htmlFor="portal-login-password"
                      className="mb-1.5 block text-sm font-medium text-stone-800 dark:text-slate-200"
                    >
                      {tAuth("passwordLabel")}
                    </label>
                    <div className="relative">
                      <Lock
                        aria-hidden="true"
                        className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-stone-400 dark:text-slate-400"
                      />
                      <input
                        id="portal-login-password"
                        name="password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={tAuth("passwordPlaceholder")}
                        aria-invalid={Boolean(fieldErrors.password)}
                        className="auth-portal-input w-full rounded-xl border border-stone-300 bg-white py-3 pr-11 pl-10 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-700 focus:ring-2 focus:ring-amber-200 focus:outline-none dark:border-slate-700/80 dark:bg-[#0b1326] dark:text-white dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:ring-blue-500/30"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={
                          showPassword
                            ? tAuth("hidePassword")
                            : tAuth("showPassword")
                        }
                        className="absolute top-1/2 right-3 -translate-y-1/2 rounded-md p-1 text-stone-400 transition-colors hover:text-stone-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 dark:text-slate-400 dark:hover:text-slate-200 dark:focus-visible:ring-blue-500"
                      >
                        {showPassword ? (
                          <EyeOff className="size-4" />
                        ) : (
                          <Eye className="size-4" />
                        )}
                      </button>
                    </div>
                    {fieldErrors.password ? (
                      <p className="mt-1.5 text-xs text-rose-700 dark:text-rose-400">
                        {fieldErrors.password}
                      </p>
                    ) : null}
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-800 px-5 py-3 text-sm font-semibold text-white shadow-md shadow-amber-900/15 transition-all hover:bg-amber-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:cursor-not-allowed disabled:opacity-60 dark:bg-gradient-to-r dark:from-blue-500 dark:to-blue-600 dark:shadow-lg dark:shadow-blue-600/25 dark:hover:from-blue-400 dark:hover:to-blue-500 dark:focus-visible:ring-blue-400 dark:focus-visible:ring-offset-[#080e1f]"
                  >
                    <span>
                      {submitting
                        ? tAuth("signingIn")
                        : tAuth("signInButton")}
                    </span>
                    <ArrowRight className="size-4" />
                  </button>
                </form>

                {/* Footer Registrar Help */}
                <div className="mt-6 border-t border-stone-200 pt-5 text-center text-xs text-stone-500 dark:border-white/10 dark:text-slate-400">
                  <p>{tPortal("needHelp")}</p>
                  <p className="mt-1 font-medium text-amber-800 dark:text-blue-400">
                    {tPortal("contactRegistrar")}
                  </p>
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
