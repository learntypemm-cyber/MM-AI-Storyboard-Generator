import express from "express";
import type { NextFunction, Request, Response } from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";

const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash";
const DEFAULT_RADIUM_MODEL = "radium:clarke-1.0";
const RADIUM_MODEL_PREFIX = "radium:";
const RADIUM_API_BASE_URL = "https://api.radium.cloud/v1";
const DEFAULT_OPENROUTER_MODEL = "openrouter:google/gemini-2.5-flash";
const OPENROUTER_MODEL_PREFIX = "openrouter:";
const OPENROUTER_API_BASE_URL = "https://openrouter.ai/api/v1";
const IMAGE_MODEL = "gemini-nano-banana-2.1";
const MAX_JSON_OUTPUT_TOKENS = 65536;
const TRANSIENT_RETRY_DELAYS_MS = [1200, 2600] as const;
const MAX_RETRY_JITTER_MS = 300;
const MAX_OVERLOAD_FALLBACK_MODELS = 3;
const UNSUPPORTED_DEFAULT_MODELS = new Set(["gemini-3.8-flash"]);
const BARE_RADIUM_MODEL_PATTERN = /^(?:hal|clarke|tycho)-[a-z0-9._-]+$/i;
const OPENROUTER_MODEL_ID_PATTERN = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*(?::[a-z0-9._-]+)?$/;
const DEPRECATED_MODEL_PATTERN = /^gemini-(?:1\.|2\.0)/i;
const RETIRED_MODEL_PATTERN = /^gemini-(?:1\.|2\.0|2\.5)/i;
const PREVIEW_MODEL_PATTERN = /(preview|experimental|exp)/i;
const EXCLUDED_TEXT_MODEL_PATTERN = /(image|nano-banana|omni|veo|lyria|genie|embedding|decision|tts|audio|transcribe|translate|live|robotics|computer-use)/i;
const PAID_ONLY_TEXT_MODELS = new Set(["gemini-4-argon", "gemini-4-carbon", "gemini-4-neon"]);
const PREFERRED_PROMPT_MODELS = [
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.6-flash",
  "gemini-3.7-flash",
  "gemini-4-hydrogen",
] as const;
const REQUEST_BODY_LIMIT = "30mb";
const DEFAULT_GENERATE_TIMEOUT_MS = 120_000;
const DEFAULT_PROBE_TIMEOUT_MS = 20_000;
const DEFAULT_MODELS_TIMEOUT_MS = 25_000;
const PORT = Number(process.env.PORT) || 3000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.resolve(__dirname, "dist");

type AiProvider = "gemini" | "radium" | "openrouter";
type GeminiModelOption = { id: string; displayName: string; provider?: AiProvider };
type GeminiModelCheckStatus = "ready" | "quota" | "unavailable" | "key-error" | "error";
type GeminiModelCheck = {
  modelId: string;
  displayName: string;
  status: GeminiModelCheckStatus;
  message: string;
  durationMs: number;
};

const KNOWN_RADIUM_MODELS: readonly GeminiModelOption[] = [
  { id: "radium:clarke-1.0", displayName: "Radium Clarke 1.0", provider: "radium" },
  { id: "radium:hal-2.0", displayName: "Radium Hal 2.0", provider: "radium" },
  { id: "radium:tycho-1.0", displayName: "Radium Tycho 1.0", provider: "radium" },
] as const;

const KNOWN_OPENROUTER_MODELS: readonly GeminiModelOption[] = [
  { id: DEFAULT_OPENROUTER_MODEL, displayName: "OpenRouter · Gemini 2.5 Flash", provider: "openrouter" },
  { id: "openrouter:openai/gpt-4o-mini", displayName: "OpenRouter · GPT-4o Mini", provider: "openrouter" },
  { id: "openrouter:anthropic/claude-sonnet-4", displayName: "OpenRouter · Claude Sonnet 4", provider: "openrouter" },
  { id: "openrouter:deepseek/deepseek-chat-v3-0324", displayName: "OpenRouter · DeepSeek V3", provider: "openrouter" },
] as const;

export type CreateApiAppOptions = {
  bodyLimit?: string;
  requestTimeoutMs?: number;
  probeTimeoutMs?: number;
  modelsTimeoutMs?: number;
  createClient?: () => GoogleGenAI;
  fetchFn?: typeof fetch;
  getApiKeys?: () => { geminiApiKey?: string; radiumApiKey?: string; openrouterApiKey?: string };
};

class ApiHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const referencePartSchema = z.object({
  mimeType: z.string().trim().refine(
    (value) => value.startsWith("image/") && value.toLowerCase() !== "image/svg+xml",
    "Invalid image MIME type",
  ),
  data: z.string().min(1),
});

const generateJsonBodySchema = z.object({
  model: z.string().optional(),
  prompt: z.string().trim().min(1, "Prompt is required."),
  referenceImages: z.array(referencePartSchema).max(8).optional().default([]),
});

const probeBodySchema = z.object({
  model: z.string().trim().min(1, "Model ID is required."),
});

const generateImageBodySchema = z.object({
  prompt: z.string().trim().min(1, "Prompt is required."),
  aspectRatio: z.enum(["9:16", "16:9", "1:1", "3:4", "4:3"]).default("1:1"),
  references: z.array(referencePartSchema).max(4, "Choose at most four reference images.").optional().default([]),
});

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new ApiHttpError(
      500,
      "Gemini API key is not configured on the server. Add your key in Settings > Secrets.",
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function isRadiumModelId(modelId: string): boolean {
  const clean = modelId.trim().toLowerCase();
  return clean.startsWith(RADIUM_MODEL_PREFIX) || BARE_RADIUM_MODEL_PATTERN.test(clean);
}

function stripRadiumPrefix(modelId: string): string {
  const clean = modelId.trim().toLowerCase();
  return clean.startsWith(RADIUM_MODEL_PREFIX) ? clean.slice(RADIUM_MODEL_PREFIX.length) : clean;
}

function formatRadiumDisplayName(rawId: string): string {
  const known = KNOWN_RADIUM_MODELS.find((item) => stripRadiumPrefix(item.id) === rawId.toLowerCase());
  if (known) return known.displayName;
  const label = rawId
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => (/^[0-9.]+$/.test(part) ? part : part.charAt(0).toUpperCase() + part.slice(1)))
    .join(" ");
  return "Radium " + (label || rawId);
}

function isOpenRouterModelId(modelId: string): boolean {
  return modelId.trim().toLowerCase().startsWith(OPENROUTER_MODEL_PREFIX);
}

function stripOpenRouterPrefix(modelId: string): string {
  const clean = modelId.trim().toLowerCase();
  return clean.startsWith(OPENROUTER_MODEL_PREFIX) ? clean.slice(OPENROUTER_MODEL_PREFIX.length) : clean;
}

function formatOpenRouterDisplayName(rawId: string): string {
  const known = KNOWN_OPENROUTER_MODELS.find((item) => stripOpenRouterPrefix(item.id) === rawId.toLowerCase());
  if (known) return known.displayName;
  return "OpenRouter · " + rawId;
}

