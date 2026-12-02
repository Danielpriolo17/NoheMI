const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, unknown> | null,
    public readonly isNetworkError = false,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  token?: string | null;
  timeoutMs?: number;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? 8000,
  );

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  const authToken =
    options.token ??
    (typeof window !== 'undefined'
      ? localStorage.getItem('nohemi_access_token')
      : null);

  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });

    const contentType = response.headers.get('content-type') ?? '';
    const data = contentType.includes('application/json')
      ? ((await response.json()) as Record<string, unknown>)
      : null;

    if (!response.ok) {
      const code =
        typeof data?.code === 'string' ? data.code : `HTTP_${response.status}`;
      const message =
        typeof data?.message === 'string'
          ? data.message
          : Array.isArray(data?.message)
            ? data.message.join(' | ')
            : `Error HTTP ${response.status}`;

      if (code === 'SESSION_IDLE_EXPIRED' && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('nohemi:session-idle-expired'));
      }

      throw new ApiError(
        response.status,
        code,
        message,
        (data?.details as Record<string, unknown> | null) ?? null,
        false,
      );
    }

    return data as T;
  } catch (error: unknown) {
    if (error instanceof ApiError) {
      throw error;
    }

    throw new ApiError(
      0,
      'NETWORK_OFFLINE',
      'Sin conexión con el servidor central. Modo contingencia offline disponible.',
      null,
      true,
    );
  } finally {
    clearTimeout(timeout);
  }
}