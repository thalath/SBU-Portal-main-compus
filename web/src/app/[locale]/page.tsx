import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import {
  getHealth,
  type HealthErrorResponse,
  type HealthResponse,
} from "@/lib/api-client";

export const dynamic = "force-dynamic";

function isHealthyResponse(
  data: HealthResponse | HealthErrorResponse | null,
): data is HealthResponse {
  return data !== null && data.status === "ok" && data.campus !== null;
}

export default async function LocaleHomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [tUniversity, tHealth, tShell] = await Promise.all([
    getTranslations("university"),
    getTranslations("health"),
    getTranslations("shell"),
  ]);

  let healthData: HealthResponse | HealthErrorResponse | null = null;
  let fetchError = false;

  try {
    const result = await getHealth();
    healthData = result.data;
  } catch {
    fetchError = true;
  }

  const healthyData =
    !fetchError && isHealthyResponse(healthData) ? healthData : null;
  const isHealthy = healthyData !== null;
  const dbStatus = fetchError ? "error" : (healthData?.db ?? "error");
  const apiStatus = fetchError ? "error" : (healthData?.status ?? "error");

  const localizedCampusName = healthyData
    ? locale === "km"
      ? healthyData.campus.name_kh || healthyData.campus.name_en
      : healthyData.campus.name_en || healthyData.campus.name_kh
    : null;

  const secondaryCampusName = healthyData
    ? locale === "km"
      ? healthyData.campus.name_en
      : healthyData.campus.name_kh
    : null;

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-amber-200/80 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <p className="text-xs font-semibold tracking-wider text-amber-800 uppercase">
              {tUniversity("campusSubtitle")}
            </p>
            <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl">
              {tUniversity("title")}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span
              className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-semibold ${
                isHealthy
                  ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                  : "bg-red-50 text-red-800 ring-1 ring-red-200"
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-2.5 w-2.5 rounded-full ${
                  isHealthy ? "bg-emerald-500" : "bg-red-500"
                }`}
              />
              DB: {dbStatus}
            </span>

            <Link
              href={`/${locale}/login`}
              className="inline-flex items-center rounded-xl bg-amber-800 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-amber-900"
            >
              {tShell("signIn")}
            </Link>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs sm:p-8">
        <h2 className="mb-5 text-lg font-semibold text-stone-900">
          {tHealth("heading")}
        </h2>

        {fetchError ? (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
          >
            {tHealth("unavailable")}
          </div>
        ) : (
          <dl className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-stone-200/80 bg-stone-50/70 p-4">
              <dt className="text-xs font-medium text-stone-500">
                {tHealth("statusLabel")}
              </dt>
              <dd className="mt-1 text-base font-semibold text-stone-900">
                {apiStatus === "ok"
                  ? tHealth("ok")
                  : apiStatus === "degraded"
                    ? tHealth("degraded")
                    : tHealth("error")}
              </dd>
            </div>

            <div className="rounded-xl border border-stone-200/80 bg-stone-50/70 p-4">
              <dt className="text-xs font-medium text-stone-500">
                {tHealth("dbLabel")}
              </dt>
              <dd className="mt-1 text-base font-semibold text-stone-900">
                {dbStatus === "ok" ? tHealth("ok") : tHealth("error")}
              </dd>
            </div>

            <div className="rounded-xl border border-stone-200/80 bg-stone-50/70 p-4">
              <dt className="text-xs font-medium text-stone-500">
                {tHealth("campusCodeLabel")}
              </dt>
              <dd className="mt-1 font-mono text-base font-semibold text-amber-900">
                {healthyData ? healthyData.campus.code : "—"}
              </dd>
            </div>

            <div className="rounded-xl border border-stone-200/80 bg-stone-50/70 p-4">
              <dt className="text-xs font-medium text-stone-500">
                {tHealth("campusLabel")}
              </dt>
              <dd className="mt-1 text-base font-semibold text-stone-900">
                {localizedCampusName ?? "—"}
              </dd>
              {secondaryCampusName ? (
                <p className="mt-1 text-xs text-stone-500">
                  {secondaryCampusName}
                </p>
              ) : null}
            </div>
          </dl>
        )}
      </section>
    </div>
  );
}
