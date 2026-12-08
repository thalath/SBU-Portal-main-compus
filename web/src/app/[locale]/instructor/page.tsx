import { getTranslations, setRequestLocale } from "next-intl/server";
import { AppShell } from "@/components/AppShell";
import { requireServerUser } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export default async function InstructorDashboardPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const user = await requireServerUser(locale, ["INSTRUCTOR"]);
  const tShell = await getTranslations("shell");

  return (
    <AppShell user={user}>
      <section className="rounded-2xl border border-amber-200/80 bg-white p-6 shadow-xs sm:p-8">
        <h1 className="text-2xl font-bold text-stone-900">
          {tShell("instructorTitle")}
        </h1>
        <p className="mt-2 text-sm text-stone-600">
          {tShell("instructorSubtitle")}
        </p>
        <p className="mt-4 rounded-xl border border-dashed border-stone-300 bg-stone-50 px-4 py-3 text-sm text-stone-600">
          {tShell("comingSoonNotice")}
        </p>
      </section>
    </AppShell>
  );
}
