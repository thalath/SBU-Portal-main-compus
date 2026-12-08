"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  getInstructorSchedule,
  getStudentSchedule,
  type GradeStatus,
  type Holiday,
  type HolidayCategory,
  type ScheduleRole,
  type ScheduleSlot,
  type StudyShift,
  type WeeklyScheduleResponse,
} from "@/lib/api-client";

interface ScheduleGridProps {
  role: ScheduleRole;
  initialSchedule: WeeklyScheduleResponse | null;
  initialError?: string | null;
}

const SHIFTS: readonly StudyShift[] = ["MORNING", "AFTERNOON"];

function todayPhnomPenhIso(): string {
  const now = new Date();
  // Asia/Phnom_Penh is fixed UTC+07:00 (no DST).
  const pp = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pp.getUTCFullYear()}-${pad(pp.getUTCMonth() + 1)}-${pad(pp.getUTCDate())}`;
}

function shiftIsoDate(iso: string, deltaDays: number): string {
  const parts = iso.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return todayPhnomPenhIso();
  }
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + deltaDays));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

function formatDateRange(startIso: string, endIso: string): string {
  return startIso === endIso ? startIso : `${startIso} → ${endIso}`;
}

function holidayBadgeClass(category: HolidayCategory): string {
  switch (category) {
    case "BUDDHIST":
      return "border border-amber-200 bg-amber-100 text-amber-900";
    case "NATIONAL":
      return "border border-rose-200 bg-rose-100 text-rose-800";
    case "INTERNATIONAL":
      return "border border-sky-200 bg-sky-100 text-sky-800";
  }
}

function gradeStatusBadgeClass(status: GradeStatus): string {
  switch (status) {
    case "DRAFT":
      return "bg-amber-100 text-amber-900";
    case "SUBMITTED":
      return "bg-sky-100 text-sky-900";
    case "PUBLISHED_LOCKED":
      return "bg-emerald-100 text-emerald-900";
  }
}

export function ScheduleGrid({
  role,
  initialSchedule,
  initialError = null,
}: ScheduleGridProps) {
  const locale = useLocale();
  const router = useRouter();
  const t = useTranslations("scheduleView");
  const tAcad = useTranslations("academic");
  const tHolidays = useTranslations("adminHolidays");

  const todayIso = useMemo(() => todayPhnomPenhIso(), []);
  const [schedule, setSchedule] = useState<WeeklyScheduleResponse | null>(
    initialSchedule,
  );
  const [selectedDate, setSelectedDate] = useState<string>(
    initialSchedule?.target_date ?? todayIso,
  );
  const [selectedSemesterId, setSelectedSemesterId] = useState<string>(
    initialSchedule?.semester?.id ?? "",
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  async function loadSchedule(nextDate: string, nextSemesterId: string) {
    setLoading(true);
    setError(null);
    try {
      const filters = {
        date: nextDate || undefined,
        semester_id: nextSemesterId || undefined,
      };
      const result =
        role === "INSTRUCTOR"
          ? await getInstructorSchedule(filters)
          : await getStudentSchedule(filters);

      if (result.status === 401) {
        router.push(`/${locale}/login`);
        router.refresh();
        return;
      }

      if (!result.ok || !("days" in result.data)) {
        if (
          "error" in result.data &&
          result.data.error === "student_profile_not_linked"
        ) {
          setError(t("unlinkedStudentError"));
        } else {
          setError(t("loadError"));
        }
        return;
      }

      setSchedule(result.data);
      setSelectedDate(result.data.target_date);
      setSelectedSemesterId(result.data.semester?.id ?? "");
    } catch {
      setError(t("loadError"));
    } finally {
      setLoading(false);
    }
  }

  function handlePreviousWeek() {
    const base = schedule?.week_start ?? selectedDate;
    const nextDate = shiftIsoDate(base, -7);
    setSelectedDate(nextDate);
    void loadSchedule(nextDate, selectedSemesterId);
  }

  function handleThisWeek() {
    const today = todayPhnomPenhIso();
    setSelectedDate(today);
    void loadSchedule(today, selectedSemesterId);
  }

  function handleNextWeek() {
    const base = schedule?.week_start ?? selectedDate;
    const nextDate = shiftIsoDate(base, 7);
    setSelectedDate(nextDate);
    void loadSchedule(nextDate, selectedSemesterId);
  }

  function handleDateChange(value: string) {
    setSelectedDate(value);
    if (value) {
      void loadSchedule(value, selectedSemesterId);
    }
  }

  function handleSemesterChange(value: string) {
    setSelectedSemesterId(value);
    void loadSchedule(selectedDate, value);
  }

  function localizeHolidayName(holiday: Holiday): {
    primary: string;
    secondary: string;
  } {
    if (locale === "km") {
      return {
        primary: holiday.name_kh || holiday.name_en,
        secondary: holiday.name_en,
      };
    }
    return {
      primary: holiday.name_en || holiday.name_kh,
      secondary: holiday.name_kh,
    };
  }

  function localizeSlotTitle(slot: ScheduleSlot): {
    primary: string;
    secondary: string;
  } {
    if (locale === "km") {
      return {
        primary: slot.title_kh || slot.title_en,
        secondary: slot.title_en,
      };
    }
    return {
      primary: slot.title_en || slot.title_kh,
      secondary: slot.title_kh,
    };
  }

  function localizeInstructor(slot: ScheduleSlot): string {
    const name =
      locale === "km"
        ? slot.instructor_name_kh || slot.instructor_name_en
        : slot.instructor_name_en || slot.instructor_name_kh;
    return name || t("unassignedInstructor");
  }

  const pausedDaysCount = useMemo(() => {
    if (!schedule) return 0;
    return schedule.days.filter((day) => day.is_paused_holiday).length;
  }, [schedule]);

  const totalSlotsInWeek = useMemo(() => {
    if (!schedule) return 0;
    return schedule.days.reduce((sum, day) => sum + day.slots.length, 0);
  }, [schedule]);

  const title =
    role === "INSTRUCTOR" ? t("instructorTitle") : t("studentTitle");
  const subtitle =
    role === "INSTRUCTOR" ? t("instructorSubtitle") : t("studentSubtitle");

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-stone-900">{title}</h1>
            <p className="mt-1 text-sm text-stone-600">{subtitle}</p>
          </div>
          {schedule && (
            <div className="text-right">
              <div className="inline-flex items-center rounded-full border border-stone-200 bg-stone-50 px-3 py-1 font-mono text-xs font-semibold text-stone-800">
                {t("weekRange", {
                  start: schedule.week_start,
                  end: schedule.week_end,
                })}
              </div>
              <p className="mt-1 text-xs text-stone-500">{t("timezoneNote")}</p>
            </div>
          )}
        </div>

        <div className="mt-4 rounded-xl border border-stone-200 bg-stone-50 px-4 py-2.5 text-xs text-stone-700">
          {t("monSatNotice")}
        </div>

        {/* Week & Semester Controls */}
        <div className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t border-stone-100 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePreviousWeek}
              disabled={loading}
              className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 transition-colors hover:bg-stone-100 disabled:opacity-60"
            >
              ← {t("previousWeek")}
            </button>
            <button
              type="button"
              onClick={handleThisWeek}
              disabled={loading}
              className="rounded-lg bg-amber-800 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-amber-900 disabled:opacity-60"
            >
              {t("thisWeek")}
            </button>
            <button
              type="button"
              onClick={handleNextWeek}
              disabled={loading}
              className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 transition-colors hover:bg-stone-100 disabled:opacity-60"
            >
              {t("nextWeek")} →
            </button>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label
                htmlFor="schedule-jump-date"
                className="block text-xs font-medium text-stone-600"
              >
                {t("jumpToDate")}
              </label>
              <input
                id="schedule-jump-date"
                type="date"
                value={selectedDate}
                onChange={(e) => handleDateChange(e.target.value)}
                disabled={loading}
                className="mt-1 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-900 focus:border-amber-700 focus:outline-none disabled:opacity-60"
              />
            </div>

            {schedule && schedule.available_semesters.length > 0 && (
              <div>
                <label
                  htmlFor="schedule-semester"
                  className="block text-xs font-medium text-stone-600"
                >
                  {t("semesterLabel")}
                </label>
                <select
                  id="schedule-semester"
                  value={selectedSemesterId}
                  onChange={(e) => handleSemesterChange(e.target.value)}
                  disabled={loading}
                  className="mt-1 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-900 focus:border-amber-700 focus:outline-none disabled:opacity-60"
                >
                  {schedule.available_semesters.map((sem) => (
                    <option key={sem.id} value={sem.id}>
                      {tAcad("semesterLabel", {
                        year: sem.academic_year,
                        term: sem.term_number,
                      })}{" "}
                      ({tAcad(`semesterStatus.${sem.status}`)})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {loading && (
          <div
            role="status"
            className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900"
          >
            {t("loading")}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        {!error && schedule && pausedDaysCount > 0 && (
          <div
            role="status"
            className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-950"
          >
            {t("pausedWeekSummary", { count: pausedDaysCount })}
          </div>
        )}
      </div>

      {!error && schedule && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_310px]">
          {/* Mon–Sat Weekly Timetable */}
          <div className="space-y-4">
            {totalSlotsInWeek === 0 && (
              <div className="rounded-2xl border border-dashed border-stone-300 bg-white px-6 py-6 text-center">
                <h2 className="text-base font-semibold text-stone-900">
                  {t("emptyTitle")}
                </h2>
                <p className="mt-1 text-sm text-stone-600">
                  {role === "INSTRUCTOR"
                    ? t("emptyInstructorDesc")
                    : t("emptyStudentDesc")}
                </p>
              </div>
            )}

            <div className="grid gap-4 md:grid-cols-2">
              {schedule.days.map((day) => {
                const isToday = day.date === todayIso;
                const holidayNames = day.holidays
                  .map((h) => localizeHolidayName(h).primary)
                  .join(", ");

                return (
                  <section
                    key={day.day}
                    className={`flex flex-col rounded-2xl border bg-white p-4 shadow-xs ${
                      day.is_paused_holiday
                        ? "border-amber-300 ring-1 ring-amber-200/70"
                        : isToday
                          ? "border-amber-700 ring-1 ring-amber-600/30"
                          : "border-stone-200"
                    }`}
                  >
                    {/* Day Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3">
                      <div className="flex items-center gap-2">
                        <h2 className="text-base font-bold text-stone-900">
                          {t(`daysFull.${day.day}`)}
                        </h2>
                        <span className="font-mono text-xs text-stone-500">
                          {day.date}
                        </span>
                      </div>
                      {day.is_paused_holiday ? (
                        <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-800">
                          {t("pausedHolidayBadge")}
                        </span>
                      ) : null}
                    </div>

                    {/* Holiday Pause Banner */}
                    {day.is_paused_holiday && day.holidays.length > 0 && (
                      <div className="mt-3 space-y-1.5 rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-2.5">
                        <p className="text-xs font-semibold text-amber-950">
                          {t("pausedHolidayBanner", { holidays: holidayNames })}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {day.holidays.map((holiday) => (
                            <span
                              key={holiday.id}
                              className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${holidayBadgeClass(holiday.category)}`}
                            >
                              {tHolidays(`categories.${holiday.category}`)}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Morning & Afternoon Shifts */}
                    <div className="mt-3 flex-1 space-y-3">
                      {SHIFTS.map((shift) => {
                        const shiftSlots = day.slots.filter(
                          (slot) => slot.shift === shift,
                        );
                        const shiftHeading =
                          shift === "MORNING"
                            ? t("morningShift")
                            : t("afternoonShift");

                        return (
                          <div key={shift} className="space-y-2">
                            <div className="flex items-center justify-between">
                              <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                                {shiftHeading}
                              </h3>
                            </div>

                            {shiftSlots.length === 0 ? (
                              <p className="rounded-lg border border-dashed border-stone-200 bg-stone-50/70 px-3 py-2 text-xs text-stone-400">
                                {t("noClassesShift")}
                              </p>
                            ) : (
                              <div className="space-y-2">
                                {shiftSlots.map((slot) => {
                                  const { primary, secondary } =
                                    localizeSlotTitle(slot);
                                  const roomText = slot.room
                                    ? tAcad("roomLabel", { room: slot.room })
                                    : tAcad("roomTba");

                                  return (
                                    <article
                                      key={`${day.day}-${slot.section_id}`}
                                      className={`rounded-xl border p-3 transition-colors ${
                                        slot.is_paused_holiday
                                          ? "border-amber-200 bg-amber-50/40"
                                          : "border-stone-200 bg-stone-50/70"
                                      }`}
                                    >
                                      <div className="flex flex-wrap items-start justify-between gap-2">
                                        <div>
                                          <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                                            {slot.course_code} •{" "}
                                            {slot.section_code} •{" "}
                                            {tAcad("creditsShort", {
                                              credits: slot.credits,
                                            })}
                                          </p>
                                          <h4
                                            className={`mt-0.5 text-sm font-bold ${
                                              slot.is_paused_holiday
                                                ? "text-stone-600 line-through decoration-amber-700/60"
                                                : "text-stone-900"
                                            }`}
                                          >
                                            {primary}
                                          </h4>
                                          {secondary &&
                                            secondary !== primary && (
                                              <p className="text-xs text-stone-500">
                                                {secondary}
                                              </p>
                                            )}
                                        </div>

                                        {slot.is_paused_holiday ? (
                                          <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
                                            {t("pausedHolidayBadge")}
                                          </span>
                                        ) : (
                                          <span className="inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                                            {t("activeClassBadge")}
                                          </span>
                                        )}
                                      </div>

                                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600">
                                        <span className="font-mono font-semibold text-stone-800">
                                          {slot.start_time}–{slot.end_time}
                                        </span>
                                        <span>{roomText}</span>
                                        {role === "STUDENT" ? (
                                          <span>
                                            {t("instructorLabel")}:{" "}
                                            <strong className="font-medium text-stone-800">
                                              {localizeInstructor(slot)}
                                            </strong>
                                          </span>
                                        ) : (
                                          <>
                                            <span>
                                              {t("enrolledCount", {
                                                count: slot.enrolled_count,
                                              })}
                                            </span>
                                            <span
                                              className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${gradeStatusBadgeClass(slot.grade_status)}`}
                                            >
                                              {tAcad(
                                                `gradeStatus.${slot.grade_status}`,
                                              )}
                                            </span>
                                          </>
                                        )}
                                      </div>

                                      {role === "INSTRUCTOR" && (
                                        <div className="mt-2.5 flex flex-wrap gap-2 border-t border-stone-200/70 pt-2">
                                          <Link
                                            href={`/${locale}/instructor/sections/${slot.section_id}/roster`}
                                            className="rounded-md border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100"
                                          >
                                            {t("viewRoster")}
                                          </Link>
                                          <Link
                                            href={`/${locale}/instructor/sections/${slot.section_id}/grades`}
                                            className="rounded-md bg-amber-800 px-2.5 py-1 text-xs font-medium text-white hover:bg-amber-900"
                                          >
                                            {t("openGradeSheet")}
                                          </Link>
                                        </div>
                                      )}
                                    </article>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          </div>

          {/* Upcoming Campus Holidays Sidebar */}
          <aside className="h-fit rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
            <h2 className="text-base font-bold text-stone-900">
              {t("upcomingHolidaysTitle")}
            </h2>
            <p className="mt-1 text-xs text-stone-600">
              {t("upcomingHolidaysSubtitle")}
            </p>

            {schedule.upcoming_holidays.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-stone-200 bg-stone-50 px-4 py-5 text-center text-xs text-stone-500">
                {t("upcomingHolidaysEmpty")}
              </p>
            ) : (
              <ul className="mt-4 space-y-2.5">
                {schedule.upcoming_holidays.map((holiday) => {
                  const { primary, secondary } = localizeHolidayName(holiday);
                  return (
                    <li
                      key={holiday.id}
                      className="rounded-xl border border-stone-200 bg-stone-50/70 p-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-stone-900">
                          {primary}
                        </p>
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${holidayBadgeClass(holiday.category)}`}
                        >
                          {tHolidays(`categories.${holiday.category}`)}
                        </span>
                      </div>
                      {secondary && secondary !== primary && (
                        <p className="mt-0.5 text-xs text-stone-500">
                          {secondary}
                        </p>
                      )}
                      <p className="mt-1.5 font-mono text-xs text-stone-700">
                        {formatDateRange(holiday.start_date, holiday.end_date)}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