function normalizeModelId(
  value?: string,
  options?: { replaceLegacyDefault?: boolean; defaultModel?: string },
): string {
  const replaceLegacyDefault = options?.replaceLegacyDefault ?? true;
  const fallbackDefault = options?.defaultModel ?? DEFAULT_GEMINI_MODEL;
  let model = (value ?? "").trim();
  if (!model || (replaceLegacyDefault && UNSUPPORTED_DEFAULT_MODELS.has(model.toLowerCase()))) {
    model = fallbackDefault;
  }
  const cleanInput = model.split("?")[0].split("#")[0].trim();
  const lowerInput = cleanInput.toLowerCase();
  if (lowerInput.startsWith(RADIUM_MODEL_PREFIX) || BARE_RADIUM_MODEL_PATTERN.test(lowerInput)) {
    const rawRadium = lowerInput.startsWith(RADIUM_MODEL_PREFIX)
      ? cleanInput.slice(RADIUM_MODEL_PREFIX.length).trim().toLowerCase().replace(/\s+/g, "-")
      : lowerInput;
    if (!rawRadium || rawRadium.includes("..") || rawRadium.includes("//") || !/^[a-z0-9][a-z0-9._/-]*$/.test(rawRadium)) {
      throw new ApiHttpError(400, 'Invalid Radium model name. Use an ID such as "' + DEFAULT_RADIUM_MODEL + '".');
    }
    return RADIUM_MODEL_PREFIX + rawRadium;
  }

  if (lowerInput.startsWith(OPENROUTER_MODEL_PREFIX)) {
    const rawOpenRouter = cleanInput.slice(OPENROUTER_MODEL_PREFIX.length).trim().toLowerCase().replace(/\s+/g, "-");
    if (
      !rawOpenRouter
      || rawOpenRouter.includes("..")
      || rawOpenRouter.includes("//")
      || !OPENROUTER_MODEL_ID_PATTERN.test(rawOpenRouter)
    ) {
      throw new ApiHttpError(400, 'Invalid OpenRouter model name. Use an ID such as "' + DEFAULT_OPENROUTER_MODEL + '".');
    }
    return OPENROUTER_MODEL_PREFIX + rawOpenRouter;
  }

  const marker = "models/";
  const markerIndex = lowerInput.lastIndexOf(marker);
  if (markerIndex >= 0) {
    model = cleanInput.slice(markerIndex + marker.length);
  } else if (cleanInput.includes("/")) {
    throw new ApiHttpError(400, 'Invalid Gemini model name. Use an API model ID such as "' + DEFAULT_GEMINI_MODEL + '" or prefix OpenRouter models with "' + OPENROUTER_MODEL_PREFIX + '".');
  } else {
    model = cleanInput;
  }

  const suffix = ":generateContent";
  if (model.toLowerCase().endsWith(suffix)) model = model.slice(0, -suffix.length);
  model = model.trim().toLowerCase().replace(/\s+/g, "-");
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(model)) {
    throw new ApiHttpError(400, 'Invalid Gemini model name. Use an API model ID such as "' + DEFAULT_GEMINI_MODEL + '".');
  }
  return model;
}

function promptModelSortRank(id: string): number {
  const preferredIndex = PREFERRED_PROMPT_MODELS.indexOf(id as (typeof PREFERRED_PROMPT_MODELS)[number]);
  if (preferredIndex >= 0) return preferredIndex;
  if (PAID_ONLY_TEXT_MODELS.has(id)) return 200;
  if (RETIRED_MODEL_PATTERN.test(id)) return 300;
  if (/flash/i.test(id) && !PREVIEW_MODEL_PATTERN.test(id)) return 50;
  if (/flash/i.test(id)) return 75;
  if (!PREVIEW_MODEL_PATTERN.test(id)) return 100;
  return 150;
}

function pickRecommendedModel(options: GeminiModelOption[]): GeminiModelOption | undefined {
  if (!options.length) return undefined;
  const nonRetired = options.filter((item) => !RETIRED_MODEL_PATTERN.test(item.id));
  const active = nonRetired.length
    ? nonRetired
    : options.filter((item) => !DEPRECATED_MODEL_PATTERN.test(item.id));
  const pool = active.length ? active : options;
  const freePool = pool.filter((item) => !PAID_ONLY_TEXT_MODELS.has(item.id));
  const candidates = freePool.length ? freePool : pool;
  for (const preferredId of PREFERRED_PROMPT_MODELS) {
    const match = candidates.find((item) => item.id === preferredId);
    if (match) return match;
  }
  return candidates.find((item) => /flash/i.test(item.id) && !PREVIEW_MODEL_PATTERN.test(item.id))
    || candidates.find((item) => /flash/i.test(item.id))
    || candidates.find((item) => !PREVIEW_MODEL_PATTERN.test(item.id))
    || candidates[0];
}

function extractErrorDetails(error: unknown): { status: number; message: string } {
  if (error instanceof ApiHttpError) {
    return { status: error.status, message: error.message };
  }
  if (error instanceof z.ZodError) {
    const issue = error.issues[0];
    return { status: 400, message: issue ? issue.message : "Invalid request payload." };
  }
  const errObj = error as { status?: number; code?: number; message?: string };
  const rawMessage = typeof errObj?.message === "string" && errObj.message.trim()
    ? errObj.message.trim()
    : "Gemini request failed.";

  // @google/genai occasionally serializes nested JSON error payloads inside error.message.
  let parsedMessage = rawMessage;
  let status = typeof errObj?.status === "number" ? errObj.status : typeof errObj?.code === "number" ? errObj.code : 500;
  try {
    const start = rawMessage.indexOf("{");
    if (start >= 0) {
      const parsed = JSON.parse(rawMessage.slice(start)) as { error?: { message?: string; code?: number; status?: string } };
      if (parsed.error?.message) parsedMessage = parsed.error.message;
      if (typeof parsed.error?.code === "number") status = parsed.error.code;
    }
  } catch {
    // Keep original message if not JSON-wrapped.
  }

  if (status < 400 || status > 599) status = 500;
  return { status, message: parsedMessage };
}

function isUnsupportedModelError(status: number, message: string): boolean {
  if (status !== 400 && status !== 404) return false;
  return /proxy_generation_disabled|not supported|not found|does not exist|no longer available/i.test(message);
}

function isTransientOverloadError(status: number, message: string): boolean {
  if (/api[_ ]key/i.test(message)) return false;
  if (status === 503 || status === 504) return true;
  return /high demand|overloaded|service unavailable|temporarily unavailable|try again later|backend error|internal error encountered/i.test(message);
}

function isTimeoutError(status: number, message: string): boolean {
  if (status === 499) return false;
  return /timed?\s*out/i.test(message);
}

function isIncompleteJsonError(status: number, message: string): boolean {
  return status === 422 && /incomplete JSON|output token limit/i.test(message);
}

function sleepWithAbort(delayMs: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new ApiHttpError(499, "Request cancelled."));
  }
  const jitter = Math.floor(Math.random() * MAX_RETRY_JITTER_MS);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, delayMs + jitter);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new ApiHttpError(499, "Request cancelled."));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function withTimeout<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  parentSignal?: AbortSignal,
  timeoutMessage?: string,
): Promise<T> {
  if (parentSignal?.aborted) {
    throw new ApiHttpError(499, "Request cancelled.");
  }
  const controller = new AbortController();
  const message = timeoutMessage
    || "Gemini request timed out after " + Math.max(1, Math.round(timeoutMs / 1000)) + "s. Please try again or choose a faster model in Settings.";

  return await new Promise<T>((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      parentSignal?.removeEventListener("abort", onParentAbort);
      fn();
    };
    const onParentAbort = () => {
      controller.abort();
      finish(() => reject(new ApiHttpError(499, "Request cancelled.")));
    };
    const timer = setTimeout(() => {
      controller.abort();
      finish(() => reject(new ApiHttpError(500, message)));
    }, timeoutMs);

    parentSignal?.addEventListener("abort", onParentAbort, { once: true });

    let pending: Promise<T>;
    try {
      pending = operation(controller.signal);
    } catch (syncError) {
      finish(() => reject(syncError));
      return;
    }

    pending.then(
      (value) => finish(() => resolve(value)),
      (err) => finish(() => reject(err)),
    );
  });
}

