"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { logout, type User } from "@/lib/api-client";
import { StudentPortalShell } from "@/components/student/StudentPortalShell";

interface NavItem {
  href: string;
  label: string;
  exact?: boolean;
  matchPrefix?: string;
}

export function AppShell({
  user,
  studentCode,
  children,
}: {
  user: User;
  studentCode?: string | null;
  children: ReactNode;
}) {
  const locale = useLocale();
  const pathname = usePathname() ?? "";
  const router = useRouter();
  const tShell = useTranslations("shell");
  const tRoles = useTranslations("roles");

  const [signingOut, setSigningOut] = useState(false);

  if (user.role === "STUDENT") {
    return (
      <StudentPortalShell user={user} studentCode={studentCode}>
        {children}
      </StudentPortalShell>
    );
  }

  const displayName =
    locale === "km"
      ? user.full_name_kh || user.full_name_en
      : user.full_name_en || user.full_name_kh;

  const navItems: NavItem[] = [];
  if (user.role === "ADMIN") {
    navItems.push(
      { href: `/${locale}/admin`, label: tShell("overview"), exact: true },
      { href: `/${locale}/admin/students`, label: tShell("students") },
      {
        href: `/${locale}/admin/academic/faculties`,
        matchPrefix: `/${locale}/admin/academic`,
        label: tShell("academic"),
      },
      { href: `/${locale}/admin/semesters`, label: tShell("semesters") },
      { href: `/${locale}/admin/sections`, label: tShell("sections") },
      { href: `/${locale}/admin/holidays`, label: tShell("holidays") },
      { href: `/${locale}/admin/enrollments`, label: tShell("enrollments") },
      { href: `/${locale}/admin/imports`, label: tShell("imports") },
      { href: `/${locale}/admin/grades`, label: tShell("grades") },
      { href: `/${locale}/admin/audit-logs`, label: tShell("auditLogs") },
      { href: `/${locale}/admin/users`, label: tShell("users") },
    );
  } else if (user.role === "INSTRUCTOR") {
    navItems.push(
      {
        href: `/${locale}/instructor`,
        label: tShell("overview"),
        exact: true,
      },
      { href: `/${locale}/instructor/sections`, label: tShell("sections") },
      { href: `/${locale}/instructor/schedule`, label: tShell("schedule") },
    );
  } else {
    navItems.push(
      { href: `/${locale}/student`, label: tShell("overview"), exact: true },
      { href: `/${locale}/student/profile`, label: tShell("profile") },
      { href: `/${locale}/student/schedule`, label: tShell("schedule") },
      { href: `/${locale}/student/grades`, label: tShell("grades") },
    );
  }
  navItems.push({
    href: `/${locale}/change-password`,
    label: tShell("changePassword"),
    exact: true,
  });

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await logout();
    } finally {
      router.push(`/${locale}/login`);
      router.refresh();
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">
              {tRoles(user.role)}
            </span>
            <p className="text-sm text-stone-700">
              <span className="text-stone-500">{tShell("signedInAs")} </span>
              <span className="font-semibold text-stone-900">
                {displayName}
              </span>
              <span className="ml-2 text-xs text-stone-500">
                ({user.email})
              </span>
            </p>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className="rounded-lg border border-stone-300 bg-white px-3.5 py-1.5 text-sm font-medium text-stone-700 transition-colors hover:bg-stone-100 disabled:opacity-60"
          >
            {signingOut ? tShell("signingOut") : tShell("signOut")}
          </button>
        </div>

        <nav className="mt-4 flex flex-wrap gap-2 border-t border-stone-100 pt-3">
          {navItems.map((item) => {
            const prefix = item.matchPrefix ?? item.href;
            const isActive = item.exact
              ? pathname === item.href
              : pathname === prefix || pathname.startsWith(`${prefix}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-amber-800 text-white dark:bg-amber-600"
                    : "text-stone-700 hover:bg-stone-100"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>

      <div>{children}</div>
    </div>
  );
}
