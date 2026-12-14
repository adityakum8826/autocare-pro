/** Local FastAPI HTTP client (http://127.0.0.1:8000) with Single-Admin Bearer token & file helpers. */

export const API_BASE = "http://127.0.0.1:8000";
const TOKEN_STORAGE_KEY = "autocare_admin_token";

export function getAuthToken(): string | null {
  return sessionStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setAuthToken(token: string | null): void {
  if (token) {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function parseErrorMessage(resp: Response): Promise<string> {
  try {
    const data = await resp.json();
    if (typeof data?.detail === "string") return data.detail;
    if (Array.isArray(data?.detail)) {
      return data.detail.map((e: { msg?: string }) => e.msg || "Validation error").join("; ");
    }
    return resp.statusText || "Request failed";
  } catch {
    return resp.statusText || `HTTP ${resp.status}`;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getAuthToken();
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const resp = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (resp.status === 401) {
    setAuthToken(null);
    window.dispatchEvent(new CustomEvent("autocare:locked"));
  }

  if (!resp.ok) {
    throw new ApiError(await parseErrorMessage(resp), resp.status);
  }

  if (resp.status === 204) {
    return undefined as T;
  }
  return (await resp.json()) as T;
}

export const api = {
  get: <T>(path: string) => apiRequest<T>(path, { method: "GET" }),
  post: <T>(path: string, body?: unknown) =>
    apiRequest<T>(path, {
      method: "POST",
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
  put: <T>(path: string, body?: unknown) =>
    apiRequest<T>(path, {
      method: "PUT",
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
  patch: <T>(path: string, body?: unknown) =>
    apiRequest<T>(path, {
      method: "PATCH",
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
  delete: <T>(path: string) => apiRequest<T>(path, { method: "DELETE" }),
  upload: <T>(path: string, file: File, fieldName = "file") => {
    const form = new FormData();
    form.append(fieldName, file);
    return apiRequest<T>(path, { method: "POST", body: form });
  },
};

/** Fetch a binary file (PDF / DOCX / XLSX / ZIP) with Admin Bearer auth and trigger browser open/download. */
export async function downloadProtectedFile(
  path: string,
  filename: string,
  openInNewTab = false
): Promise<void> {
  const token = getAuthToken();
  const headers = new Headers();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const resp = await fetch(`${API_BASE}${path}`, { headers });
  if (resp.status === 401) {
    setAuthToken(null);
    window.dispatchEvent(new CustomEvent("autocare:locked"));
    throw new ApiError("Application is locked.", 401);
  }
  if (!resp.ok) {
    throw new ApiError(await parseErrorMessage(resp), resp.status);
  }

  const blob = await resp.blob();
  const blobUrl = URL.createObjectURL(blob);

  if (openInNewTab) {
    window.open(blobUrl, "_blank", "noopener,noreferrer");
  } else {
    const link = document.createElement("a");
    link.href = blobUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
}