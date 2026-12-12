import { redirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { AuthPortalView } from "@/components/auth/AuthPortalView";
import {
  getHealth,
  getMe,
  type HealthErrorResponse,
  type HealthResponse,
} from "@/lib/api-client";
import { getServerCookieHeader, roleHomePath } from "@/lib/server-auth";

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

  const cookieHeader = await getServerCookieHeader();
  if (cookieHeader.includes("sbu_access=")) {
    let authenticatedDestination: string | null = null;
    try {
      const meResult = await getMe(cookieHeader);
      if (meResult.ok && "user" in meResult.data) {
        const { user } = meResult.data;
        const targetLocale = user.preferred_locale || locale;
        authenticatedDestination = user.must_change_password
          ? `/${targetLocale}/change-password`
          : `/${targetLocale}${roleHomePath(user.role)}`;
      }
    } catch {
      authenticatedDestination = null;
    }

    if (authenticatedDestination) {
      redirect(authenticatedDestination);
    }
  }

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

  const systemStatus: "ok" | "degraded" | "error" = fetchError
    ? "error"
    : healthyData
      ? "ok"
      : healthData?.status === "degraded"
        ? "degraded"
        : "error";

  const localizedCampusName = healthyData
    ? locale === "km"
      ? healthyData.campus.name_kh || healthyData.campus.name_en
      : healthyData.campus.name_en || healthyData.campus.name_kh
    : null;

  return (
    <AuthPortalView
      systemStatus={systemStatus}
      campusName={localizedCampusName}
    />
  );
}
