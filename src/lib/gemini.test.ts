import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_GEMINI_MODEL,
  generateJson,
  pickRecommendedGeminiModel,
  resolveStoredGeminiModel,
} from "./gemini";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Gemini model helpers", () => {
  it("migrates empty or unsupported legacy default models to DEFAULT_GEMINI_MODEL", () => {
    expect(resolveStoredGeminiModel(null)).toBe(DEFAULT_GEMINI_MODEL);
    expect(resolveStoredGeminiModel("")).toBe(DEFAULT_GEMINI_MODEL);
    expect(resolveStoredGeminiModel("gemini-3.8-flash")).toBe(DEFAULT_GEMINI_MODEL);
    expect(resolveStoredGeminiModel("  gemini-3.8-flash  ")).toBe(DEFAULT_GEMINI_MODEL);
    expect(resolveStoredGeminiModel("gemini-2.5-flash")).toBe("gemini-2.5-flash");
  });

  it("recommends DEFAULT_GEMINI_MODEL first, then stable non-deprecated Flash models", () => {
    expect(pickRecommendedGeminiModel([
      { id: "gemini-2.0-flash", displayName: "Gemini 2.0 Flash" },
      { id: "gemini-2.5-flash", displayName: "Gemini 2.5 Flash" },
      { id: DEFAULT_GEMINI_MODEL, displayName: "Gemini 4 Flash" },
    ])?.id).toBe(DEFAULT_GEMINI_MODEL);

    expect(pickRecommendedGeminiModel([
      { id: "gemini-2.0-flash", displayName: "Gemini 2.0 Flash" },
      { id: "gemini-2.5-pro-preview", displayName: "Gemini 2.5 Pro Preview" },
      { id: "gemini-2.5-flash", displayName: "Gemini 2.5 Flash" },
    ])?.id).toBe("gemini-2.5-flash");
  });
});

describe("generateJson", () => {
  it("requests the high model output limit and parses valid JSON", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({
      candidates: [{
        finishReason: "STOP",
        content: { parts: [{ text: JSON.stringify({ ok: true }) }] },
      }],
    }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(generateJson<{ ok: boolean }>("test-key", DEFAULT_GEMINI_MODEL, "Return JSON."))
      .resolves.toEqual({ ok: true });

    const request = fetchMock.mock.calls[0]?.[1];
    expect(request?.body).toBeTruthy();
    const body = JSON.parse(String(request?.body));
    expect(body.generationConfig.maxOutputTokens).toBe(65536);
    expect(body.generationConfig.responseMimeType).toBe("application/json");
  });

  it("reports the increased output limit when Gemini truncates JSON", async () => {
    vi.stubGlobal("fetch", vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({
      candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{ text: '{"partial":' }] } }],
    }), { status: 200, headers: { "Content-Type": "application/json" } })));

    await expect(generateJson("test-key", DEFAULT_GEMINI_MODEL, "Return a large JSON object."))
      .rejects.toThrow(/output token limit \(65,536 tokens\)/);
  });

  it("automatically falls back to a discovered supported model when generateContent is disabled for the requested model", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("gemini-3.8-flash:generateContent")) {
        return new Response(JSON.stringify({
          error: { message: "PROXY_GENERATION_DISABLED: generateContent is not supported" },
        }), { status: 400, headers: { "Content-Type": "application/json" } });
      }
      if (url.includes("/v1beta/models?")) {
        return new Response(JSON.stringify({
          models: [
            { name: "models/gemini-2.5-flash", displayName: "Gemini 2.5 Flash", supportedGenerationMethods: ["generateContent"] },
            { name: "models/gemini-2.5-pro", displayName: "Gemini 2.5 Pro", supportedGenerationMethods: ["generateContent"] },
          ],
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (url.includes("gemini-2.5-flash:generateContent")) {
        return new Response(JSON.stringify({
          candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify({ recovered: true }) }] } }],
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return new Response("Unexpected request: " + url, { status: 500 });
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(generateJson<{ recovered: boolean }>("test-key", "gemini-3.8-flash", "Return JSON."))
      .resolves.toEqual({ recovered: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("still throws a clear settings error if fallback model discovery finds no alternative", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/v1beta/models?")) {
        return new Response(JSON.stringify({ models: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({
        error: { message: "PROXY_GENERATION_DISABLED: generateContent is not supported" },
      }), { status: 400 });
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(generateJson("test-key", "gemini-3.8-flash", "Return JSON."))
      .rejects.toThrow(/Requested model: "gemini-3\.8-flash"/);
  });
});
