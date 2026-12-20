export async function readApiJson<T>(response: Response): Promise<T> {
  const contentType = response.headers.get("content-type") || "";
  const text = await response.text();
  const trimmed = text.trim();
  const looksJson =
    contentType.includes("application/json") ||
    trimmed.startsWith("{") ||
    trimmed.startsWith("[");

  if (!looksJson) {
    const snippet = trimmed.replace(/\s+/g, " ").slice(0, 180);
    throw new Error(
      snippet
        ? `Server returned a non-JSON response (${response.status}): ${snippet}`
        : `Server returned a non-JSON response (${response.status}).`,
    );
  }

  let data: T & { error?: string };
  try {
    data = JSON.parse(trimmed) as T & { error?: string };
  } catch {
    throw new Error(`Server returned invalid JSON (${response.status}).`);
  }

  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status}).`);
  }
  return data;
}
