// @vitest-environment node
import http from "node:http";
import type { AddressInfo } from "node:net";
import type { GoogleGenAI } from "@google/genai";
import { afterEach, describe, expect, it } from "vitest";
import { createApiApp, type CreateApiAppOptions } from "./server";

const servers: http.Server[] = [];

async function startTestServer(options: CreateApiAppOptions = {}): Promise<string> {
  const app = createApiApp(options);
  const server = http.createServer(app);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address() as AddressInfo;
  return `http://127.0.0.1:${address.port}`;
}

afterEach(async () => {
  while (servers.length) {
    const server = servers.pop()!;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

describe("server API hardening", () => {
  it("returns structured JSON 413 on oversized payloads instead of HTML", async () => {
    const baseUrl = await startTestServer({ bodyLimit: "200b" });
    const response = await fetch(baseUrl + "/api/gemini/generate-json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: "x".repeat(600) }),
    });
    expect(response.status).toBe(413);
    expect(response.headers.get("content-type")).toContain("application/json");
    const payload = await response.json() as { error?: string };
    expect(payload.error).toMatch(/too large/i);
  });

  it("returns structured JSON 400 on malformed JSON bodies instead of HTML", async () => {
    const baseUrl = await startTestServer();
    const response = await fetch(baseUrl + "/api/gemini/generate-json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{bad json",
    });
    expect(response.status).toBe(400);
    expect(response.headers.get("content-type")).toContain("application/json");
    const payload = await response.json() as { error?: string };
    expect(payload.error).toMatch(/malformed json/i);
  });

  it("returns JSON 404 for unknown /api routes and rejects SVG reference MIME types", async () => {
    const baseUrl = await startTestServer();
    const missing = await fetch(baseUrl + "/api/nonexistent");
    expect(missing.status).toBe(404);
    expect(missing.headers.get("content-type")).toContain("application/json");
    expect(await missing.json()).toEqual({ error: "API endpoint not found." });

    const svgRes = await fetch(baseUrl + "/api/gemini/generate-json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: "Hello",
        referenceImages: [{ mimeType: "image/svg+xml", data: "PHN2Zz48L3N2Zz4=" }],
      }),
    });
    expect(svgRes.status).toBe(400);
    const svgPayload = await svgRes.json() as { error?: string };
    expect(svgPayload.error).toMatch(/Invalid image MIME type/i);
  });

  it("times out hanging Gemini generate-json and probe requests and aborts their signals", async () => {
    let generateAborted = false;
    let probeAborted = false;
    let callCount = 0;

    const fakeClient = {
      models: {
        generateContent: async (params: { config?: { abortSignal?: AbortSignal } }) => {
          callCount += 1;
          const isProbe = callCount === 2;
          return await new Promise((_resolve, reject) => {
            params.config?.abortSignal?.addEventListener("abort", () => {
              if (isProbe) probeAborted = true;
              else generateAborted = true;
              reject(new Error("aborted"));
            }, { once: true });
          });
        },
      },
    } as unknown as GoogleGenAI;

    const baseUrl = await startTestServer({
      requestTimeoutMs: 60,
      probeTimeoutMs: 60,
      createClient: () => fakeClient,
    });

    const genRes = await fetch(baseUrl + "/api/gemini/generate-json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: "Write a story" }),
    });
    expect(genRes.status).toBe(500);
    expect(genRes.headers.get("content-type")).toContain("application/json");
    const genPayload = await genRes.json() as { error?: string };
    expect(genPayload.error).toMatch(/timed out/i);
    expect(generateAborted).toBe(true);

    const probeRes = await fetch(baseUrl + "/api/gemini/probe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "gemini-4-hydrogen" }),
    });
    expect(probeRes.status).toBe(200);
    const probePayload = await probeRes.json() as { status?: string; message?: string };
    expect(probePayload.status).toBe("error");
    expect(probePayload.message).toMatch(/timed out/i);
    expect(probeAborted).toBe(true);
  });

  it("probes the exact requested model ID without rewriting legacy defaults into duplicate gemini-4-hydrogen results", async () => {
    const probedModels: string[] = [];
    const fakeClient = {
      models: {
        generateContent: async (params: { model: string }) => {
          probedModels.push(params.model);
          return { text: "OK" };
        },
      },
    } as unknown as GoogleGenAI;

    const baseUrl = await startTestServer({ createClient: () => fakeClient });
    const res = await fetch(baseUrl + "/api/gemini/probe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "gemini-3.8-flash" }),
    });
    expect(res.status).toBe(200);
    const payload = await res.json() as { modelId?: string; status?: string };
    expect(probedModels).toEqual(["gemini-3.8-flash"]);
    expect(payload.modelId).toBe("gemini-3.8-flash");
    expect(payload.status).toBe("ready");
  });

  it("filters out image, omni, and retired 2.5 models from /api/gemini/models and prioritizes prompt-generation models", async () => {
    const fakeModels = [
      { name: "models/gemini-2.5-flash", displayName: "Gemini 2.5 Flash", supportedActions: ["generateContent"] },
      { name: "models/gemini-nano-banana-2.1", displayName: "Nano Banana 2.1", supportedActions: ["generateContent"] },
      { name: "models/gemini-omni-flash-preview", displayName: "Gemini Omni Flash Preview", supportedActions: ["generateContent"] },
      { name: "models/gemini-4-neon", displayName: "Gemini 4 Neon", supportedActions: ["generateContent"] },
      { name: "models/gemini-3.1-flash-lite", displayName: "Gemini 3.1 Flash Lite", supportedActions: ["generateContent"] },
      { name: "models/gemini-3.5-flash", displayName: "Gemini 3.5 Flash", supportedActions: ["generateContent"] },
      { name: "models/gemini-4-hydrogen", displayName: "Gemini 4 Hydrogen", supportedActions: ["generateContent"] },
    ];
    const fakeClient = {
      models: {
        list: async () => ({
          async *[Symbol.asyncIterator]() {
            for (const item of fakeModels) yield item;
          },
        }),
      },
    } as unknown as GoogleGenAI;

    const baseUrl = await startTestServer({ createClient: () => fakeClient });
    const res = await fetch(baseUrl + "/api/gemini/models");
    expect(res.status).toBe(200);
    const payload = await res.json() as { models: Array<{ id: string }> };
    expect(payload.models.map((item) => item.id)).toEqual([
      "gemini-3.5-flash",
      "gemini-3.1-flash-lite",
      "gemini-4-hydrogen",
      "gemini-4-neon",
    ]);
  });

  it("supports server-side RADIUM_API_KEY for status, models, probe, and generate-json", async () => {
    const capturedRequests: Array<{ url: string; auth: string | null; body?: unknown }> = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      capturedRequests.push({ url, auth: headers.get("Authorization"), body });

      if (url === "https://api.radium.cloud/v1/models") {
        return new Response(JSON.stringify({
          data: [{ id: "hal-2.0" }, { id: "clarke-1.0" }],
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (url === "https://api.radium.cloud/v1/chat/completions") {
        const isProbe = body?.max_tokens === 16;
        return new Response(JSON.stringify({
          choices: [{
            finish_reason: "stop",
            message: { content: isProbe ? "OK" : JSON.stringify({ title: "Radium Story", ok: true }) },
          }],
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return new Response("Not found", { status: 404 });
    };

    const baseUrl = await startTestServer({
      fetchFn: mockFetch,
      getApiKeys: () => ({ radiumApiKey: "rad-secret-token" }),
    });

    const statusPayload = await fetch(baseUrl + "/api/gemini/status").then((r) => r.json()) as {
      configured: boolean;
      geminiConfigured: boolean;
      radiumConfigured: boolean;
      defaultModel: string;
    };
    expect(statusPayload).toMatchObject({
      configured: true,
      geminiConfigured: false,
      radiumConfigured: true,
      defaultModel: "radium:clarke-1.0",
    });

    const modelsPayload = await fetch(baseUrl + "/api/gemini/models").then((r) => r.json()) as {
      models: Array<{ id: string; provider?: string }>;
    };
    expect(modelsPayload.models.map((item) => item.id)).toEqual([
      "radium:hal-2.0",
      "radium:clarke-1.0",
      "radium:tycho-1.0",
    ]);

    const probePayload = await fetch(baseUrl + "/api/gemini/probe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "radium:hal-2.0" }),
    }).then((r) => r.json()) as { modelId: string; status: string };
    expect(probePayload.modelId).toBe("radium:hal-2.0");
    expect(probePayload.status).toBe("ready");

    const genPayload = await fetch(baseUrl + "/api/gemini/generate-json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "radium:clarke-1.0",
        prompt: "Write JSON",
        referenceImages: [{ mimeType: "image/png", data: "aGVsbG8=" }],
      }),
    }).then((r) => r.json()) as { data: { title: string; ok: boolean }; modelUsed: string };

    expect(genPayload).toEqual({
      data: { title: "Radium Story", ok: true },
      modelUsed: "radium:clarke-1.0",
    });
    expect(capturedRequests.every((item) => item.auth === "Bearer rad-secret-token")).toBe(true);
    const genReqBody = capturedRequests[capturedRequests.length - 1]?.body as {
      model: string;
      response_format?: { type: string };
      messages: Array<{ role: string; content: unknown }>;
    };
    expect(genReqBody.model).toBe("clarke-1.0");
    expect(genReqBody.response_format).toEqual({ type: "json_object" });
    expect(Array.isArray(genReqBody.messages[1]?.content)).toBe(true);
  });

  it("returns 401 key error when RADIUM_API_KEY is missing or rejected", async () => {
    const baseUrl = await startTestServer({
      getApiKeys: () => ({}),
    });
    const probeRes = await fetch(baseUrl + "/api/gemini/probe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "radium:clarke-1.0" }),
    }).then((r) => r.json()) as { status: string; message: string };
    expect(probeRes.status).toBe("key-error");
    expect(probeRes.message).toMatch(/RADIUM_API_KEY/);
  });

  it("automatically falls back to a faster Gemini Flash model when the primary model times out", async () => {
    const calledModels: string[] = [];
    const fakeClient = {
      models: {
        list: async () => ({
          async *[Symbol.asyncIterator]() {
            yield { name: "models/gemini-4-hydrogen", displayName: "Gemini 4 Hydrogen", supportedActions: ["generateContent"] };
            yield { name: "models/gemini-3.5-flash", displayName: "Gemini 3.5 Flash", supportedActions: ["generateContent"] };
            yield { name: "models/gemini-3.5-flash-lite", displayName: "Gemini 3.5 Flash Lite", supportedActions: ["generateContent"] };
          },
        }),
        generateContent: async (params: { model: string; config?: { abortSignal?: AbortSignal } }) => {
          calledModels.push(params.model);
          if (params.model === "gemini-4-hydrogen") {
            return await new Promise((_resolve, reject) => {
              params.config?.abortSignal?.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
            });
          }
          return { text: JSON.stringify({ recovered: true, via: params.model }) };
        },
      },
    } as unknown as GoogleGenAI;

    const baseUrl = await startTestServer({
      requestTimeoutMs: 400,
      createClient: () => fakeClient,
    });

    const res = await fetch(baseUrl + "/api/gemini/generate-json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "gemini-4-hydrogen", prompt: "Write JSON" }),
    });
    expect(res.status).toBe(200);
    const payload = await res.json() as { data: { recovered: boolean; via: string }; modelUsed: string; fallbackReason?: string };
    expect(payload).toEqual({
      data: { recovered: true, via: "gemini-3.5-flash" },
      modelUsed: "gemini-3.5-flash",
      fallbackReason: "timeout",
    });
    expect(calledModels).toEqual(["gemini-4-hydrogen", "gemini-3.5-flash"]);
  });

  it("automatically falls back to a backup Radium model when the primary Radium model times out", async () => {
    const calledModels: string[] = [];
    const mockFetch: typeof fetch = async (input, init) => {
      if (String(input) === "https://api.radium.cloud/v1/chat/completions") {
        const body = JSON.parse(String(init?.body || "{}")) as { model: string };
        calledModels.push(body.model);
        if (body.model === "hal-2.0") {
          return await new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
          });
        }
        return new Response(JSON.stringify({
          choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ ok: true, model: body.model }) } }],
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return new Response("Not found", { status: 404 });
    };

    const baseUrl = await startTestServer({
      requestTimeoutMs: 400,
      fetchFn: mockFetch,
      getApiKeys: () => ({ radiumApiKey: "rad-secret-token" }),
    });

    const res = await fetch(baseUrl + "/api/gemini/generate-json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "radium:hal-2.0", prompt: "Write JSON" }),
    });
    expect(res.status).toBe(200);
    const payload = await res.json() as { data: { ok: boolean; model: string }; modelUsed: string; fallbackReason?: string };
    expect(payload).toEqual({
      data: { ok: true, model: "clarke-1.0" },
      modelUsed: "radium:clarke-1.0",
      fallbackReason: "timeout",
    });
    expect(calledModels).toEqual(["hal-2.0", "clarke-1.0"]);
  });

  it("recovers JSON containing raw unescaped newlines inside string values and trailing commas", async () => {
    const fakeClient = {
      models: {
        generateContent: async () => ({
          text: '```json\n{\n  "title": "မင်္ဂလာ\nမနက်ခင်း",\n  "scenes": ["one", "two",],\n}\n```',
        }),
      },
    } as unknown as GoogleGenAI;

    const baseUrl = await startTestServer({ createClient: () => fakeClient });
    const res = await fetch(baseUrl + "/api/gemini/generate-json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "gemini-3.5-flash", prompt: "Write JSON" }),
    });
    expect(res.status).toBe(200);
    const payload = await res.json() as { data: { title: string; scenes: string[] }; modelUsed: string };
    expect(payload.data).toEqual({
      title: "မင်္ဂလာ\nမနက်ခင်း",
      scenes: ["one", "two"],
    });
    expect(payload.modelUsed).toBe("gemini-3.5-flash");
  });

  it("retries once on the same model for incomplete JSON, falls back to backup models if still truncated, and returns 422 if all attempts fail", async () => {
    // 1. Same-model retry succeeds with strict JSON validity rule appended
    const seenParts: Array<Array<{ text?: string }>> = [];
    let attempt = 0;
    const retryClient = {
      models: {
        generateContent: async (params: { contents: { parts: Array<{ text?: string }> } }) => {
          attempt += 1;
          seenParts.push(params.contents.parts);
          if (attempt === 1) {
            return { text: '{"projectTitle": "Cut off mid-stream' };
          }
          return { text: JSON.stringify({ projectTitle: "Recovered On Retry" }) };
        },
      },
    } as unknown as GoogleGenAI;

    const retryUrl = await startTestServer({ createClient: () => retryClient });
    const retryRes = await fetch(retryUrl + "/api/gemini/generate-json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "gemini-3.5-flash", prompt: "Write storyboard JSON" }),
    });
    expect(retryRes.status).toBe(200);
    const retryPayload = await retryRes.json() as { data: { projectTitle: string }; modelUsed: string };
    expect(retryPayload.data).toEqual({ projectTitle: "Recovered On Retry" });
    expect(retryPayload.modelUsed).toBe("gemini-3.5-flash");
    expect(seenParts).toHaveLength(2);
    expect(seenParts[1].some((part) => /CRITICAL JSON VALIDITY RULE/.test(part.text || ""))).toBe(true);

    // 2. Primary model keeps truncating -> falls back to backup prompt model
    const fallbackModels: string[] = [];
    const fallbackClient = {
      models: {
        generateContent: async (params: { model: string }) => {
          fallbackModels.push(params.model);
          if (params.model === "gemini-4-hydrogen") {
            return { text: '{"scenes": [{"id": "s1"' };
          }
          return { text: JSON.stringify({ projectTitle: "Recovered Via Backup" }) };
        },
      },
    } as unknown as GoogleGenAI;

    const fallbackUrl = await startTestServer({ createClient: () => fallbackClient });
    const fallbackRes = await fetch(fallbackUrl + "/api/gemini/generate-json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "gemini-4-hydrogen", prompt: "Write storyboard JSON" }),
    });
    expect(fallbackRes.status).toBe(200);
    const fallbackPayload = await fallbackRes.json() as { data: { projectTitle: string }; modelUsed: string; fallbackReason?: string };
    expect(fallbackPayload).toEqual({
      data: { projectTitle: "Recovered Via Backup" },
      modelUsed: "gemini-3.5-flash",
      fallbackReason: "overload",
    });
    expect(fallbackModels).toEqual(["gemini-4-hydrogen", "gemini-4-hydrogen", "gemini-3.5-flash"]);

    // 3. All models truncate -> returns 422 incomplete JSON error (never silently accepts broken JSON)
    const failingClient = {
      models: {
        generateContent: async () => ({ text: '{"scenes": [{"id": "broken' }),
      },
    } as unknown as GoogleGenAI;

    const failingUrl = await startTestServer({ createClient: () => failingClient });
    const failingRes = await fetch(failingUrl + "/api/gemini/generate-json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "gemini-3.5-flash", prompt: "Write storyboard JSON" }),
    });
    expect(failingRes.status).toBe(422);
    const failingPayload = await failingRes.json() as { error?: string };
    expect(failingPayload.error).toMatch(/incomplete JSON/i);
  });

  it("supports OpenRouter server secrets across status, model listing, probe, and generate-json with fallbacks", async () => {
    const capturedRequests: Array<{ url: string; auth?: string; title?: string; body?: Record<string, unknown> }> = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      const parsedBody = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : undefined;
      capturedRequests.push({
        url,
        auth: headers.get("Authorization") ?? undefined,
        title: headers.get("X-Title") ?? undefined,
        body: parsedBody,
      });

      if (url === "https://openrouter.ai/api/v1/models") {
        return new Response(JSON.stringify({
          data: [
            { id: "meta-llama/llama-3.3-70b-instruct:free", name: "Llama 3.3 70B Free", architecture: { modality: "text->text" } },
            { id: "black-forest-labs/flux-schnell", name: "Flux Schnell", architecture: { modality: "text->image" } },
          ],
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (url === "https://openrouter.ai/api/v1/chat/completions") {
        const model = String(parsedBody?.model || "");
        const messages = (parsedBody?.messages as Array<{ role: string; content: unknown }> | undefined) ?? [];
        const hasImage = messages.some((m) => Array.isArray(m.content) && m.content.some((p: { type?: string }) => p.type === "image_url"));
        if (messages[0]?.role === "user") {
          return new Response(JSON.stringify({
            choices: [{ finish_reason: "stop", message: { content: "OK" } }],
          }), { status: 200, headers: { "Content-Type": "application/json" } });
        }
        if (model === "deepseek/deepseek-chat-v3-0324" && parsedBody?.response_format) {
          return new Response(JSON.stringify({
            error: { message: "response_format json_object is unsupported for this model" },
          }), { status: 400, headers: { "Content-Type": "application/json" } });
        }
        if (model === "deepseek/deepseek-chat-v3-0324" && hasImage) {
          return new Response(JSON.stringify({
            error: { message: "This model does not support image inputs" },
          }), { status: 400, headers: { "Content-Type": "application/json" } });
        }
        return new Response(JSON.stringify({
          choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ title: "OpenRouter Story", ok: true }) } }],
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return new Response("Not found", { status: 404 });
    };

    const baseUrl = await startTestServer({
      fetchFn: mockFetch,
      getApiKeys: () => ({ openrouterApiKey: "or-secret-token" }),
    });

    const statusPayload = await fetch(baseUrl + "/api/gemini/status").then((r) => r.json()) as {
      configured: boolean;
      geminiConfigured: boolean;
      radiumConfigured: boolean;
      openrouterConfigured: boolean;
      defaultModel: string;
    };
    expect(statusPayload).toMatchObject({
      configured: true,
      geminiConfigured: false,
      radiumConfigured: false,
      openrouterConfigured: true,
      defaultModel: "openrouter:google/gemini-2.5-flash",
    });

    const modelsPayload = await fetch(baseUrl + "/api/gemini/models").then((r) => r.json()) as {
      models: Array<{ id: string; displayName: string; provider?: string }>;
    };
    expect(modelsPayload.models.some((item) => item.id === "openrouter:google/gemini-2.5-flash")).toBe(true);
    expect(modelsPayload.models.some((item) => item.id === "openrouter:meta-llama/llama-3.3-70b-instruct:free" && item.provider === "openrouter")).toBe(true);
    expect(modelsPayload.models.some((item) => /flux-schnell/.test(item.id))).toBe(false);

    const probePayload = await fetch(baseUrl + "/api/gemini/probe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "openrouter:google/gemini-2.5-flash" }),
    }).then((r) => r.json()) as { status: string; modelId: string };
    expect(probePayload).toMatchObject({
      status: "ready",
      modelId: "openrouter:google/gemini-2.5-flash",
    });

    const genRes = await fetch(baseUrl + "/api/gemini/generate-json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "openrouter:deepseek/deepseek-chat-v3-0324",
        prompt: "Write JSON",
        referenceImages: [{ mimeType: "image/png", data: "aGVsbG8=" }],
      }),
    });
    expect(genRes.status).toBe(200);
    expect(await genRes.json()).toEqual({
      data: { title: "OpenRouter Story", ok: true },
      modelUsed: "openrouter:deepseek/deepseek-chat-v3-0324",
    });
    expect(capturedRequests.every((item) => item.auth === "Bearer or-secret-token" && item.title === "MM Storyboard Studio")).toBe(true);

    const invalidRes = await fetch(baseUrl + "/api/gemini/generate-json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "openrouter:../etc/passwd",
        prompt: "Write JSON",
      }),
    });
    expect(invalidRes.status).toBe(400);
  });

  it("returns OPENROUTER_API_KEY guidance when OpenRouter key is missing and falls back on timeout", async () => {
    const noKeyUrl = await startTestServer({
      getApiKeys: () => ({}),
    });
    const probeRes = await fetch(noKeyUrl + "/api/gemini/probe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "openrouter:google/gemini-2.5-flash" }),
    }).then((r) => r.json()) as { status: string; message: string };
    expect(probeRes.status).toBe("key-error");
    expect(probeRes.message).toMatch(/OPENROUTER_API_KEY/);

    const calledModels: string[] = [];
    const timeoutFetch: typeof fetch = async (input, init) => {
      if (String(input) === "https://openrouter.ai/api/v1/chat/completions") {
        const body = JSON.parse(String(init?.body || "{}")) as { model: string };
        calledModels.push(body.model);
        if (body.model === "anthropic/claude-sonnet-4") {
          return await new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
          });
        }
        return new Response(JSON.stringify({
          choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ ok: true, model: body.model }) } }],
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return new Response("Not found", { status: 404 });
    };

    const timeoutUrl = await startTestServer({
      requestTimeoutMs: 400,
      fetchFn: timeoutFetch,
      getApiKeys: () => ({ openrouterApiKey: "or-secret-token" }),
    });
    const res = await fetch(timeoutUrl + "/api/gemini/generate-json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "openrouter:anthropic/claude-sonnet-4", prompt: "Write JSON" }),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      data: { ok: true, model: "google/gemini-2.5-flash" },
      modelUsed: "openrouter:google/gemini-2.5-flash",
      fallbackReason: "timeout",
    });
    expect(calledModels).toEqual(["anthropic/claude-sonnet-4", "google/gemini-2.5-flash"]);
  });

  it("extracts bare top-level JSON arrays from fenced or prose responses", async () => {
    const fakeClient = {
      models: {
        generateContent: async () => ({
          text: 'Here are the choices:\n```json\n[{"title":"A","screenplay":"1. INT. ROOM - DAY\\nHello"}]\n```',
        }),
      },
    } as unknown as GoogleGenAI;
    const baseUrl = await startTestServer({ createClient: () => fakeClient });
    const res = await fetch(baseUrl + "/api/gemini/generate-json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "gemini-4-hydrogen", prompt: "Write choices" }),
    });
    expect(res.status).toBe(200);
    const payload = await res.json() as { data?: unknown };
    expect(Array.isArray(payload.data)).toBe(true);
    expect((payload.data as Array<{ title: string }>)[0].title).toBe("A");
  });
});

