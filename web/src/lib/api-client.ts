import type { paths } from "./api-types";

export type HealthResponse =
  paths["/api/v1/health"]["get"]["responses"][200]["content"]["application/json"];
export type HealthErrorResponse =
  paths["/api/v1/health"]["get"]["responses"][503]["content"]["application/json"];
export type CampusSummary = HealthResponse["campus"];

export interface ApiResult<T> {
  ok: boolean;
  status: number;
  data: T;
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
  init: RequestInit = {},
): Promise<ApiResult<T>> {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${getApiBaseUrl()}${normalizedPath}`;

  const response = await fetch(url, {
    credentials: "include",
    cache: "no-store",
    ...init,
    headers: {
      Accept: "application/json",
      ...init.headers,
    },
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