async function withTransientRetry<T>(
  operation: () => Promise<T>,
  signal?: AbortSignal,
  canRetry?: () => boolean,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= TRANSIENT_RETRY_DELAYS_MS.length; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      const { status, message } = extractErrorDetails(error);
      const retryDelay = TRANSIENT_RETRY_DELAYS_MS[attempt];
      if (!retryDelay || !isTransientOverloadError(status, message) || signal?.aborted || (canRetry && !canRetry())) {
        throw error;
      }
      await sleepWithAbort(retryDelay, signal);
    }
  }
  throw lastError;
}

function rankFallbackModels(options: GeminiModelOption[], excludeModelId: string): GeminiModelOption[] {
  const remaining = options.filter(
    (item) =>
      item.id !== excludeModelId
      && !RETIRED_MODEL_PATTERN.test(item.id)
      && !PAID_ONLY_TEXT_MODELS.has(item.id),
  );
  const ranked: GeminiModelOption[] = [];
  const pool = [...remaining];
  while (pool.length && ranked.length < MAX_OVERLOAD_FALLBACK_MODELS) {
    const next = pickRecommendedModel(pool);
    if (!next) break;
    ranked.push(next);
    const index = pool.findIndex((item) => item.id === next.id);
    if (index >= 0) pool.splice(index, 1);
  }
  return ranked;
}

function createDisconnectAbortController(res: Response): AbortController {
  const controller = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) controller.abort();
  });
  return controller;
}

// Hosting reverse proxies intercept 403/502/503/504 responses and replace them with
// 200 OK HTML fallback pages. Map those codes to safe JSON error statuses so clients
// always receive the structured { error } payload.
function toClientErrorStatus(status: number): number {
  if (status === 403) return 401;
  if (status === 502 || status === 503 || status === 504) return 500;
  if (status >= 400 && status <= 599) return status;
  return 500;
}

function sanitizeJsonSyntax(raw: string): string {
  // Losslessly escape raw control characters inside JSON string literals and strip trailing commas.
  let inString = false;
  let escaped = false;
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
        continue;
      }
      if (ch === "\\") {
        out += ch;
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = false;
        out += ch;
        continue;
      }
      if (ch === "\n") {
        out += "\\n";
        continue;
      }
      if (ch === "\r") {
        out += "\\r";
        continue;
      }
      if (ch === "\t") {
        out += "\\t";
        continue;
      }
      const code = ch.charCodeAt(0);
      if (code < 0x20) {
        out += "\\u" + code.toString(16).padStart(4, "0");
        continue;
      }
      out += ch;
    } else {
      if (ch === '"') {
        inString = true;
      }
      out += ch;
    }
  }
  // Remove trailing commas right before } or ] outside strings.
  let result = "";
  inString = false;
  escaped = false;
  for (let i = 0; i < out.length; i++) {
    const ch = out[i];
    if (inString) {
      result += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      result += ch;
      continue;
    }
    if (ch === ",") {
      let lookahead = i + 1;
      while (lookahead < out.length && /\s/.test(out[lookahead])) lookahead++;
      if (out[lookahead] === "}" || out[lookahead] === "]") {
        continue;
      }
    }
    result += ch;
  }
  return result;
}

function tryParseJsonCandidate(candidate: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(candidate) };
  } catch {
    try {
      return { ok: true, value: JSON.parse(sanitizeJsonSyntax(candidate)) };
    } catch {
      return { ok: false };
    }
  }
}

function extractJson(text: string): unknown {
  const fence = String.fromCharCode(96).repeat(3);
  const cleaned = text.trim().replace(/^\uFEFF/, "")
    .replace(new RegExp("^" + fence + "(?:json)?\\s*", "i"), "")
    .replace(new RegExp("\\s*" + fence + "$"), "");
  const direct = tryParseJsonCandidate(cleaned);
  if (direct.ok) return direct.value;

  const objStart = cleaned.indexOf("{");
  const objEnd = cleaned.lastIndexOf("}");
  const arrStart = cleaned.indexOf("[");
  const arrEnd = cleaned.lastIndexOf("]");
  const trySlice = (s: number, e: number) => (s >= 0 && e > s ? tryParseJsonCandidate(cleaned.slice(s, e + 1)) : { ok: false as const });
  if (arrStart >= 0 && (objStart < 0 || arrStart < objStart)) {
    const slicedArr = trySlice(arrStart, arrEnd);
    if (slicedArr.ok) return slicedArr.value;
  }
  const slicedObj = trySlice(objStart, objEnd);
  if (slicedObj.ok) return slicedObj.value;
  const slicedArr = trySlice(arrStart, arrEnd);
  if (slicedArr.ok) return slicedArr.value;
  throw new ApiHttpError(422, "Gemini returned incomplete JSON, so the prompt package was not accepted. Try again or choose a model with a larger output limit.");
}

