"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  ArrowRight,
  CalendarClock,
  CalendarDays,
  CalendarOff,
  ChevronRight,
  Clock,
  MapPin,
} from "lucide-react";
import type {
  ScheduleDay,
  ScheduleSemesterBrief,
  TeachingDay,
} from "@/lib/api-client";

interface StudentSchedulePanelProps {
  locale: string;
  todayIso: string;
  isSundayToday: boolean;
  semester: ScheduleSemesterBrief | null;
  weeklyDays: ScheduleDay[];
}

function localizePair(
  kh: string | null | undefined,
  en: string | null | undefined,
  locale: string,
): string {
  const cleanKh = kh?.trim() ?? "";
  const cleanEn = en?.trim() ?? "";
  return locale === "km" ? cleanKh || cleanEn : cleanEn || cleanKh;
}

function formatDayBadgeDate(isoDate: string, locale: string): string {
  const parts = isoDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return isoDate;
  }
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  const weekday = new Intl.DateTimeFormat(locale === "km" ? "km-KH" : "en-US", {
    weekday: "long",
    timeZone: "UTC",
  }).format(dt);
  const dd = String(parts[2]).padStart(2, "0");
  const mm = String(parts[1]).padStart(2, "0");
  const yyyy = parts[0];
  return `${weekday}, ${dd}-${mm}-${yyyy}`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "IN";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export function StudentSchedulePanel({
  locale,
  todayIso,
  isSundayToday,
  semester,
  weeklyDays,
}: StudentSchedulePanelProps) {
  const t = useTranslations("studentPortal.schedule");
  const tAcademic = useTranslations("academic");
  const tCommon = useTranslations("overview.common");

  const defaultDayCode: TeachingDay = useMemo(() => {
    const todayMatch = weeklyDays.find((d) => d.date === todayIso);
    if (todayMatch) return todayMatch.day;
    const firstWithSlots = weeklyDays.find((d) => d.slots.length > 0);
    return firstWithSlots?.day ?? weeklyDays[0]?.day ?? "MON";
  }, [weeklyDays, todayIso]);

  const [selectedDayCode, setSelectedDayCode] =
    useState<TeachingDay>(defaultDayCode);

  const selectedDay = useMemo(
    () =>
      weeklyDays.find((d) => d.day === selectedDayCode) ??
      weeklyDays[0] ??
      null,
    [weeklyDays, selectedDayCode],
  );

  const isSelectedToday = selectedDay?.date === todayIso;
  const formattedSelectedDate = selectedDay
    ? formatDayBadgeDate(selectedDay.date, locale)
    : formatDayBadgeDate(todayIso, locale);

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:border-white/[0.08] dark:bg-[#0c1324]">
      {/* Card Header matching student-portal-1.1.png */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6 dark:border-white/[0.06]">
        <div className="flex items-center gap-3">
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-sky-500 text-white shadow-sm shadow-sky-500/30">
            <CalendarClock className="size-5" />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {t("title")}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t("subtitle")}
            </p>
          </div>
        </div>

        <Link
          href={`/${locale}/student/schedule`}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-300 hover:text-blue-700 dark:border-white/10 dark:bg-white/[0.05] dark:text-slate-200 dark:hover:border-blue-500/40 dark:hover:text-blue-300"
        >
          <span>{t("viewFullTimetable")}</span>
          <ArrowRight className="size-3.5" />
        </Link>
      </div>

      <div className="space-y-4 p-5 sm:p-6">
        {/* Sub-header row with Date, Today pill & Semester badge */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              {t("scheduleHeading")}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="size-3.5" />
                {formattedSelectedDate}
              </span>
              {isSelectedToday ? (
                <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                  {t("todayBadge")}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {semester ? (
              <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 dark:border-white/10 dark:bg-[#131d35] dark:text-slate-200">
                {t("semesterPill", {
                  year: semester.academic_year,
                  term: semester.term_number,
                })}
              </span>
            ) : null}
          </div>
        </div>

        {/* Mon–Sat Quick Day Switcher */}
        {weeklyDays.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {weeklyDays.map((day) => {
              const isSelected = day.day === selectedDay?.day;
              const isDayToday = day.date === todayIso;
              const slotCount = day.slots.length;
              return (
                <button
                  key={day.day}
                  type="button"
                  onClick={() => setSelectedDayCode(day.day)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
                    isSelected
                      ? "border-blue-500 bg-blue-600 text-white shadow-xs dark:border-blue-400 dark:bg-blue-500"
                      : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#10192e] dark:text-slate-300 dark:hover:border-white/20 dark:hover:text-white"
                  }`}
                >
                  <span>{tAcademic(`days.${day.day}`)}</span>
                  {slotCount > 0 ? (
                    <span
                      className={`inline-flex min-w-4.5 items-center justify-center rounded-full px-1 text-[10px] tabular-nums ${
                        isSelected
                          ? "bg-white/20 text-white"
                          : "bg-slate-200/80 text-slate-700 dark:bg-white/10 dark:text-slate-200"
                      }`}
                    >
                      {slotCount}
                    </span>
                  ) : null}
                  {isDayToday && !isSelected ? (
                    <span
                      aria-hidden="true"
                      className="size-1.5 rounded-full bg-emerald-500"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        ) : null}

        {/* Sunday non-teaching notice (SBU teaches strictly Mon-Sat) */}
        {isSundayToday ? (
          <div className="flex items-center gap-2 rounded-xl border border-sky-200/80 bg-sky-50/70 px-3.5 py-2.5 text-xs text-sky-900 dark:border-sky-500/25 dark:bg-sky-950/35 dark:text-sky-200">
            <CalendarDays className="size-4 shrink-0 text-sky-600 dark:text-sky-400" />
            <span>{t("sundayNotice")}</span>
          </div>
        ) : null}

        {/* Holiday pause banner for selected day */}
        {selectedDay?.is_paused_holiday ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50/90 px-4 py-2.5 text-xs font-medium text-amber-950 dark:border-amber-500/35 dark:bg-amber-950/40 dark:text-amber-200">
            <div className="flex items-center gap-2">
              <CalendarOff className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>{t("holidayPausedNotice")}</span>
            </div>
            <span className="rounded-full bg-amber-200/80 px-2.5 py-0.5 text-[11px] font-semibold text-amber-950 dark:bg-amber-500/25 dark:text-amber-200">
              {tCommon("holidayPauseTag")}
            </span>
          </div>
        ) : null}

        {/* Class Cards */}
        {!selectedDay || selectedDay.slots.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-10 text-center dark:border-white/10 dark:bg-[#0f172a]/70">
            <CalendarDays className="size-6 text-slate-400 dark:text-slate-500" />
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {t("noClassesToday")}
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {selectedDay.slots.map((slot) => {
              const courseTitle = localizePair(
                slot.title_kh,
                slot.title_en,
                locale,
              );
              const instructorName = localizePair(
                slot.instructor_name_kh,
                slot.instructor_name_en,
                locale,
              );
              const roomText = slot.room
                ? `${t("roomPrefix")}: ${slot.room}`
                : tAcademic("roomTba");

              return (
                <li key={`${selectedDay.date}-${slot.section_id}`}>
                  <Link
                    href={`/${locale}/student/schedule`}
                    className="group flex items-center gap-4 rounded-xl border border-slate-200/90 bg-slate-50/60 p-4 transition-all hover:border-blue-300 hover:bg-white hover:shadow-xs dark:border-white/[0.08] dark:bg-[#11192f] dark:hover:border-blue-500/40 dark:hover:bg-[#141f3a]"
                  >
                    {/* Left: Blue clock icon tile + time range */}
                    <div className="flex w-14 shrink-0 flex-col items-center text-center">
                      <span className="inline-flex size-10 items-center justify-center rounded-xl bg-blue-500 text-white shadow-sm shadow-blue-500/30">
                        <Clock className="size-5" />
                      </span>
                      <span className="mt-2 text-xs font-bold tabular-nums text-slate-900 dark:text-white">
                        {slot.start_time}
                      </span>
                      <span className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                        {slot.end_time}
                      </span>
                    </div>

                    {/* Center: Course title, room, instructor, shift */}
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                          {courseTitle}
                        </h3>
                        <span className="rounded-md bg-blue-100/80 px-2 py-0.5 font-mono text-[11px] font-semibold text-blue-800 dark:bg-blue-500/20 dark:text-blue-300">
                          {slot.course_code}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="size-3.5 text-slate-400" />
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {roomText}
                          </span>
                        </span>
                        <span className="rounded-full bg-slate-200/70 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-white/10 dark:text-slate-300">
                          {tAcademic(`shifts.${slot.shift}`)}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 pt-0.5">
                        <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[10px] font-bold text-slate-700 dark:bg-white/12 dark:text-slate-200">
                          {getInitials(instructorName || t("instructorTba"))}
                        </span>
                        <span className="truncate text-xs font-medium text-slate-600 dark:text-slate-300">
                          {instructorName || t("instructorTba")}
                        </span>
                      </div>
                    </div>

                    {/* Right Chevron */}
                    <ChevronRight className="size-4.5 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-500 dark:text-slate-500 dark:group-hover:text-blue-400" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
