"use client";

import { useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  Building2,
  CalendarDays,
  Clock,
  FileText,
  GraduationCap,
  LayoutGrid,
  LogOut,
  Menu,
  PanelLeft,
  Settings,
  UserRound,
  X,
} from "lucide-react";
import { LanguageToggle } from "@/components/LanguageToggle";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  getMyTranscriptPdfUrl,
  logout,
  type User,
} from "@/lib/api-client";

interface StudentPortalShellProps {
  user: User;
  studentCode?: string | null;
  children: ReactNode;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "ST";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export function StudentPortalShell({
  user,
  studentCode = null,
  children,
}: StudentPortalShellProps) {
  const locale = useLocale();
  const pathname = usePathname() ?? `/${locale}/student`;
  const router = useRouter();
  const tPortal = useTranslations("studentPortal");
  const tShell = useTranslations("shell");

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const displayName =
    locale === "km"
      ? user.full_name_kh || user.full_name_en
      : user.full_name_en || user.full_name_kh;
  const initials = getInitials(user.full_name_en || displayName);
  const transcriptUrl = getMyTranscriptPdfUrl();

  const navItems = [
    {
      href: `/${locale}/student`,
      label: tPortal("nav.dashboard"),
      icon: LayoutGrid,
      exact: true,
      external: false,
    },
    {
      href: `/${locale}/student/schedule`,
      label: tPortal("nav.timetable"),
      icon: CalendarDays,
      exact: false,
      external: false,
    },
    {
      href: `/${locale}/student/grades`,
      label: tPortal("nav.grades"),
      icon: GraduationCap,
      exact: false,
      external: false,
    },
    {
      href: `/${locale}/student/profile`,
      label: tPortal("nav.profile"),
      icon: UserRound,
      exact: false,
      external: false,
    },
    {
      href: transcriptUrl,
      label: tPortal("nav.transcript"),
      icon: FileText,
      exact: false,
      external: true,
    },
    {
      href: `/${locale}/change-password`,
      label: tPortal("nav.settings"),
      icon: Settings,
      exact: true,
      external: false,
    },
  ];

  function resolvePageTitle(): string {
    if (pathname.startsWith(`/${locale}/student/schedule`)) {
      return tPortal("topbar.timetable");
    }
    if (pathname.startsWith(`/${locale}/student/grades`)) {
      return tPortal("topbar.grades");
    }
    if (pathname.startsWith(`/${locale}/student/profile`)) {
      return tPortal("topbar.profile");
    }
    return tPortal("topbar.home");
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await logout();
    } finally {
      router.push(`/${locale}/login`);
      router.refresh();
    }
  }