async function listSupportedTextModels(
  ai: GoogleGenAI,
  timeoutMs = DEFAULT_MODELS_TIMEOUT_MS,
  signal?: AbortSignal,
): Promise<GeminiModelOption[]> {
  return await withTimeout(async (opSignal) => {
    const models = new Map<string, GeminiModelOption>();
    const pager = await ai.models.list({ config: { pageSize: 1000 } });
    for await (const item of pager) {
      if (opSignal.aborted) break;
      const id = item.name?.replace(/^models\//, "");
      if (!id?.startsWith("gemini-") || !item.supportedActions?.includes("generateContent")) continue;
      if (EXCLUDED_TEXT_MODEL_PATTERN.test(id)) continue;
      models.set(id, { id, displayName: item.displayName || id, provider: "gemini" });
    }
    const allModels = [...models.values()];
    const activeModels = allModels.filter((item) => !RETIRED_MODEL_PATTERN.test(item.id));
    const filtered = activeModels.length ? activeModels : allModels;
    const result = filtered.sort((a, b) => {
      const rankDiff = promptModelSortRank(a.id) - promptModelSortRank(b.id);
      if (rankDiff !== 0) return rankDiff;
      return a.displayName.localeCompare(b.displayName);
    });
    if (!result.length) {
      throw new ApiHttpError(422, "No compatible Gemini text models were listed for the server key.");
    }
    return result;
  }, timeoutMs, signal, "Listing Gemini models timed out. Please try again.");
}

async function parseOpenAiCompatibleErrorMessage(response: Response, providerLabel: string): Promise<string> {
  const raw = await response.text().catch(() => "");
  if (!raw.trim()) return `${providerLabel} API request failed (${response.status}).`;
  try {
    const parsed = JSON.parse(raw) as {
      error?: { message?: string; metadata?: { raw?: string } } | string;
      message?: string;
    };
    if (typeof parsed.error === "string" && parsed.error.trim()) return parsed.error.trim();
    if (parsed.error && typeof parsed.error === "object") {
      const msg = typeof parsed.error.message === "string" ? parsed.error.message.trim() : "";
      const metaRaw = typeof parsed.error.metadata?.raw === "string" ? parsed.error.metadata.raw.trim() : "";
      if (metaRaw && msg && !msg.includes(metaRaw)) {
        return `${msg} (${metaRaw})`.slice(0, 400);
      }
      if (msg) return msg;
    }
    if (typeof parsed.message === "string" && parsed.message.trim()) return parsed.message.trim();
  } catch {
    // Keep trimmed plain-text snippet if response is not JSON.
  }
  return raw.trim().slice(0, 400);
}

async function listSupportedRadiumModels(
  apiKey: string,
  timeoutMs = DEFAULT_MODELS_TIMEOUT_MS,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<GeminiModelOption[]> {
  return await withTimeout(async (opSignal) => {
    const response = await fetchImpl(RADIUM_API_BASE_URL + "/models", {
      method: "GET",
      headers: {
        Authorization: "Bearer " + apiKey,
        Accept: "application/json",
      },
      signal: opSignal,
    });
    if (response.status === 401 || response.status === 403) {
      const detail = await parseOpenAiCompatibleErrorMessage(response, "Radium");
      throw new ApiHttpError(401, detail + " Check your Radium API key (RADIUM_API_KEY) in Settings > Secrets.");
    }
    if (!response.ok) {
      return [...KNOWN_RADIUM_MODELS];
    }
    const payload = await response.json().catch(() => ({})) as { data?: Array<{ id?: string; name?: string }> };
    const discovered = new Map<string, GeminiModelOption>();
    for (const item of payload.data ?? []) {
      const rawId = item?.id?.trim();
      if (!rawId || EXCLUDED_TEXT_MODEL_PATTERN.test(rawId)) continue;
      const prefixedId = rawId.toLowerCase().startsWith(RADIUM_MODEL_PREFIX)
        ? rawId.toLowerCase()
        : RADIUM_MODEL_PREFIX + rawId.toLowerCase();
      discovered.set(prefixedId, {
        id: prefixedId,
        displayName: item.name?.trim() || formatRadiumDisplayName(stripRadiumPrefix(prefixedId)),
        provider: "radium",
      });
    }
    for (const preset of KNOWN_RADIUM_MODELS) {
      if (!discovered.has(preset.id)) discovered.set(preset.id, preset);
    }
    return [...discovered.values()];
  }, timeoutMs, signal, "Listing Radium models timed out. Please try again.");
}

async function listSupportedOpenRouterModels(
  apiKey: string,
  timeoutMs = DEFAULT_MODELS_TIMEOUT_MS,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<GeminiModelOption[]> {
  return await withTimeout(async (opSignal) => {
    const response = await fetchImpl(OPENROUTER_API_BASE_URL + "/models", {
      method: "GET",
      headers: {
        Authorization: "Bearer " + apiKey,
        Accept: "application/json",
        "X-Title": "MM Storyboard Studio",
      },
      signal: opSignal,
    });
    if (response.status === 401 || response.status === 403) {
      const detail = await parseOpenAiCompatibleErrorMessage(response, "OpenRouter");
      throw new ApiHttpError(401, detail + " Check your OpenRouter API key (OPENROUTER_API_KEY) in Settings > Secrets.");
    }
    if (!response.ok) {
      return [...KNOWN_OPENROUTER_MODELS];
    }
    const payload = await response.json().catch(() => ({})) as {
      data?: Array<{ id?: string; name?: string; architecture?: { modality?: string } }>;
    };
    const discovered = new Map<string, GeminiModelOption>();
    for (const preset of KNOWN_OPENROUTER_MODELS) {
      discovered.set(preset.id, preset);
    }
    for (const item of payload.data ?? []) {
      const rawId = item?.id?.trim();
      if (!rawId || EXCLUDED_TEXT_MODEL_PATTERN.test(rawId)) continue;
      const modality = item.architecture?.modality?.toLowerCase() ?? "";
      if (modality.includes("->") && !modality.endsWith("->text")) continue;
      const lowerRawId = rawId.toLowerCase().startsWith(OPENROUTER_MODEL_PREFIX)
        ? rawId.toLowerCase().slice(OPENROUTER_MODEL_PREFIX.length)
        : rawId.toLowerCase();
      if (!OPENROUTER_MODEL_ID_PATTERN.test(lowerRawId)) continue;
      const prefixedId = OPENROUTER_MODEL_PREFIX + lowerRawId;
      if (discovered.has(prefixedId)) continue;
      const cleanName = item.name?.trim();
      discovered.set(prefixedId, {
        id: prefixedId,
        displayName: cleanName ? `OpenRouter · ${cleanName}` : formatOpenRouterDisplayName(lowerRawId),
        provider: "openrouter",
      });
    }
    return [...discovered.values()];
  }, timeoutMs, signal, "Listing OpenRouter models timed out. Please try again.");
}

type OpenAiCompatibleChatMessage = {
  role: "system" | "user";
  content: string | Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }>;
};

async function callOpenAiCompatibleChatCompletion(
  apiKey: string,
  modelId: string,
  messages: OpenAiCompatibleChatMessage[],
  opts: {
    baseUrl: string;
    providerLabel: string;
    stripPrefix: (id: string) => string;
    extraHeaders?: Record<string, string>;
    jsonMode?: boolean;
    maxTokens?: number;
    timeoutMs: number;
    signal?: AbortSignal;
    fetchImpl: typeof fetch;
  },
): Promise<{ text: string; finishReason?: string }> {
  const rawModel = opts.stripPrefix(modelId);
  const hasImages = messages.some(
    (msg) => Array.isArray(msg.content) && msg.content.some((part) => part.type === "image_url"),
  );
  const stripImagesFromMessages = (): OpenAiCompatibleChatMessage[] =>
    messages.map((msg) => {
      if (!Array.isArray(msg.content)) return msg;
      const textOnly = msg.content
        .filter((part): part is { type: "text"; text: string } => part.type === "text")
        .map((part) => part.text)
        .join("\n");
      return { ...msg, content: textOnly };
    });

  const runRequest = async (useJsonFormat: boolean, stripImages = false) => {
    const requestMessages = stripImages ? stripImagesFromMessages() : messages;
    const body: Record<string, unknown> = {
      model: rawModel,
      messages: requestMessages,
    };
    if (typeof opts.maxTokens === "number") body.max_tokens = opts.maxTokens;
    if (useJsonFormat) body.response_format = { type: "json_object" };

    const response = await withTimeout(
      async (opSignal) => await opts.fetchImpl(opts.baseUrl + "/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + apiKey,
          ...opts.extraHeaders,
        },
        body: JSON.stringify(body),
        signal: opSignal,
      }),
      opts.timeoutMs,
      opts.signal,
    );

    if (!response.ok) {
      const message = await parseOpenAiCompatibleErrorMessage(response, opts.providerLabel);
      throw new ApiHttpError(response.status, message);
    }

    const payload = await response.json().catch(() => null) as {
      choices?: Array<{
        finish_reason?: string;
        message?: {
          content?: string | Array<{ type?: string; text?: string }>;
        };
      }>;
    } | null;

    const choice = payload?.choices?.[0];
    const content = choice?.message?.content;
    const text = typeof content === "string"
      ? content.trim()
      : Array.isArray(content)
        ? content.map((part) => (part?.type === "text" || typeof part?.text === "string" ? part.text ?? "" : "")).join("").trim()
        : "";
    return { text, finishReason: choice?.finish_reason };
  };

  let useJson = Boolean(opts.jsonMode);
  let stripImages = false;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await runRequest(useJson, stripImages);
    } catch (error) {
      const { status, message } = extractErrorDetails(error);
      if (useJson && status === 400 && /response_format|json_object|structured_outputs|unsupported/i.test(message)) {
        useJson = false;
        continue;
      }
      if (!stripImages && hasImages && status === 400 && /(?:image|vision|multimodal).*(?:not|unsupported|support)|does not support image/i.test(message)) {
        stripImages = true;
        continue;
      }
      throw error;
    }
  }
  return await runRequest(useJson, stripImages);
}

async function callRadiumChatCompletion(
  apiKey: string,
  modelId: string,
  messages: OpenAiCompatibleChatMessage[],
  opts: {
    jsonMode?: boolean;
    maxTokens?: number;
    timeoutMs: number;
    signal?: AbortSignal;
    fetchImpl: typeof fetch;
  },
): Promise<{ text: string; finishReason?: string }> {
  return await callOpenAiCompatibleChatCompletion(apiKey, modelId, messages, {
    baseUrl: RADIUM_API_BASE_URL,
    providerLabel: "Radium",
    stripPrefix: stripRadiumPrefix,
    ...opts,
  });
}

