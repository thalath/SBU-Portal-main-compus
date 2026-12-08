import { getTranslations, setRequestLocale } from "next-intl/server";
import { AppShell } from "@/components/AppShell";
import { ImportsClient } from "@/components/admin/ImportsClient";
import { listImportJobs, type CsvImportJobSummary } from "@/lib/api-client";
import { getServerCookieHeader, requireServerUser } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export default async function AdminImportsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const currentUser = await requireServerUser(locale, ["ADMIN"]);
  const t = await getTranslations("adminImports");

  let initialJobs: CsvImportJobSummary[] = [];
  let initialError: string | null = null;

  try {
    const cookieHeader = await getServerCookieHeader();
    const res = await listImportJobs(25, cookieHeader);
    if (res.ok && "items" in res.data) {
      initialJobs = res.data.items;
    } else {
      initialError = t("errors.loadFailed");
    }
  } catch {
    initialError = t("errors.loadFailed");
  }

  return (
    <AppShell user={currentUser}>
      <ImportsClient initialJobs={initialJobs} initialError={initialError} />
    </AppShell>
  );
}
