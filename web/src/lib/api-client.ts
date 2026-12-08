import type { components, paths } from "./api-types";

export type HealthResponse =
  paths["/api/v1/health"]["get"]["responses"][200]["content"]["application/json"];
export type HealthErrorResponse =
  paths["/api/v1/health"]["get"]["responses"][503]["content"]["application/json"];
export type CampusSummary = HealthResponse["campus"];

export type UserRole = components["schemas"]["UserRole"];
export type LocaleCode = components["schemas"]["LocaleCode"];
export type User = components["schemas"]["User"];
export type UserResponse = components["schemas"]["UserResponse"];
export type UserListResponse = components["schemas"]["UserListResponse"];
export type StatusOkResponse = components["schemas"]["StatusOkResponse"];
export type ErrorResponse = components["schemas"]["ErrorResponse"];
export type ValidationErrorResponse =
  components["schemas"]["ValidationErrorResponse"];
export type ApiErrorResponse = ErrorResponse | ValidationErrorResponse;

export type LoginRequest = components["schemas"]["LoginRequest"];
export type ChangePasswordRequest =
  components["schemas"]["ChangePasswordRequest"];
export type PreferencesUpdateRequest =
  components["schemas"]["PreferencesUpdateRequest"];
export type CreateUserRequest = components["schemas"]["CreateUserRequest"];
export type UpdateUserRequest = components["schemas"]["UpdateUserRequest"];

export interface ApiResult<T> {
  ok: boolean;
  status: number;
  data: T;
}

export interface ApiFetchOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  cookieHeader?: string;
}

export function getApiBaseUrl(): string {
  if (typeof window !== "undefined") {
    return "";
  }
  const raw = (process.env.INTERNAL_API_URL ?? "http://api:5000")
    .trim()
    .replace(/\/+$/, "");
  if (/^https?:\/\//i.test(raw)) {
    return raw;
  }
  return `http://${raw}`;
}

export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {},
): Promise<ApiResult<T>> {
  const { body, cookieHeader, headers: extraHeaders, ...rest } = options;
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${getApiBaseUrl()}${normalizedPath}`;

  const headers: Record<string, string> = {
    Accept: "application/json",
  };

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (cookieHeader) {
    headers["Cookie"] = cookieHeader;
  }
  if (extraHeaders) {
    const incoming = new Headers(extraHeaders);
    incoming.forEach((value, key) => {
      headers[key] = value;
    });
  }

  const response = await fetch(url, {
    credentials: "include",
    cache: "no-store",
    ...rest,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = (await response.json()) as T;
  return {
    ok: response.ok,
    status: response.status,
    data,
  };
}

export async function getHealth(): Promise<
  ApiResult<HealthResponse | HealthErrorResponse>
> {
  return apiFetch<HealthResponse | HealthErrorResponse>("/api/v1/health");
}

export async function login(
  payload: LoginRequest,
): Promise<ApiResult<UserResponse | ApiErrorResponse>> {
  return apiFetch<UserResponse | ApiErrorResponse>("/api/v1/auth/login", {
    method: "POST",
    body: payload,
  });
}

export async function refreshSession(
  cookieHeader?: string,
): Promise<ApiResult<UserResponse | ErrorResponse>> {
  return apiFetch<UserResponse | ErrorResponse>("/api/v1/auth/refresh", {
    method: "POST",
    cookieHeader,
  });
}

export async function logout(): Promise<ApiResult<StatusOkResponse>> {
  return apiFetch<StatusOkResponse>("/api/v1/auth/logout", {
    method: "POST",
  });
}

export async function getMe(
  cookieHeader?: string,
): Promise<ApiResult<UserResponse | ErrorResponse>> {
  return apiFetch<UserResponse | ErrorResponse>("/api/v1/auth/me", {
    method: "GET",
    cookieHeader,
  });
}

export async function changePassword(
  payload: ChangePasswordRequest,
): Promise<ApiResult<UserResponse | ApiErrorResponse>> {
  return apiFetch<UserResponse | ApiErrorResponse>(
    "/api/v1/auth/change-password",
    {
      method: "POST",
      body: payload,
    },
  );
}

export async function updatePreferences(
  payload: PreferencesUpdateRequest,
): Promise<ApiResult<UserResponse | ApiErrorResponse>> {
  return apiFetch<UserResponse | ApiErrorResponse>(
    "/api/v1/auth/me/preferences",
    {
      method: "PATCH",
      body: payload,
    },
  );
}

export interface ListUsersFilters {
  role?: UserRole;
  is_active?: boolean;
  q?: string;
}

export async function listUsers(
  filters: ListUsersFilters = {},
  cookieHeader?: string,
): Promise<ApiResult<UserListResponse | ErrorResponse>> {
  const params = new URLSearchParams();
  if (filters.role) {
    params.set("role", filters.role);
  }
  if (filters.is_active !== undefined) {
    params.set("is_active", String(filters.is_active));
  }
  if (filters.q && filters.q.trim()) {
    params.set("q", filters.q.trim());
  }
  const query = params.toString();
  const path = query ? `/api/v1/admin/users?${query}` : "/api/v1/admin/users";
  return apiFetch<UserListResponse | ErrorResponse>(path, {
    method: "GET",
    cookieHeader,
  });
}

export async function createUser(
  payload: CreateUserRequest,
): Promise<ApiResult<UserResponse | ApiErrorResponse>> {
  return apiFetch<UserResponse | ApiErrorResponse>("/api/v1/admin/users", {
    method: "POST",
    body: payload,
  });
}

export async function updateUser(
  userId: string,
  payload: UpdateUserRequest,
): Promise<ApiResult<UserResponse | ApiErrorResponse>> {
  return apiFetch<UserResponse | ApiErrorResponse>(
    `/api/v1/admin/users/${encodeURIComponent(userId)}`,
    {
      method: "PATCH",
      body: payload,
    },
  );
}
