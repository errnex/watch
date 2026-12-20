import { describe, expect, it } from "vitest";
import { readApiJson } from "../lib/api-client";

function response(body: string, init: ResponseInit = {}): Response {
  return new Response(body, init);
}

describe("readApiJson", () => {
  it("parses successful JSON payloads", async () => {
    const data = await readApiJson<{ approvals: unknown[] }>(
      response(JSON.stringify({ approvals: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    expect(data.approvals).toEqual([]);
  });

  it("surfaces JSON error messages from failed responses", async () => {
    await expect(
      readApiJson(
        response(JSON.stringify({ error: "Scan failed." }), {
          status: 500,
          headers: { "content-type": "application/json" },
        }),
      ),
    ).rejects.toThrow("Scan failed.");
  });

  it("does not throw a JSON parse error for Vercel plain-text failures", async () => {
    await expect(
      readApiJson(
        response("An error occurred with your deployment", {
          status: 500,
          headers: { "content-type": "text/plain" },
        }),
      ),
    ).rejects.toThrow(/An error occurred with your deployment/);
  });
});
