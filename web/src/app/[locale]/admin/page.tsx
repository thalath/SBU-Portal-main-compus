import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AppShell } from "@/components/AppShell";
import { requireServerUser } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const user = await requireServerUser(locale, ["ADMIN"]);
  const tShell = await getTranslations("shell");

  return (
    <AppShell user={user}>
      <div className="space-y-6">
        <section className="rounded-2xl border border-amber-200/80 bg-white p-6 shadow-xs sm:p-8">
          <h1 className="text-2xl font-bold text-stone-900">
            {tShell("adminTitle")}
          </h1>
          <p className="mt-2 text-sm text-stone-600">
            {tShell("adminSubtitle")}
          </p>
        </section>

        <section className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs">
            <h2 className="text-lg font-semibold text-stone-900">
              {tShell("manageUsersCardTitle")}
            </h2>
            <p className="mt-2 text-sm text-stone-600">
              {tShell("manageUsersCardDesc")}
            </p>
            <Link
              href={`/${locale}/admin/users`}
              className="mt-4 inline-flex items-center rounded-xl bg-amber-800 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-amber-900"
            >
              {tShell("openUsersButton")}
            </Link>
          </div>

          <div className="rounded-2xl border border-dashed border-stone-300 bg-stone-50/70 p-6">
            <p className="text-sm text-stone-600">
              {tShell("comingSoonNotice")}
            </p>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
