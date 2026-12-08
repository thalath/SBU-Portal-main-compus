import { getTranslations, setRequestLocale } from "next-intl/server";
import { AppShell } from "@/components/AppShell";
import { UserManagementClient } from "@/components/admin/UserManagementClient";
import { listUsers, type User } from "@/lib/api-client";
import { getServerCookieHeader, requireServerUser } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const currentUser = await requireServerUser(locale, ["ADMIN"]);
  const tAdminUsers = await getTranslations("adminUsers");

  let initialUsers: User[] = [];
  let initialError: string | null = null;

  try {
    const cookieHeader = await getServerCookieHeader();
    const result = await listUsers({}, cookieHeader);
    if (result.ok && "items" in result.data) {
      initialUsers = result.data.items;
    } else {
      initialError = tAdminUsers("loadError");
    }
  } catch {
    initialError = tAdminUsers("loadError");
  }

  return (
    <AppShell user={currentUser}>
      <UserManagementClient
        initialUsers={initialUsers}
        currentUserId={currentUser.id}
        initialError={initialError}
      />
    </AppShell>
  );
}
