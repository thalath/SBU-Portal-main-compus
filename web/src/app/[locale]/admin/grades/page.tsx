import { getTranslations, setRequestLocale } from "next-intl/server";
import { AppShell } from "@/components/AppShell";
import { AdminGradesClient } from "@/components/admin/AdminGradesClient";
import { listAdminSections, type SectionSummary } from "@/lib/api-client";
import { getServerCookieHeader, requireServerUser } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export default async function AdminGradesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const currentUser = await requireServerUser(locale, ["ADMIN"]);
  const t = await getTranslations("adminGrades");

  let initialSections: SectionSummary[] = [];
  let initialError: string | null = null;

  try {
    const cookieHeader = await getServerCookieHeader();
    const result = await listAdminSections({}, cookieHeader);
    if (result.ok && "items" in result.data) {
      initialSections = result.data.items;
    } else {
      initialError = t("loadError");
    }
  } catch {
    initialError = t("loadError");
  }

  return (
    <AppShell user={currentUser}>
      <AdminGradesClient
        initialSections={initialSections}
        initialError={initialError}
      />
    </AppShell>
  );
}
