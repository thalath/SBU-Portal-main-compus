import { getTranslations, setRequestLocale } from "next-intl/server";
import { AppShell } from "@/components/AppShell";
import { HolidaysClient } from "@/components/admin/HolidaysClient";
import { listHolidays, type Holiday } from "@/lib/api-client";
import { getServerCookieHeader, requireServerUser } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export default async function AdminHolidaysPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const currentUser = await requireServerUser(locale, ["ADMIN"]);
  const t = await getTranslations("adminHolidays");

  let initialHolidays: Holiday[] = [];
  let initialError: string | null = null;

  try {
    const cookieHeader = await getServerCookieHeader();
    const res = await listHolidays({}, cookieHeader);
    if (res.ok && "items" in res.data) {
      initialHolidays = res.data.items;
    } else {
      initialError = t("errors.loadFailed");
    }
  } catch {
    initialError = t("errors.loadFailed");
  }

  return (
    <AppShell user={currentUser}>
      <HolidaysClient
        initialHolidays={initialHolidays}
        initialError={initialError}
      />
    </AppShell>
  );
}
