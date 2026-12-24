export class HttpStatusError extends Error {
  constructor(public readonly status: number) {
    super(String(status));
    this.name = 'HttpStatusError';
  }
}

export async function sendJson(
  url: string,
  method: 'PUT' | 'PATCH' | 'POST',
  body: unknown,
  keepalive = false
): Promise<Response> {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    keepalive,
  });
  if (!response.ok) throw new HttpStatusError(response.status);
  return response;
}
