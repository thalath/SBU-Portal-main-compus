import { getTranslations, setRequestLocale } from "next-intl/server";
import { AppShell } from "@/components/AppShell";
import { AuditLogsClient } from "@/components/admin/AuditLogsClient";
import {
  listAuditLogs,
  type AuditLogListResponse,
} from "@/lib/api-client";
import { getServerCookieHeader, requireServerUser } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

const EMPTY_RESPONSE: AuditLogListResponse = {
  items: [],
  total: 0,
  page: 1,
  page_size: 25,
  total_pages: 0,
};

export default async function AdminAuditLogsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const currentUser = await requireServerUser(locale, ["ADMIN"]);
  const t = await getTranslations("adminAuditLogs");

  let initialData: AuditLogListResponse = EMPTY_RESPONSE;
  let initialError: string | null = null;

  try {
    const cookieHeader = await getServerCookieHeader();
    const res = await listAuditLogs({ page: 1, page_size: 25 }, cookieHeader);
    if (res.ok && "items" in res.data) {
      initialData = res.data;
    } else {
      initialError = t("loadError");
    }
  } catch {
    initialError = t("loadError");
  }

  return (
    <AppShell user={currentUser}>
      <AuditLogsClient
        initialData={initialData}
        initialError={initialError}
      />
    </AppShell>
  );
}
