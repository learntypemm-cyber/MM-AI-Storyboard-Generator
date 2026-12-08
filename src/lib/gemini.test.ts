import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_GEMINI_MODEL,
  generateJson,
  listGeminiModels,
  pickRecommendedGeminiModel,
  probeGeminiModel,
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

    expect(pickRecommendedGeminiModel([
      { id: "gemini-2.5-flash", displayName: "Gemini 2.5 Flash" },
      { id: "gemini-4-neon", displayName: "Gemini 4 Neon" },
      { id: "gemini-3.1-flash-lite", displayName: "Gemini 3.1 Flash Lite" },
      { id: "gemini-3.5-flash", displayName: "Gemini 3.5 Flash" },
    ])?.id).toBe("gemini-3.5-flash");
  });
});

describe("generateJson server proxy client", () => {
  it("posts prompt and model to /api/gemini/generate-json and returns parsed data", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({
      data: { ok: true },
      modelUsed: DEFAULT_GEMINI_MODEL,
    }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(generateJson<{ ok: boolean }>(DEFAULT_GEMINI_MODEL, "Return JSON."))
      .resolves.toEqual({ ok: true });

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe("/api/gemini/generate-json");
    const request = fetchMock.mock.calls[0]?.[1];
    expect(request?.body).toBeTruthy();
    const body = JSON.parse(String(request?.body));
    expect(body.model).toBe(DEFAULT_GEMINI_MODEL);
    expect(body.prompt).toBe("Return JSON.");
  });

  it("propagates server errors cleanly when the backend rejects a request", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      error: "Gemini reached the output token limit (65,536 tokens) before finishing the JSON.",
    }), { status: 502, headers: { "Content-Type": "application/json" } })));

    await expect(generateJson(DEFAULT_GEMINI_MODEL, "Return a large JSON object."))
      .rejects.toThrow(/output token limit \(65,536 tokens\)/);
  });

  it("dispatches gemini-model-fallback when the server automatically switches to a supported model", async () => {
    const events: string[] = [];
    const listener = (event: Event) => {
      events.push((event as CustomEvent<string>).detail);
    };
    const fakeWindow = new EventTarget();
    fakeWindow.addEventListener("gemini-model-fallback", listener);
    vi.stubGlobal("window", fakeWindow);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      data: { recovered: true },
      modelUsed: "gemini-2.5-flash",
    }), { status: 200, headers: { "Content-Type": "application/json" } })));

    await expect(generateJson<{ recovered: boolean }>("gemini-3.8-flash", "Return JSON."))
      .resolves.toEqual({ recovered: true });
    expect(events).toEqual(["gemini-2.5-flash"]);
  });

  it("loads models and probes models via server /api/gemini/* endpoints", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === "/api/gemini/models") {
        return new Response(JSON.stringify({
          models: [{ id: "gemini-4-hydrogen", displayName: "Gemini 4 Flash" }],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        modelId: "gemini-4-hydrogen",
        displayName: "gemini-4-hydrogen",
        status: "ready",
        message: "Live text-generation test succeeded.",
        durationMs: 12,
      }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(listGeminiModels()).resolves.toEqual([{ id: "gemini-4-hydrogen", displayName: "Gemini 4 Flash" }]);
    const probe = await probeGeminiModel("gemini-4-hydrogen");
    expect(probe.status).toBe("ready");
    expect(String(fetchMock.mock.calls[1]?.[0])).toBe("/api/gemini/probe");
  });

  it("reports a clear error when a proxy returns an HTML fallback page", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<!doctype html><title>Starting Server...</title>", {
      status: 200,
      headers: { "Content-Type": "text/html" },
    })));

    await expect(generateJson(DEFAULT_GEMINI_MODEL, "Return JSON."))
      .rejects.toThrow(/HTML fallback page/i);
  });

  it("keeps the saved model and emits gemini-model-recovered when the server uses timeout or overload fallback", async () => {
    const fallbackEvents: string[] = [];
    const recoveredEvents: Array<{ requestedModel: string; modelUsed: string; reason: string }> = [];
    const fakeWindow = new EventTarget();
    fakeWindow.addEventListener("gemini-model-fallback", (event: Event) => {
      fallbackEvents.push((event as CustomEvent<string>).detail);
    });
    fakeWindow.addEventListener("gemini-model-recovered", (event: Event) => {
      recoveredEvents.push((event as CustomEvent<{ requestedModel: string; modelUsed: string; reason: string }>).detail);
    });
    vi.stubGlobal("window", fakeWindow);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      data: { recovered: true },
      modelUsed: "gemini-3.5-flash",
      fallbackReason: "timeout",
    }), { status: 200, headers: { "Content-Type": "application/json" } })));

    await expect(generateJson<{ recovered: boolean }>("gemini-4-hydrogen", "Return JSON."))
      .resolves.toEqual({ recovered: true });
    expect(fallbackEvents).toEqual([]);
    expect(recoveredEvents).toEqual([
      { requestedModel: "gemini-4-hydrogen", modelUsed: "gemini-3.5-flash", reason: "timeout" },
    ]);
  });

  it("forwards AbortSignal to /api/gemini/probe and rethrows abort errors", async () => {
    const controller = new AbortController();
    let capturedSignal: AbortSignal | undefined;
    vi.stubGlobal("fetch", vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      capturedSignal = init?.signal ?? undefined;
      return await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
      });
    }));

    const pending = probeGeminiModel("gemini-4-hydrogen", controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(capturedSignal).toBe(controller.signal);
    expect(capturedSignal?.aborted).toBe(true);
  });

  it("deduplicates duplicate model IDs returned by /api/gemini/models", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      models: [
        { id: "gemini-4-hydrogen", displayName: "Gemini 4 Hydrogen" },
        { id: "gemini-4-hydrogen", displayName: "Gemini 4 Hydrogen Duplicate" },
        { id: "gemini-4-neon", displayName: "Gemini 4 Neon" },
      ],
    }), { status: 200, headers: { "Content-Type": "application/json" } })));

    await expect(listGeminiModels()).resolves.toEqual([
      { id: "gemini-4-hydrogen", displayName: "Gemini 4 Hydrogen" },
      { id: "gemini-4-neon", displayName: "Gemini 4 Neon" },
    ]);
  });

  it("normalizes and recommends Radium models when RADIUM_API_KEY models are returned", async () => {
    const { isRadiumModelId, normalizeGeminiModelName } = await import("./gemini");
    expect(isRadiumModelId("radium:clarke-1.0")).toBe(true);
    expect(isRadiumModelId("hal-2.0")).toBe(true);
    expect(isRadiumModelId("gemini-4-hydrogen")).toBe(false);
    expect(normalizeGeminiModelName("radium:hal-2.0")).toBe("radium:hal-2.0");
    expect(normalizeGeminiModelName("clarke-1.0")).toBe("radium:clarke-1.0");
    expect(() => normalizeGeminiModelName("radium:../secret")).toThrow(/Invalid Radium model/i);

    expect(pickRecommendedGeminiModel([
      { id: "radium:tycho-1.0", displayName: "Radium Tycho 1.0", provider: "radium" },
      { id: "radium:clarke-1.0", displayName: "Radium Clarke 1.0", provider: "radium" },
    ])?.id).toBe("radium:clarke-1.0");
  });

  it("normalizes and recommends OpenRouter models including :free variants while blocking invalid paths", async () => {
    const {
      DEFAULT_OPENROUTER_MODEL,
      fetchGeminiStatus,
      isOpenRouterModelId,
      normalizeGeminiModelName,
    } = await import("./gemini");

    expect(isOpenRouterModelId(DEFAULT_OPENROUTER_MODEL)).toBe(true);
    expect(isOpenRouterModelId("gemini-3.5-flash")).toBe(false);
    expect(normalizeGeminiModelName("openrouter:google/gemini-2.5-flash")).toBe("openrouter:google/gemini-2.5-flash");
    expect(normalizeGeminiModelName("openrouter:meta-llama/llama-3.3-70b-instruct:free")).toBe("openrouter:meta-llama/llama-3.3-70b-instruct:free");
    expect(() => normalizeGeminiModelName("openrouter:../secret")).toThrow(/Invalid OpenRouter model/i);
    expect(() => normalizeGeminiModelName("openrouter:invalid-without-slash")).toThrow(/Invalid OpenRouter model/i);

    expect(pickRecommendedGeminiModel([
      { id: "openrouter:deepseek/deepseek-chat-v3-0324", displayName: "OpenRouter · DeepSeek V3", provider: "openrouter" },
      { id: DEFAULT_OPENROUTER_MODEL, displayName: "OpenRouter · Gemini 2.5 Flash", provider: "openrouter" },
    ])?.id).toBe(DEFAULT_OPENROUTER_MODEL);

    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      configured: true,
      geminiConfigured: false,
      radiumConfigured: false,
      openrouterConfigured: true,
      defaultModel: DEFAULT_OPENROUTER_MODEL,
      imageModel: "gemini-nano-banana-2.1",
    }), { status: 200, headers: { "Content-Type": "application/json" } })));

    const status = await fetchGeminiStatus();
    expect(status.openrouterConfigured).toBe(true);
    expect(status.defaultModel).toBe(DEFAULT_OPENROUTER_MODEL);
  });
});