  function renderSidebarBody(isCompact: boolean) {
    return (
      <div className="flex h-full flex-col">
        {/* Top Brand Identity */}
        <div
          className={`flex items-center gap-3 px-4 pt-5 pb-4 ${
            isCompact ? "justify-center px-2" : ""
          }`}
        >
          <Link
            href={`/${locale}/student`}
            onClick={() => setMobileOpen(false)}
            className="flex min-w-0 items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <Image
              src="/sbu-crest.svg"
              alt={tPortal("brandTitle")}
              width={36}
              height={36}
              unoptimized
              priority
              className="size-9 shrink-0 drop-shadow-xs"
            />
            {!isCompact ? (
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                  {tPortal("brandTitle")}
                </p>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {tPortal("brandSubtitle")}
                </p>
              </div>
            ) : null}
          </Link>
        </div>

        {/* Navigation Section */}
        <div className="flex-1 overflow-y-auto px-3 py-3">
          {!isCompact ? (
            <p className="mb-2 px-2.5 text-[11px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
              {tPortal("sectionLabel")}
            </p>
          ) : null}

          <nav aria-label={tPortal("sectionLabel")} className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                !item.external &&
                (item.exact
                  ? pathname === item.href
                  : pathname === item.href ||
                    pathname.startsWith(`${item.href}/`));

              const baseClasses = `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
                isCompact ? "justify-center px-2" : ""
              } ${
                isActive
                  ? "bg-blue-50 text-blue-700 shadow-2xs dark:bg-white/[0.11] dark:text-white"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300/90 dark:hover:bg-white/[0.06] dark:hover:text-white"
              }`;

              if (item.external) {
                return (
                  <a
                    key={item.href}
                    href={item.href}
                    download
                    title={isCompact ? item.label : undefined}
                    onClick={() => setMobileOpen(false)}
                    className={baseClasses}
                  >
                    <Icon className="size-4.5 shrink-0 text-slate-500 transition-colors group-hover:text-blue-600 dark:text-slate-400 dark:group-hover:text-blue-400" />
                    {!isCompact ? (
                      <span className="truncate">{item.label}</span>
                    ) : null}
                  </a>
                );
              }

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={isCompact ? item.label : undefined}
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={baseClasses}
                >
                  <Icon
                    className={`size-4.5 shrink-0 transition-colors ${
                      isActive
                        ? "text-blue-600 dark:text-white"
                        : "text-slate-500 group-hover:text-slate-800 dark:text-slate-400 dark:group-hover:text-white"
                    }`}
                  />
                  {!isCompact ? (
                    <span className="truncate">{item.label}</span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Bottom Campus Info & Student Account Footer */}
        <div className="mt-auto border-t border-slate-200/80 p-3 dark:border-white/[0.08]">
          {!isCompact ? (
            <div className="mb-3 space-y-1.5 px-2 text-xs text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-2">
                <Building2 className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                <span className="truncate">{tPortal("footer.campusInfo")}</span>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="size-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                <span className="truncate">
                  {tPortal("footer.scheduleNote")}
                </span>
              </div>
            </div>
          ) : null}

          <div
            className={`flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/90 p-2 dark:border-white/[0.08] dark:bg-white/[0.04] ${
              isCompact ? "flex-col justify-center" : ""
            }`}
          >
            <div className="relative flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 via-indigo-500 to-amber-500 text-xs font-bold text-white shadow-xs">
              {initials}
              <span
                aria-hidden="true"
                className="absolute right-0 bottom-0 size-2.5 rounded-full border-2 border-white bg-emerald-400 dark:border-[#0a0f1d]"
              />
            </div>

            {!isCompact ? (
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                  {displayName}
                </p>
                <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {studentCode || user.email}
                </p>
              </div>
            ) : null}

            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              title={signingOut ? tShell("signingOut") : tPortal("footer.signOut")}
              aria-label={
                signingOut ? tShell("signingOut") : tPortal("footer.signOut")
              }
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
            >
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-[#060913] dark:text-slate-100">
      {/* Desktop Persistent Sidebar */}
      <aside
        className={`hidden shrink-0 border-r border-slate-200/90 bg-white transition-[width] duration-200 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col dark:border-white/[0.08] dark:bg-[#080c15] ${
          collapsed ? "lg:w-20" : "lg:w-64"
        }`}
      >
        {renderSidebarBody(collapsed)}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={tPortal("sectionLabel")}
        >
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#080c15]">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label={tPortal("topbar.closeMenu")}
              className="absolute top-4 right-3 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <X className="size-5" />
            </button>
            {renderSidebarBody(false)}
          </aside>
        </div>
      ) : null}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Floating Rounded Top Bar matching student-portal-1.0.png */}
        <div className="sticky top-0 z-30 px-4 pt-3 pb-2 sm:px-6 lg:px-7">
          <header className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white/90 px-3.5 py-2.5 shadow-xs backdrop-blur-md sm:px-4 dark:border-white/[0.08] dark:bg-[#0b101d]/90">
            <div className="flex min-w-0 items-center gap-2.5">
              {/* Mobile menu trigger */}
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label={tPortal("topbar.openMenu")}
                className="inline-flex size-8 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 lg:hidden dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <Menu className="size-4.5" />
              </button>

              {/* Desktop sidebar collapse trigger */}
              <button
                type="button"
                onClick={() => setCollapsed((prev) => !prev)}
                aria-label={tPortal("topbar.toggleSidebar")}
                className="hidden size-8 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 lg:inline-flex dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <PanelLeft className="size-4.5" />
              </button>

              <span
                aria-hidden="true"
                className="h-4 w-px bg-slate-200 dark:bg-white/12"
              />

              <span className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
                {resolvePageTitle()}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <ThemeToggle />
              <LanguageToggle />
              <span className="hidden items-center rounded-full bg-emerald-600 px-3 py-1 text-xs font-semibold text-white shadow-xs sm:inline-flex dark:bg-emerald-500/90">
                {tPortal("topbar.portalBadge")}
              </span>
            </div>
          </header>
        </div>

        {/* Page Body */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 pt-3 pb-10 sm:px-6 lg:px-7">
          {children}
        </main>
      </div>
    </div>
  );
}