async function callOpenRouterChatCompletion(
  apiKey: string,
  modelId: string,
  messages: OpenAiCompatibleChatMessage[],
  opts: {
    jsonMode?: boolean;
    maxTokens?: number;
    timeoutMs: number;
    signal?: AbortSignal;
    fetchImpl: typeof fetch;
  },
): Promise<{ text: string; finishReason?: string }> {
  return await callOpenAiCompatibleChatCompletion(apiKey, modelId, messages, {
    baseUrl: OPENROUTER_API_BASE_URL,
    providerLabel: "OpenRouter",
    stripPrefix: stripOpenRouterPrefix,
    extraHeaders: { "X-Title": "MM Storyboard Studio" },
    ...opts,
  });
}

function buildUserFriendlyProviderError(
  status: number,
  message: string,
  modelId?: string,
  provider: AiProvider = "gemini",
): ApiHttpError {
  const secretName = provider === "radium"
    ? "RADIUM_API_KEY"
    : provider === "openrouter"
      ? "OPENROUTER_API_KEY"
      : "Gemini API key";
  if (status === 429 || /quota|rate.?limit|resource_exhausted/i.test(message)) {
    return new ApiHttpError(
      429,
      message + " Quota or rate limit reached. Select a billing-enabled API key in Settings > Secrets or retry shortly.",
    );
  }
  if (isTransientOverloadError(status, message)) {
    return new ApiHttpError(
      500,
      message + " Automatic retries also hit temporary high demand. Wait a few seconds and try again, or switch models in Settings.",
    );
  }
  if (status === 401 || status === 403 || /permission_denied|api_key_invalid|invalid.*api[_ ]key|unauthorized/i.test(message)) {
    return new ApiHttpError(
      401,
      message.includes("Settings > Secrets")
        ? message
        : message + ` Check your ${secretName} in Settings > Secrets.`,
    );
  }
  if ((status === 400 || status === 404) && modelId) {
    return new ApiHttpError(
      status,
      message + ' Requested model: "' + modelId + '". Open Settings and select another model from the refreshed list.',
    );
  }
  return new ApiHttpError(toClientErrorStatus(status), message);
}

function detectProviderFromModelId(modelId?: string): AiProvider {
  if (!modelId) return "gemini";
  if (isRadiumModelId(modelId)) return "radium";
  if (isOpenRouterModelId(modelId)) return "openrouter";
  return "gemini";
}

function buildUserFriendlyGeminiError(status: number, message: string, modelId?: string): ApiHttpError {
  return buildUserFriendlyProviderError(status, message, modelId, detectProviderFromModelId(modelId));
}

