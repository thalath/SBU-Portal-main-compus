"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import type { Holiday, HolidayCategory } from "@/lib/api-client";

interface StudentCalendarCardProps {
  locale: string;
  todayIso: string;
  holidays: Holiday[];
}

function parseIsoDate(iso: string): { year: number; month: number; day: number } {
  const [y, m, d] = iso.split("-").map(Number);
  return {
    year: Number.isFinite(y) ? y : 2026,
    month: Number.isFinite(m) ? m - 1 : 0,
    day: Number.isFinite(d) ? d : 1,
  };
}

function toIsoDate(year: number, monthIndex: number, day: number): string {
  const mm = String(monthIndex + 1).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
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

function formatDateShort(iso: string, locale: string): string {
  const { year, month, day } = parseIsoDate(iso);
  const dt = new Date(Date.UTC(year, month, day));
  return new Intl.DateTimeFormat(locale === "km" ? "km-KH" : "en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(dt);
}

function categoryBadgeStyle(category: HolidayCategory): string {
  switch (category) {
    case "BUDDHIST":
      return "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300";
    case "NATIONAL":
      return "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300";
    case "INTERNATIONAL":
      return "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300";
  }
}

export function StudentCalendarCard({
  locale,
  todayIso,
  holidays,
}: StudentCalendarCardProps) {
  const tCal = useTranslations("studentPortal.calendar");
  const tHolidays = useTranslations("adminHolidays");

  const today = useMemo(() => parseIsoDate(todayIso), [todayIso]);
  const [viewYear, setViewYear] = useState(today.year);
  const [viewMonth, setViewMonth] = useState(today.month);

  const monthLabel = useMemo(() => {
    const dt = new Date(Date.UTC(viewYear, viewMonth, 1));
    return new Intl.DateTimeFormat(locale === "km" ? "km-KH" : "en-US", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(dt);
  }, [viewYear, viewMonth, locale]);

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(Date.UTC(viewYear, viewMonth, 1)).getUTCDay();
    const daysInMonth = new Date(
      Date.UTC(viewYear, viewMonth + 1, 0),
    ).getUTCDate();
    const cells: (number | null)[] = [];
    for (let i = 0; i < firstWeekday; i += 1) {
      cells.push(null);
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      cells.push(day);
    }
    return cells;
  }, [viewYear, viewMonth]);

  const monthStartIso = toIsoDate(viewYear, viewMonth, 1);
  const daysInViewMonth = new Date(
    Date.UTC(viewYear, viewMonth + 1, 0),
  ).getUTCDate();
  const monthEndIso = toIsoDate(viewYear, viewMonth, daysInViewMonth);

  const monthHolidays = useMemo(
    () =>
      holidays.filter(
        (h) => h.start_date <= monthEndIso && h.end_date >= monthStartIso,
      ),
    [holidays, monthStartIso, monthEndIso],
  );

  const holidayDateSet = useMemo(() => {
    const dates = new Set<string>();
    for (const h of monthHolidays) {
      for (let d = 1; d <= daysInViewMonth; d += 1) {
        const iso = toIsoDate(viewYear, viewMonth, d);
        if (iso >= h.start_date && iso <= h.end_date) {
          dates.add(iso);
        }
      }
    }
    return dates;
  }, [monthHolidays, viewYear, viewMonth, daysInViewMonth]);

  function handlePrevMonth() {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function handleNextMonth() {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  const weekdayLabels = [
    tCal("sun"),
    tCal("mon"),
    tCal("tue"),
    tCal("wed"),
    tCal("thu"),
    tCal("fri"),
    tCal("sat"),
  ];

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:border-white/[0.08] dark:bg-[#0c1324]">
      {/* Header */}
      <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4 dark:border-white/[0.06]">
        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-rose-500 text-white shadow-sm shadow-rose-500/30">
          <Calendar className="size-4.5" />
        </span>
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          {tCal("title")}
        </h2>
      </div>

      {/* Calendar Body */}
      <div className="space-y-4 p-5">
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/[0.06] dark:bg-[#0f182e]">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {monthLabel}
            </h3>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handlePrevMonth}
                aria-label={tCal("prevMonth")}
                className="inline-flex size-7 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-200/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <ChevronLeft className="size-4" />
              </button>
              <button
                type="button"
                onClick={handleNextMonth}
                aria-label={tCal("nextMonth")}
                className="inline-flex size-7 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-200/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <ChevronRight className="size-4" />
              </button>
            </div>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {weekdayLabels.map((label, idx) => (
              <div key={`${label}-${idx}`} className="py-1">
                {label}
              </div>
            ))}
          </div>

          {/* Day Numbers */}
          <div className="mt-1 grid grid-cols-7 gap-1 text-center text-xs">
            {calendarCells.map((day, idx) => {
              if (day === null) {
                return <div key={`empty-${idx}`} className="h-8" />;
              }
              const iso = toIsoDate(viewYear, viewMonth, day);
              const isToday = iso === todayIso;
              const isHoliday = holidayDateSet.has(iso);
              const isSunday = idx % 7 === 0;

              return (
                <div
                  key={iso}
                  className="relative flex h-8 items-center justify-center"
                >
                  <span
                    className={`inline-flex size-7 items-center justify-center rounded-full font-medium tabular-nums transition-colors ${
                      isToday
                        ? "bg-blue-500 font-bold text-white shadow-sm shadow-blue-500/40"
                        : isHoliday
                          ? "bg-amber-100 font-semibold text-amber-900 dark:bg-amber-500/20 dark:text-amber-300"
                          : isSunday
                            ? "text-slate-400 dark:text-slate-600"
                            : "text-slate-700 dark:text-slate-200"
                    }`}
                  >
                    {day}
                  </span>
                  {isHoliday && !isToday ? (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0.5 size-1 rounded-full bg-amber-500 dark:bg-amber-400"
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>

        {/* Public Holidays Sub-panel matching student-portal-1.1.png */}
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/[0.06] dark:bg-[#111c34]">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {tCal("publicHolidays")}
          </h3>

          {monthHolidays.length === 0 ? (
            <p className="mt-3 py-2 text-center text-xs text-slate-500 dark:text-slate-400">
              {tCal("noHolidaysMonth")}
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {monthHolidays.slice(0, 5).map((holiday) => {
                const dateLabel =
                  holiday.start_date === holiday.end_date
                    ? formatDateShort(holiday.start_date, locale)
                    : `${formatDateShort(holiday.start_date, locale)} – ${formatDateShort(holiday.end_date, locale)}`;
                return (
                  <li
                    key={holiday.id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-slate-200/70 bg-white px-3 py-2 dark:border-white/[0.06] dark:bg-[#0c1427]"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {localizePair(holiday.name_kh, holiday.name_en, locale)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {dateLabel}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${categoryBadgeStyle(holiday.category)}`}
                    >
                      {tHolidays(`categories.${holiday.category}`)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
