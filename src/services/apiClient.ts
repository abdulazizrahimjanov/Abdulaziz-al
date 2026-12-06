const SESSION_STORAGE_KEY = 'abdulaziz_ai_session_token';

export function getStoredSessionToken(): string | null {
  try {
    return localStorage.getItem(SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredSessionToken(token: string): void {
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, token);
  } catch {
    // ignore storage errors
  }
}

export function clearStoredSessionToken(): void {
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export async function getAuthTokenOrThrow(): Promise<string> {
  const token = getStoredSessionToken();
  if (!token) {
    throw new Error("Tizimga kirmagansiz. Iltimos, login va parol bilan kiring.");
  }
  return token;
}

export async function authorizedFetch(
  input: string,
  init: RequestInit = {}
): Promise<Response> {
  const token = await getAuthTokenOrThrow();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  return fetch(input, {
    ...init,
    headers,
  });
}
