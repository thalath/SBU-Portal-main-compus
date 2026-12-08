import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getMe, type User, type UserRole } from "@/lib/api-client";

export function roleHomePath(role: UserRole): string {
  switch (role) {
    case "ADMIN":
      return "/admin";
    case "INSTRUCTOR":
      return "/instructor";
    case "STUDENT":
      return "/student";
  }
}

export async function getServerCookieHeader(): Promise<string> {
  const cookieStore = await cookies();
  return cookieStore
    .getAll()
    .map((c) => `${c.name}=${c.value}`)
    .join("; ");
}

export async function requireServerUser(
  locale: string,
  allowedRoles?: readonly UserRole[],
  options: { allowMustChangePassword?: boolean } = {},
): Promise<User> {
  const cookieHeader = await getServerCookieHeader();
  if (!cookieHeader.includes("sbu_access=")) {
    redirect(`/${locale}/login`);
  }

  let user: User | null = null;
  try {
    const result = await getMe(cookieHeader);
    if (result.ok && "user" in result.data) {
      user = result.data.user;
    }
  } catch {
    user = null;
  }

  if (!user) {
    redirect(`/${locale}/login`);
  }

  if (user.must_change_password && !options.allowMustChangePassword) {
    redirect(`/${locale}/change-password`);
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    redirect(`/${locale}${roleHomePath(user.role)}`);
  }

  return user;
}