async function runOpenAiCompatibleGenerateJson(
  apiKey: string,
  modelId: string,
  prompt: string,
  referenceImages: Array<{ mimeType: string; data: string }>,
  config: {
    provider: "radium" | "openrouter";
    providerLabel: string;
    isFastPrimary: (id: string) => boolean;
    knownBackups: readonly GeminiModelOption[];
    callChat: typeof callRadiumChatCompletion;
    listModels: typeof listSupportedRadiumModels;
  },
  signal?: AbortSignal,
  timeoutMs = DEFAULT_GENERATE_TIMEOUT_MS,
  modelsTimeoutMs = DEFAULT_MODELS_TIMEOUT_MS,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<{ data: unknown; modelUsed: string; fallbackReason?: "unsupported" | "overload" | "timeout" }> {
  const startedAt = Date.now();
  const deadline = startedAt + Math.max(1, timeoutMs);
  const remainingMs = () => Math.max(0, deadline - Date.now());
  const minFallbackMs = timeoutMs >= 30_000 ? 1_500 : 80;
  const primaryTimeoutMs = timeoutMs >= 30_000
    ? Math.min(timeoutMs, config.isFastPrimary(modelId) ? 75_000 : 45_000)
    : timeoutMs >= 200
      ? Math.floor(timeoutMs * 0.5)
      : timeoutMs;

  const userContent: OpenAiCompatibleChatMessage["content"] = referenceImages.length
    ? [
        { type: "text", text: prompt },
        ...referenceImages.map((image) => ({
          type: "image_url" as const,
          image_url: { url: `data:${image.mimeType};base64,${image.data}` },
        })),
      ]
    : prompt;

  const messages: OpenAiCompatibleChatMessage[] = [
    {
      role: "system",
      content: "You are a film director and storyboard prompt assistant. Respond strictly with valid JSON only, without markdown code fences or commentary.",
    },
    { role: "user", content: userContent },
  ];

  const callProviderModel = async (targetModel: string, attemptTimeoutMs: number) => {
    const result = await config.callChat(apiKey, targetModel, messages, {
      jsonMode: true,
      timeoutMs: Math.max(1, attemptTimeoutMs),
      signal,
      fetchImpl,
    });
    if (result.finishReason === "length") {
      throw new ApiHttpError(
        422,
        `${config.providerLabel} reached the output token limit before finishing the JSON. Try generating fewer scenes per request or choose another model.`,
      );
    }
    if (!result.text) {
      throw new ApiHttpError(422, `${config.providerLabel} returned no text. Try again with a shorter topic.`);
    }
    return { data: extractJson(result.text), modelUsed: targetModel };
  };

  try {
    return await withTransientRetry(
      () => callProviderModel(modelId, Math.min(primaryTimeoutMs, Math.max(1, remainingMs()))),
      signal,
      () => remainingMs() >= (timeoutMs >= 30_000 ? 15_000 : 120),
    );
  } catch (error) {
    const { status, message } = extractErrorDetails(error);
    if (signal?.aborted) {
      throw new ApiHttpError(499, "Request cancelled.");
    }
    const timedOut = isTimeoutError(status, message);
    const overloaded = isTransientOverloadError(status, message);
    let triedFallback = false;

    if ((timedOut || overloaded) && remainingMs() >= minFallbackMs) {
      const backups = config.knownBackups.filter((item) => item.id !== modelId).slice(0, 2);
      for (const backup of backups) {
        const budget = remainingMs();
        if (signal?.aborted || budget < minFallbackMs) break;
        triedFallback = true;
        try {
          const backupTimeout = timeoutMs >= 30_000 ? Math.min(budget, 40_000) : budget;
          const result = await callProviderModel(backup.id, backupTimeout);
          return { ...result, fallbackReason: timedOut ? "timeout" : "overload" };
        } catch {
          // Try next backup model.
        }
      }
    }
    if (isUnsupportedModelError(status, message) && remainingMs() >= minFallbackMs) {
      const discovered = await config.listModels(
        apiKey,
        Math.min(modelsTimeoutMs, Math.max(500, Math.floor(remainingMs() / 4))),
        signal,
        fetchImpl,
      ).catch(() => [...config.knownBackups]);
      const fallback = discovered.find((item) => item.id !== modelId);
      if (fallback) {
        try {
          const result = await withTransientRetry(
            () => callProviderModel(fallback.id, Math.max(1, remainingMs())),
            signal,
            () => remainingMs() >= (timeoutMs >= 30_000 ? 15_000 : 120),
          );
          return { ...result, fallbackReason: "unsupported" };
        } catch (retryError) {
          const retryDetails = extractErrorDetails(retryError);
          throw buildUserFriendlyProviderError(retryDetails.status, retryDetails.message, fallback.id, config.provider);
        }
      }
    }
    if (timedOut && triedFallback) {
      const waitedSeconds = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      throw new ApiHttpError(
        500,
        `${config.providerLabel} request timed out after ${waitedSeconds}s (backup models also did not respond in time). Please try again or switch to a faster model in Settings.`,
      );
    }
    throw buildUserFriendlyProviderError(status, message, modelId, config.provider);
  }
}

async function runRadiumGenerateJson(
  apiKey: string,
  modelId: string,
  prompt: string,
  referenceImages: Array<{ mimeType: string; data: string }>,
  signal?: AbortSignal,
  timeoutMs = DEFAULT_GENERATE_TIMEOUT_MS,
  modelsTimeoutMs = DEFAULT_MODELS_TIMEOUT_MS,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<{ data: unknown; modelUsed: string; fallbackReason?: "unsupported" | "overload" | "timeout" }> {
  return await runOpenAiCompatibleGenerateJson(
    apiKey,
    modelId,
    prompt,
    referenceImages,
    {
      provider: "radium",
      providerLabel: "Radium",
      isFastPrimary: (id) => /^radium:tycho/i.test(id),
      knownBackups: KNOWN_RADIUM_MODELS,
      callChat: callRadiumChatCompletion,
      listModels: listSupportedRadiumModels,
    },
    signal,
    timeoutMs,
    modelsTimeoutMs,
    fetchImpl,
  );
}

async function runOpenRouterGenerateJson(
  apiKey: string,
  modelId: string,
  prompt: string,
  referenceImages: Array<{ mimeType: string; data: string }>,
  signal?: AbortSignal,
  timeoutMs = DEFAULT_GENERATE_TIMEOUT_MS,
  modelsTimeoutMs = DEFAULT_MODELS_TIMEOUT_MS,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<{ data: unknown; modelUsed: string; fallbackReason?: "unsupported" | "overload" | "timeout" }> {
  return await runOpenAiCompatibleGenerateJson(
    apiKey,
    modelId,
    prompt,
    referenceImages,
    {
      provider: "openrouter",
      providerLabel: "OpenRouter",
      isFastPrimary: (id) => /flash|mini/i.test(id),
      knownBackups: KNOWN_OPENROUTER_MODELS,
      callChat: callOpenRouterChatCompletion,
      listModels: listSupportedOpenRouterModels,
    },
    signal,
    timeoutMs,
    modelsTimeoutMs,
    fetchImpl,
  );
}

async function runGenerateJson(
  ai: GoogleGenAI,
  modelId: string,
  parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>,
  signal?: AbortSignal,
  timeoutMs = DEFAULT_GENERATE_TIMEOUT_MS,
  modelsTimeoutMs = DEFAULT_MODELS_TIMEOUT_MS,
): Promise<{ data: unknown; modelUsed: string; fallbackReason?: "unsupported" | "overload" | "timeout" }> {
  const startedAt = Date.now();
  const deadline = startedAt + Math.max(1, timeoutMs);
  const remainingMs = () => Math.max(0, deadline - Date.now());
  const minFallbackMs = timeoutMs >= 30_000 ? 1_500 : 80;
  const isFastPrimary = /^gemini-3\.[15]-flash/i.test(modelId);
  const primaryTimeoutMs = timeoutMs >= 30_000
    ? Math.min(timeoutMs, isFastPrimary ? 75_000 : 45_000)
    : timeoutMs >= 200
      ? Math.floor(timeoutMs * 0.5)
      : timeoutMs;

  const callModel = async (
    targetModel: string,
    attemptTimeoutMs: number,
    overrideParts?: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>,
  ) => {
    const response = await withTimeout(
      (opSignal) => ai.models.generateContent({
        model: targetModel,
        contents: { parts: overrideParts ?? parts },
        config: {
          responseMimeType: "application/json",
          maxOutputTokens: MAX_JSON_OUTPUT_TOKENS,
          abortSignal: opSignal,
        },
      }),
      Math.max(1, attemptTimeoutMs),
      signal,
    );
    const candidate = response.candidates?.[0];
    if (candidate?.finishReason === "MAX_TOKENS") {
      throw new ApiHttpError(
        422,
        "Gemini reached the output token limit (65,536 tokens) before finishing the JSON. Try generating fewer scenes per request or choose a model with a larger supported output limit.",
      );
    }
    const output = response.text?.trim();
    if (!output) {
      if (candidate?.finishReason === "SAFETY") {
        throw new ApiHttpError(422, "Gemini blocked this response with its safety filter. Rephrase the topic or reference notes and try again.");
      }
      throw new ApiHttpError(422, "Gemini returned no text. Try again with a shorter topic.");
    }
    return { data: extractJson(output), modelUsed: targetModel };
  };

  try {
    return await withTransientRetry(
      () => callModel(modelId, Math.min(primaryTimeoutMs, Math.max(1, remainingMs()))),
      signal,
      () => remainingMs() >= (timeoutMs >= 30_000 ? 15_000 : 120),
    );
  } catch (error) {
    const { status, message } = extractErrorDetails(error);
    if (signal?.aborted) {
      throw new ApiHttpError(499, "Request cancelled.");
    }

    const timedOut = isTimeoutError(status, message);
    const overloaded = isTransientOverloadError(status, message);
    const incompleteJson = isIncompleteJsonError(status, message);

    if (incompleteJson && remainingMs() >= minFallbackMs) {
      const strictParts = [
        ...parts,
        {
          text: "\n\nCRITICAL JSON VALIDITY RULE: Output ONE complete, strictly valid JSON object only. Keep every string concise and properly escaped (escape any quotes and newlines inside string values) so the JSON closes cleanly without truncation.",
        },
      ];
      try {
        return await callModel(modelId, Math.min(primaryTimeoutMs, Math.max(1, remainingMs())), strictParts);
      } catch {
        // If the same model still fails, try a reliable high-limit Flash model below.
        const fallbackCandidates = PREFERRED_PROMPT_MODELS.filter((id) => id !== modelId).slice(0, 2);
        for (const backupId of fallbackCandidates) {
          const budget = remainingMs();
          if (signal?.aborted || budget < minFallbackMs) break;
          try {
            const backupTimeout = timeoutMs >= 30_000 ? Math.min(budget, 45_000) : budget;
            const recovered = await callModel(backupId, backupTimeout, strictParts);
            return { ...recovered, fallbackReason: "overload" };
          } catch {
            // Try next fallback candidate.
          }
        }
      }
    }

    if (isUnsupportedModelError(status, message) && remainingMs() >= minFallbackMs) {
      const discovered = await listSupportedTextModels(
        ai,
        Math.min(modelsTimeoutMs, Math.max(500, Math.floor(remainingMs() / 4))),
        signal,
      ).catch(() => []);
      const fallback = pickRecommendedModel(discovered.filter((item) => item.id !== modelId));
      if (fallback) {
        try {
          const result = await withTransientRetry(
            () => callModel(fallback.id, Math.max(1, remainingMs())),
            signal,
            () => remainingMs() >= (timeoutMs >= 30_000 ? 15_000 : 120),
          );
          return { ...result, fallbackReason: "unsupported" };
        } catch (retryError) {
          const retryDetails = extractErrorDetails(retryError);
          throw buildUserFriendlyGeminiError(retryDetails.status, retryDetails.message, fallback.id);
        }
      }
    }

    // If the selected model stalls/times out or remains overloaded after retries,
    // automatically switch to faster verified Flash models within remaining budget.
    let triedFallback = false;
    if ((timedOut || overloaded) && remainingMs() >= minFallbackMs) {
      const discoveryBudget = timeoutMs >= 30_000
        ? Math.min(modelsTimeoutMs, 5_000, Math.floor(remainingMs() / 4))
        : Math.max(40, Math.floor(remainingMs() / 4));
      const discovered = typeof ai.models.list === "function"
        ? await listSupportedTextModels(ai, discoveryBudget, signal).catch(() => [])
        : [];
      const fallbackPool = discovered.length
        ? discovered
        : PREFERRED_PROMPT_MODELS.map((id) => ({ id, displayName: id, provider: "gemini" as const }));
      const backups = rankFallbackModels(fallbackPool, modelId);
      for (const backup of backups) {
        const budget = remainingMs();
        if (signal?.aborted || budget < minFallbackMs) break;
        triedFallback = true;
        try {
          const backupTimeout = timeoutMs >= 30_000 ? Math.min(budget, 40_000) : budget;
          const result = await callModel(backup.id, backupTimeout);
          return { ...result, fallbackReason: timedOut ? "timeout" : "overload" };
        } catch {
          // Try the next backup model if this one also stalls or is busy.
        }
      }
    }

    if (timedOut && triedFallback) {
      const waitedSeconds = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      throw new ApiHttpError(
        500,
        `Gemini request timed out after ${waitedSeconds}s (faster backup models also did not respond in time). Please try again or switch to Gemini 3.5 Flash / Gemini 3.5 Flash Lite in Settings.`,
      );
    }

    throw buildUserFriendlyGeminiError(status, message, modelId);
  }
}

export function createApiApp(options: CreateApiAppOptions = {}): express.Express {
  const app = express();
  const bodyLimit = options.bodyLimit ?? REQUEST_BODY_LIMIT;
  const requestTimeoutMs = options.requestTimeoutMs ?? DEFAULT_GENERATE_TIMEOUT_MS;
  const probeTimeoutMs = options.probeTimeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS;
  const modelsTimeoutMs = options.modelsTimeoutMs ?? DEFAULT_MODELS_TIMEOUT_MS;
  const getClient = options.createClient ?? createGeminiClient;
  const fetchImpl = options.fetchFn ?? globalThis.fetch;
  const getKeys = options.getApiKeys ?? (() => ({
    geminiApiKey: process.env.GEMINI_API_KEY?.trim(),
    radiumApiKey: process.env.RADIUM_API_KEY?.trim(),
    openrouterApiKey: process.env.OPENROUTER_API_KEY?.trim(),
  }));

  app.use(express.json({ limit: bodyLimit }));

  app.get("/api/gemini/status", (_req: Request, res: Response) => {
    const keys = getKeys();
    const geminiConfigured = Boolean(keys.geminiApiKey);
    const radiumConfigured = Boolean(keys.radiumApiKey);
    const openrouterConfigured = Boolean(keys.openrouterApiKey);
    res.json({
      configured: geminiConfigured || radiumConfigured || openrouterConfigured,
      geminiConfigured,
      radiumConfigured,
      openrouterConfigured,
      defaultModel: geminiConfigured
        ? DEFAULT_GEMINI_MODEL
        : radiumConfigured
          ? DEFAULT_RADIUM_MODEL
          : openrouterConfigured
            ? DEFAULT_OPENROUTER_MODEL
            : DEFAULT_GEMINI_MODEL,
      imageModel: IMAGE_MODEL,
    });
  });

  app.get("/api/gemini/models", async (_req: Request, res: Response) => {
    const abortController = createDisconnectAbortController(res);
    try {
      const keys = getKeys();
      const canUseGemini = Boolean(options.createClient || keys.geminiApiKey);
      const canUseRadium = Boolean(keys.radiumApiKey);
      const canUseOpenRouter = Boolean(keys.openrouterApiKey);
      if (!canUseGemini && !canUseRadium && !canUseOpenRouter) {
        throw new ApiHttpError(
          500,
          "No AI API key is configured on the server. Add GEMINI_API_KEY, RADIUM_API_KEY, or OPENROUTER_API_KEY in Settings > Secrets.",
        );
      }

      const settled = await Promise.allSettled([
        canUseGemini ? listSupportedTextModels(getClient(), modelsTimeoutMs, abortController.signal) : Promise.resolve([] as GeminiModelOption[]),
        canUseRadium && keys.radiumApiKey ? listSupportedRadiumModels(keys.radiumApiKey, modelsTimeoutMs, abortController.signal, fetchImpl) : Promise.resolve([] as GeminiModelOption[]),
        canUseOpenRouter && keys.openrouterApiKey ? listSupportedOpenRouterModels(keys.openrouterApiKey, modelsTimeoutMs, abortController.signal, fetchImpl) : Promise.resolve([] as GeminiModelOption[]),
      ]);

      if (res.writableEnded) return;

      const combined: GeminiModelOption[] = [];
      let firstError: unknown = null;
      for (const entry of settled) {
        if (entry.status === "fulfilled") combined.push(...entry.value);
        else if (!firstError) firstError = entry.reason;
      }

      if (!combined.length && firstError) {
        throw firstError;
      }

      res.json({ models: combined });
    } catch (error) {
      if (res.writableEnded) return;
      const { status, message } = extractErrorDetails(error);
      const formatted = buildUserFriendlyGeminiError(status, message);
      res.status(toClientErrorStatus(formatted.status)).json({ error: formatted.message });
    }
  });

  app.post("/api/gemini/probe", async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const abortController = createDisconnectAbortController(res);
    let modelId = DEFAULT_GEMINI_MODEL;
    try {
      const body = probeBodySchema.parse(req.body);
      modelId = normalizeModelId(body.model, { replaceLegacyDefault: false });
      let text: string | undefined;
      let safetyBlocked = false;

      if (isRadiumModelId(modelId)) {
        const radiumKey = getKeys().radiumApiKey;
        if (!radiumKey) {
          throw new ApiHttpError(
            401,
            "Radium API key is not configured on the server. Add RADIUM_API_KEY in Settings > Secrets.",
          );
        }
        const reply = await callRadiumChatCompletion(
          radiumKey,
          modelId,
          [{ role: "user", content: "Reply with exactly OK." }],
          {
            maxTokens: 16,
            timeoutMs: probeTimeoutMs,
            signal: abortController.signal,
            fetchImpl,
          },
        );
        text = reply.text;
      } else if (isOpenRouterModelId(modelId)) {
        const openrouterKey = getKeys().openrouterApiKey;
        if (!openrouterKey) {
          throw new ApiHttpError(
            401,
            "OpenRouter API key is not configured on the server. Add OPENROUTER_API_KEY in Settings > Secrets.",
          );
        }
        const reply = await callOpenRouterChatCompletion(
          openrouterKey,
          modelId,
          [{ role: "user", content: "Reply with exactly OK." }],
          {
            maxTokens: 16,
            timeoutMs: probeTimeoutMs,
            signal: abortController.signal,
            fetchImpl,
          },
        );
        text = reply.text;
      } else {
        const ai = getClient();
        const response = await withTimeout(
          (opSignal) => ai.models.generateContent({
            model: modelId,
            contents: "Reply with exactly OK.",
            config: { abortSignal: opSignal },
          }),
          probeTimeoutMs,
          abortController.signal,
          "Gemini model test timed out after " + Math.max(1, Math.round(probeTimeoutMs / 1000)) + "s. Try again or select a faster model.",
        );
        const candidate = response.candidates?.[0];
        text = response.text?.trim();
        safetyBlocked = candidate?.finishReason === "SAFETY";
      }

      if (res.writableEnded) return;
      let result: GeminiModelCheck;
      if (text) {
        result = { modelId, displayName: modelId, status: "ready", message: "Live text-generation test succeeded.", durationMs: Date.now() - startedAt };
      } else if (safetyBlocked) {
        result = { modelId, displayName: modelId, status: "error", message: "The test prompt was blocked by a safety filter. This does not necessarily mean the model is unavailable.", durationMs: Date.now() - startedAt };
      } else {
        result = { modelId, displayName: modelId, status: "error", message: "The API responded, but returned no text for this test request.", durationMs: Date.now() - startedAt };
      }
      res.json(result);
    } catch (error) {
      if (res.writableEnded) return;
      const { status, message } = extractErrorDetails(error);
      const lower = message.toLowerCase();
      const provider = detectProviderFromModelId(modelId);
      const secretLabel = provider === "radium"
        ? "RADIUM_API_KEY"
        : provider === "openrouter"
          ? "OPENROUTER_API_KEY"
          : "Gemini API key";
      let checkStatus: GeminiModelCheckStatus = "error";
      let friendly = message;
      if (status === 401 || /api[_ ]key.*(invalid|not valid|rejected|not configured)|api_key_invalid|unauthorized/.test(lower)) {
        checkStatus = "key-error";
        friendly = message.includes("Settings > Secrets")
          ? message
          : message + ` Check your ${secretLabel} in Settings > Secrets.`;
      } else if (status === 429 || /quota|rate.?limit|resource.?exhausted/i.test(message)) {
        checkStatus = "quota";
        friendly = "Quota or rate limit reached for this request. Try again later; this model cannot be confirmed as usable right now. " + message;
      } else if (isTransientOverloadError(status, message)) {
        checkStatus = "quota";
        friendly = "Temporary high demand on this model. Try again shortly or select another model. " + message;
      } else if ([400, 403, 404].includes(status)) {
        checkStatus = "unavailable";
        friendly = message + " This model may not be available to generate content with the active server key.";
      }
      const result: GeminiModelCheck = {
        modelId,
        displayName: modelId,
        status: checkStatus,
        message: friendly,
        durationMs: Date.now() - startedAt,
      };
      res.json(result);
    }
  });

  app.post("/api/gemini/generate-json", async (req: Request, res: Response) => {
    const abortController = createDisconnectAbortController(res);
    try {
      const body = generateJsonBodySchema.parse(req.body);
      const keys = getKeys();
      const hasGemini = Boolean(options.createClient || keys.geminiApiKey);
      const defaultModel = hasGemini
        ? DEFAULT_GEMINI_MODEL
        : keys.radiumApiKey
          ? DEFAULT_RADIUM_MODEL
          : keys.openrouterApiKey
            ? DEFAULT_OPENROUTER_MODEL
            : DEFAULT_GEMINI_MODEL;
      const modelId = normalizeModelId(body.model, { defaultModel });

      if (isRadiumModelId(modelId)) {
        if (!keys.radiumApiKey) {
          throw new ApiHttpError(
            500,
            "Radium API key is not configured on the server. Add RADIUM_API_KEY in Settings > Secrets.",
          );
        }
        const result = await runRadiumGenerateJson(
          keys.radiumApiKey,
          modelId,
          body.prompt,
          body.referenceImages,
          abortController.signal,
          requestTimeoutMs,
          modelsTimeoutMs,
          fetchImpl,
        );
        if (res.writableEnded) return;
        res.json(result);
        return;
      }

      if (isOpenRouterModelId(modelId)) {
        if (!keys.openrouterApiKey) {
          throw new ApiHttpError(
            500,
            "OpenRouter API key is not configured on the server. Add OPENROUTER_API_KEY in Settings > Secrets.",
          );
        }
        const result = await runOpenRouterGenerateJson(
          keys.openrouterApiKey,
          modelId,
          body.prompt,
          body.referenceImages,
          abortController.signal,
          requestTimeoutMs,
          modelsTimeoutMs,
          fetchImpl,
        );
        if (res.writableEnded) return;
        res.json(result);
        return;
      }

      const ai = getClient();
      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
        { text: body.prompt },
        ...body.referenceImages.map((image) => ({
          inlineData: { mimeType: image.mimeType, data: image.data },
        })),
      ];
      const result = await runGenerateJson(ai, modelId, parts, abortController.signal, requestTimeoutMs, modelsTimeoutMs);
      if (res.writableEnded) return;
      res.json(result);
    } catch (error) {
      if (res.writableEnded) return;
      const { status, message } = extractErrorDetails(error);
      res.status(toClientErrorStatus(status)).json({ error: message });
    }
  });

  app.post("/api/gemini/generate-image", async (req: Request, res: Response) => {
    const abortController = createDisconnectAbortController(res);
    try {
      const body = generateImageBodySchema.parse(req.body);
      const ai = getClient();
      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
        { text: body.prompt },
        ...body.references.map((image) => ({
          inlineData: { mimeType: image.mimeType, data: image.data },
        })),
      ];
      const response = await withTransientRetry(() => withTimeout(
        (opSignal) => ai.models.generateContent({
          model: IMAGE_MODEL,
          contents: { parts },
          config: {
            imageConfig: {
              aspectRatio: body.aspectRatio,
              imageSize: "1K",
            },
            abortSignal: opSignal,
          },
        }),
        requestTimeoutMs,
        abortController.signal,
      ), abortController.signal);
      if (res.writableEnded) return;
      const responseParts = response.candidates?.[0]?.content?.parts ?? [];
      const imagePart = responseParts.find((part) => part.inlineData?.data);
      if (!imagePart?.inlineData?.data) {
        throw new ApiHttpError(422, "Gemini returned no image. Try a shorter prompt or a simpler reference image.");
      }
      res.json({
        data: imagePart.inlineData.data,
        mimeType: imagePart.inlineData.mimeType || "image/png",
      });
    } catch (error) {
      if (res.writableEnded) return;
      const { status, message } = extractErrorDetails(error);
      const formatted = buildUserFriendlyGeminiError(status, message, IMAGE_MODEL);
      res.status(toClientErrorStatus(formatted.status)).json({ error: formatted.message });
    }
  });

  app.use("/api", (_req: Request, res: Response) => {
    res.status(404).json({ error: "API endpoint not found." });
  });

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err);
    const errorObj = err as { status?: number; statusCode?: number; type?: string };
    const status = errorObj?.status ?? errorObj?.statusCode;
    if (errorObj?.type === "entity.too.large" || status === 413) {
      res.status(413).json({
        error: "Request payload is too large. Remove or compress large reference images and try again.",
      });
      return;
    }
    if (errorObj?.type === "entity.parse.failed" || (err instanceof SyntaxError && status === 400)) {
      res.status(400).json({
        error: "Malformed JSON in request body.",
      });
      return;
    }
    if (req.path.startsWith("/api/")) {
      const safeStatus = typeof status === "number" ? toClientErrorStatus(status) : 500;
      const message = err instanceof ApiHttpError
        ? err.message
        : safeStatus === 400
          ? "Invalid request."
          : "Unexpected server error. Please try again.";
      res.status(safeStatus).json({ error: message });
      return;
    }
    return next(err);
  });

  return app;
}

async function startServer(): Promise<void> {
  const app = createApiApp();
  const isTsxRuntime = process.argv.some((arg) => arg.includes("tsx"))
    || process.execArgv.some((arg) => arg.includes("tsx"))
    || Boolean(process.env.TSX_TSCONFIG_PATH);
  const useProductionAssets = process.env.NODE_ENV === "production"
    || (!isTsxRuntime && process.env.npm_lifecycle_event !== "dev" && fs.existsSync(path.join(distDir, "index.html")));

  if (useProductionAssets) {
    app.use(express.static(distDir));
    app.use((req: Request, res: Response, next) => {
      if (req.path.startsWith("/api/")) return next();
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, host: "0.0.0.0" },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log("MM Storyboard Studio server listening on http://0.0.0.0:" + PORT);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  void startServer();
}
