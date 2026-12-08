import { getTranslations, setRequestLocale } from "next-intl/server";
import { AppShell } from "@/components/AppShell";
import { AcademicCatalogClient } from "@/components/admin/AcademicCatalogClient";
import { listFaculties, type Faculty } from "@/lib/api-client";
import { getServerCookieHeader, requireServerUser } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export default async function AdminFacultiesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const currentUser = await requireServerUser(locale, ["ADMIN"]);
  const t = await getTranslations("adminAcademic");

  let initialFaculties: Faculty[] = [];
  let initialError: string | null = null;

  try {
    const cookieHeader = await getServerCookieHeader();
    const res = await listFaculties({}, cookieHeader);
    if (res.ok && "items" in res.data) {
      initialFaculties = res.data.items;
    } else {
      initialError = t("errors.loadFailed");
    }
  } catch {
    initialError = t("errors.loadFailed");
  }

  return (
    <AppShell user={currentUser}>
      <AcademicCatalogClient
        tab="faculties"
        initialFaculties={initialFaculties}
        initialError={initialError}
      />
    </AppShell>
  );
}
