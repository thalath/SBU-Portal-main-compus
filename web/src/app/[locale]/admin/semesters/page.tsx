import { getTranslations, setRequestLocale } from "next-intl/server";
import { AppShell } from "@/components/AppShell";
import { SemestersClient } from "@/components/admin/SemestersClient";
import { listSemesters, type Semester } from "@/lib/api-client";
import { getServerCookieHeader, requireServerUser } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export default async function AdminSemestersPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const currentUser = await requireServerUser(locale, ["ADMIN"]);
  const t = await getTranslations("adminSemesters");

  let initialSemesters: Semester[] = [];
  let initialError: string | null = null;

  try {
    const cookieHeader = await getServerCookieHeader();
    const res = await listSemesters({}, cookieHeader);
    if (res.ok && "items" in res.data) {
      initialSemesters = res.data.items;
    } else {
      initialError = t("errors.loadFailed");
    }
  } catch {
    initialError = t("errors.loadFailed");
  }

  return (
    <AppShell user={currentUser}>
      <SemestersClient
        initialSemesters={initialSemesters}
        initialError={initialError}
      />
    </AppShell>
  );
}
