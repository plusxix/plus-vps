import { handleStaticApiRequest } from './staticFallback';

let inMemoryToken: string | null = null;
let staticModeDetected: boolean | null =
  typeof window !== 'undefined' &&
  (window.location.hostname.endsWith('.github.io') || window.location.protocol === 'file:')
    ? true
    : null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  data?: Record<string, unknown>;

  constructor(message: string, status: number, code?: string, data?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

async function runStatic(url: string, options: RequestInit): Promise<unknown> {
  try {
    return await handleStaticApiRequest(url, options, inMemoryToken);
  } catch (err) {
    const e = err as { __staticError?: boolean; message?: string; status?: number; code?: string };
    if (e && e.__staticError) {
      throw new ApiError(e.message || 'Error', e.status || 400, e.code);
    }
    throw err;
  }
}

export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  if (staticModeDetected === true) {
    return (await runStatic(url, options)) as T;
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'PlusVpsClient',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }

  try {
    const res = await fetch(url, {
      ...options,
      headers,
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      // Static hosting (e.g. GitHub Pages returning 404 HTML for /api/*)
      staticModeDetected = true;
      return (await runStatic(url, options)) as T;
    }

    staticModeDetected = false;
    const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;

    if (!res.ok) {
      const message =
        (typeof payload.error === 'string' && payload.error) ||
        (typeof payload.message === 'string' && payload.message) ||
        `Request failed (${res.status})`;
      throw new ApiError(
        message,
        res.status,
        typeof payload.code === 'string' ? payload.code : undefined,
        payload
      );
    }

    return payload as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io')) {
      staticModeDetected = true;
      return (await runStatic(url, options)) as T;
    }
    throw err;
  }
}
