import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AppShell } from "@/components/AppShell";
import { SectionRosterClient } from "@/components/SectionRosterClient";
import {
  getSectionRoster,
  type SectionRosterResponse,
} from "@/lib/api-client";
import { getServerCookieHeader, requireServerUser } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export default async function InstructorSectionRosterPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const currentUser = await requireServerUser(locale, ["INSTRUCTOR"]);
  const t = await getTranslations("sectionRoster");

  let data: SectionRosterResponse | null = null;
  let isNotFound = false;
  let loadError: string | null = null;

  try {
    const cookieHeader = await getServerCookieHeader();
    const res = await getSectionRoster(id, { include_dropped: false }, cookieHeader);
    if (res.status === 404 || res.status === 403) {
      isNotFound = true;
    } else if (res.ok && "roster" in res.data) {
      data = res.data;
    } else {
      loadError = t("loadError");
    }
  } catch {
    loadError = t("loadError");
  }

  if (isNotFound) {
    notFound();
  }

  return (
    <AppShell user={currentUser}>
      {data ? (
        <SectionRosterClient role="INSTRUCTOR" initialData={data} />
      ) : (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
          {loadError ?? t("loadError")}
        </div>
      )}
    </AppShell>
  );
}
