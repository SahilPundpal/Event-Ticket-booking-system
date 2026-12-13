const key = 'eventora.token';
export type Session = {
  token: string;
  role: 'USER' | 'ADMIN';
  expires: number;
};

export function readSession(
  token = sessionStorage.getItem(key),
): Session | null {
  if (!token) return null;
  try {
    // This only drives navigation. The API verifies every protected request.
    const encoded = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { sub, role, exp } = JSON.parse(atob(encoded));
    if (
      typeof sub === 'string' &&
      (role === 'ADMIN' || role === 'USER') &&
      Number.isSafeInteger(exp) &&
      exp * 1000 > Date.now()
    )
      return { token, role, expires: exp * 1000 };
  } catch {
    return null;
  }
  return null;
}

export function saveSession(session: Session | null) {
  if (session) sessionStorage.setItem(key, session.token);
  else sessionStorage.removeItem(key);
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function api<T>(
  path: string,
  options: { method?: string; body?: object; signal?: AbortSignal } = {},
): Promise<T> {
  const { method = 'GET', body, signal } = options;
  const headers: Record<string, string> = {};
  if (body) headers['Content-Type'] = 'application/json';
  const token = path.startsWith('/auth/') ? null : sessionStorage.getItem(key);
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch('/api' + path, {
    method,
    signal,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (
    response.status === 401 &&
    token &&
    token === sessionStorage.getItem(key)
  ) {
    window.dispatchEvent(new Event('eventora:expired'));
  }
  if (!response.ok || !data)
    throw new ApiError(
      response.status < 500 && typeof data?.error === 'string'
        ? data.error
        : 'The service is unavailable. Please try again.',
      response.status,
    );
  return data;
}

export function message(error: unknown) {
  return error instanceof ApiError
    ? error.message
    : 'Could not connect. Check your connection and try again.';
}
