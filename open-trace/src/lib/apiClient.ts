export async function apiFetchJson<T = Record<string, unknown>>(
  url: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(url, init);
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const rawText = await res.text();

  const looksLikeHtml =
    rawText.trimStart().startsWith('<') ||
    contentType.includes('text/html');

  if (looksLikeHtml) {
    throw new Error(
      `API endpoint ${url} returned HTML instead of JSON (HTTP ${res.status}). Check server route configuration.`
    );
  }

  let data: unknown = null;
  if (rawText.trim()) {
    try {
      data = JSON.parse(rawText);
    } catch {
      throw new Error(
        `API endpoint ${url} returned invalid JSON (HTTP ${res.status}): ${rawText.slice(0, 120)}`
      );
    }
  }

  if (!res.ok) {
    const errMsg =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request to ${url} failed (HTTP ${res.status})`;
    throw new Error(errMsg);
  }

  return (data ?? {}) as T;
}
