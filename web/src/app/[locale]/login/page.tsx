"use client";

import { useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { AlertCircle, ArrowLeft, LogIn } from "lucide-react";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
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
    <div className="mx-auto max-w-md py-2 sm:py-4">
      <Card className="overflow-hidden border-amber-200/90 py-0 shadow-sm">
        <div className="h-1.5 w-full bg-gradient-to-r from-amber-700 via-amber-500 to-amber-800" />

        <CardHeader className="items-center gap-2.5 pt-7 pb-2 text-center">
          <Image
            src="/sbu-crest.svg"
            alt={tUniversity("title")}
            width={72}
            height={72}
            unoptimized
            priority
            className="mx-auto h-18 w-18 drop-shadow-xs"
          />
          <Badge variant="warning" className="mx-auto">
            {tUniversity("campusSubtitle")}
          </Badge>
          <p className="text-xs font-semibold text-amber-900">
            {tUniversity("title")}
          </p>
          <CardTitle className="text-xl font-bold text-stone-900 sm:text-2xl">
            {tAuth("loginTitle")}
          </CardTitle>
          <CardDescription className="text-sm text-stone-600">
            {tAuth("loginSubtitle")}
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-4 pb-6">
          {formError ? (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0 text-red-700" />
              <span>{formError}</span>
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
                className="w-full rounded-xl border border-input bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-700 focus:ring-2 focus:ring-amber-200 focus:outline-none"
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
                className="w-full rounded-xl border border-input bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-700 focus:ring-2 focus:ring-amber-200 focus:outline-none"
              />
              {fieldErrors.password ? (
                <p className="mt-1 text-xs text-red-700">
                  {fieldErrors.password}
                </p>
              ) : null}
            </div>

            <Button
              type="submit"
              size="lg"
              disabled={submitting}
              className="mt-2 w-full"
            >
              <LogIn className="size-4" />
              {submitting ? tAuth("signingIn") : tAuth("signInButton")}
            </Button>
          </form>
        </CardContent>

        <Separator />

        <CardFooter className="justify-center bg-stone-50/70 py-4">
          <Button asChild variant="link" size="sm">
            <Link href={`/${locale}`}>
              <ArrowLeft className="size-3.5" />
              {tAuth("backToPortal")}
            </Link>
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
