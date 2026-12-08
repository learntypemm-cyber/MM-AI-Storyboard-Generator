import type { ReferenceImage } from "../types";

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash";
export const RADIUM_MODEL_PREFIX = "radium:";
export const DEFAULT_RADIUM_MODEL = "radium:clarke-1.0";
export const OPENROUTER_MODEL_PREFIX = "openrouter:";
export const DEFAULT_OPENROUTER_MODEL = "openrouter:google/gemini-2.5-flash";

// Previous hardcoded defaults that do not support generateContent on Gemini API endpoints.
const UNSUPPORTED_DEFAULT_MODELS = new Set(["gemini-3.8-flash"]);

const DEPRECATED_MODEL_PATTERN = /^gemini-(?:1\.|2\.0)/i;
const RETIRED_MODEL_PATTERN = /^gemini-(?:1\.|2\.0|2\.5)/i;
const PREVIEW_MODEL_PATTERN = /(preview|experimental|exp)/i;
const PAID_ONLY_TEXT_MODELS = new Set(["gemini-4-argon", "gemini-4-carbon", "gemini-4-neon"]);
const BARE_RADIUM_MODEL_PATTERN = /^(?:hal|clarke|tycho)-[a-z0-9._-]+$/i;
const OPENROUTER_MODEL_ID_PATTERN = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*(?::[a-z0-9._-]+)?$/;

export type GeminiModelOption = { id: string; displayName: string; provider?: "gemini" | "radium" | "openrouter" };
export type PromptModelPreset = GeminiModelOption & {
  badgeEn: string;
  badgeMy: string;
  noteEn: string;
  noteMy: string;
};

export const PROMPT_MODEL_PRESETS: readonly PromptModelPreset[] = [
  {
    id: DEFAULT_GEMINI_MODEL,
    displayName: "Gemini 3.5 Flash",
    badgeEn: "Default · Fast & Quality",
    badgeMy: "Default · မြန်ဆန် + ကောင်း",
    noteEn: "Fast, reliable structured JSON prompts & Burmese scripts",
    noteMy: "အမြန်ဆန်ဆုံးနဲ့ အတည်ငြိမ်ဆုံး Prompt / မြန်မာဇာတ်ညွှန်းထုတ်ပေးနိုင်",
  },
  {
    id: "gemini-3.5-flash-lite",
    displayName: "Gemini 3.5 Flash Lite",
    badgeEn: "Ready · Fastest",
    badgeMy: "အသင့် · အမြန်ဆုံး",
    noteEn: "Ultra-fast prompt generation & quick scene edits",
    noteMy: "အမြန်ဆုံး Prompt ထုတ်ဖို့နဲ့ ပြန်ပြင်ဖို့ သင့်တော်",
  },
  {
    id: "gemini-3.1-flash-lite",
    displayName: "Gemini 3.1 Flash Lite",
    badgeEn: "Ready · Lite",
    badgeMy: "အသင့် · မြန်ဆန်",
    noteEn: "Low latency backup for rapid drafts & translations",
    noteMy: "မြန်မြန်အဖြေထုတ်ပေးပြီး ဘာသာပြန်/မူကြမ်းအတွက် ကောင်း",
  },
  {
    id: "gemini-3.6-flash",
    displayName: "Gemini 3.6 Flash",
    badgeEn: "Flash",
    badgeMy: "Flash",
    noteEn: "Alternative Flash model for prompt packages",
    noteMy: "Prompt package ထုတ်ဖို့ နောက်ထပ် Flash model",
  },
  {
    id: "gemini-4-hydrogen",
    displayName: "Gemini 4 Hydrogen",
    badgeEn: "Deep · Slower",
    badgeMy: "နက်နဲ · ကြာနိုင်",
    noteEn: "Creative depth, but slower and may auto-fallback under load",
    noteMy: "အသေးစိတ်ကောင်းသော်လည်း ကြာနိုင်/busy ဖြစ်နိုင် (ကြာလျှင် Flash သို့ အလိုအလျောက် ပြောင်းပေး)",
  },
] as const;

export const RADIUM_MODEL_PRESETS: readonly PromptModelPreset[] = [
  {
    id: "radium:clarke-1.0",
    displayName: "Radium Clarke 1.0",
    provider: "radium",
    badgeEn: "Radium · Balanced",
    badgeMy: "Radium · မျှတ",
    noteEn: "Balanced production speed and quality via Radium API",
    noteMy: "Radium API နဲ့ မြန်ဆန်ပြီး Prompt အရည်အသွေးမျှတ",
  },
  {
    id: "radium:hal-2.0",
    displayName: "Radium Hal 2.0",
    provider: "radium",
    badgeEn: "Radium · Reasoning",
    badgeMy: "Radium · အရည်အသွေးမြင့်",
    noteEn: "Deepest Radium reasoning for complex scripts & direction",
    noteMy: "ဇာတ်ညွှန်းရှုပ်ထွေးမှုနဲ့ Director prompt အတွက် အဆင့်မြင့် Radium model",
  },
  {
    id: "radium:tycho-1.0",
    displayName: "Radium Tycho 1.0",
    provider: "radium",
    badgeEn: "Radium · Fast",
    badgeMy: "Radium · မြန်ဆန်",
    noteEn: "High-speed Radium model for quick drafts & translations",
    noteMy: "အမြန်ဆုံး မူကြမ်းနဲ့ ဘာသာပြန်ထုတ်ဖို့ Radium model",
  },
] as const;

export const OPENROUTER_MODEL_PRESETS: readonly PromptModelPreset[] = [
  {
    id: DEFAULT_OPENROUTER_MODEL,
    displayName: "OpenRouter · Gemini 2.5 Flash",
    provider: "openrouter",
    badgeEn: "OpenRouter · Fast",
    badgeMy: "OpenRouter · မြန်",
    noteEn: "Fast multimodal JSON prompts & reference images via OpenRouter",
    noteMy: "OpenRouter နဲ့ မြန်ဆန်ပြီး JSON prompt + reference ပုံပါ တွဲသုံးနိုင်",
  },
  {
    id: "openrouter:openai/gpt-4o-mini",
    displayName: "OpenRouter · GPT-4o Mini",
    provider: "openrouter",
    badgeEn: "OpenRouter · JSON",
    badgeMy: "OpenRouter · JSON",
    noteEn: "Fast structured JSON prompts & reference image analysis",
    noteMy: "JSON format တည်ငြိမ်ပြီး reference ပုံများနဲ့ မြန်ဆန်စွာ ထုတ်ပေးနိုင်",
  },
  {
    id: "openrouter:anthropic/claude-sonnet-4",
    displayName: "OpenRouter · Claude Sonnet 4",
    provider: "openrouter",
    badgeEn: "OpenRouter · Story",
    badgeMy: "OpenRouter · ဇာတ်ညွှန်း",
    noteEn: "Strong natural Burmese storytelling and director detail",
    noteMy: "မြန်မာဇာတ်ညွှန်း စာသားသဘာဝကျပြီး အသေးစိတ်ကောင်း",
  },
  {
    id: "openrouter:deepseek/deepseek-chat-v3-0324",
    displayName: "OpenRouter · DeepSeek V3",
    provider: "openrouter",
    badgeEn: "OpenRouter · Value",
    badgeMy: "OpenRouter · သက်သာ",
    noteEn: "Cost-effective text scripting and JSON prompt drafting",
    noteMy: "စျေးသက်သာပြီး ဇာတ်ညွှန်းနဲ့ Prompt မူကြမ်းအတွက် သင့်တော်",
  },
] as const;

const PREFERRED_PROMPT_MODELS = [
  ...PROMPT_MODEL_PRESETS.map((item) => item.id),
  "gemini-3.7-flash",
  ...RADIUM_MODEL_PRESETS.map((item) => item.id),
  ...OPENROUTER_MODEL_PRESETS.map((item) => item.id),
] as const;

export function isRadiumModelId(modelId: string): boolean {
  const clean = modelId.trim().toLowerCase();
  return clean.startsWith(RADIUM_MODEL_PREFIX) || BARE_RADIUM_MODEL_PATTERN.test(clean);
}

export function isOpenRouterModelId(modelId: string): boolean {
  return modelId.trim().toLowerCase().startsWith(OPENROUTER_MODEL_PREFIX);
}

export function isPaidOnlyGeminiModel(modelId: string): boolean {
  return PAID_ONLY_TEXT_MODELS.has(modelId.trim().toLowerCase());
}

export type GeminiModelCheckStatus = "ready" | "quota" | "unavailable" | "key-error" | "error";
export type GeminiModelCheck = {
  modelId: string;
  displayName: string;
  status: GeminiModelCheckStatus;
  message: string;
  durationMs: number;
};

export function resolveStoredGeminiModel(value: string | null | undefined): string {
  const trimmed = value?.trim() ?? "";
  if (!trimmed || UNSUPPORTED_DEFAULT_MODELS.has(trimmed.toLowerCase())) {
    return DEFAULT_GEMINI_MODEL;
  }
  return trimmed;
}

export function pickRecommendedGeminiModel(options: GeminiModelOption[]): GeminiModelOption | undefined {
  if (!options.length) return undefined;
  const nonRetired = options.filter((item) => item.provider === "openrouter" || !RETIRED_MODEL_PATTERN.test(item.id));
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

export function normalizeGeminiModelName(value: string): string {
  let model = value.trim();
  if (!model) model = DEFAULT_GEMINI_MODEL;

  const cleanInput = model.split("?")[0].split("#")[0].trim();
  const lowerInput = cleanInput.toLowerCase();
  if (lowerInput.startsWith(RADIUM_MODEL_PREFIX) || BARE_RADIUM_MODEL_PATTERN.test(lowerInput)) {
    const rawRadium = lowerInput.startsWith(RADIUM_MODEL_PREFIX)
      ? cleanInput.slice(RADIUM_MODEL_PREFIX.length).trim().toLowerCase().replace(/\s+/g, "-")
      : lowerInput;
    if (!rawRadium || rawRadium.includes("..") || rawRadium.includes("//") || !/^[a-z0-9][a-z0-9._/-]*$/.test(rawRadium)) {
      throw new Error('Invalid Radium model name. Use an ID such as "' + DEFAULT_RADIUM_MODEL + '".');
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
      throw new Error('Invalid OpenRouter model name. Use an ID such as "' + DEFAULT_OPENROUTER_MODEL + '".');
    }
    return OPENROUTER_MODEL_PREFIX + rawOpenRouter;
  }

  // Accept an API model ID, models/<id>, or a full Gemini API URL.
  const marker = "models/";
  const markerIndex = lowerInput.lastIndexOf(marker);
  if (markerIndex >= 0) {
    model = cleanInput.slice(markerIndex + marker.length);
  } else if (cleanInput.includes("/")) {
    throw new Error('Invalid Gemini model name. Enter an API model ID such as "' + DEFAULT_GEMINI_MODEL + '" or prefix OpenRouter models with "' + OPENROUTER_MODEL_PREFIX + '".');
  } else {
    model = cleanInput;
  }

  const suffix = ":generateContent";
  if (model.toLowerCase().endsWith(suffix)) model = model.slice(0, -suffix.length);
  model = model.trim().toLowerCase().replace(/\s+/g, "-");

  if (!/^[a-z0-9][a-z0-9._-]*$/.test(model)) {
    throw new Error('Invalid Gemini model name. Enter an API model ID such as "' + DEFAULT_GEMINI_MODEL + '" without a URL, "models/" prefix, or ":generateContent" suffix.');
  }
  return model;
}

export async function parseApiJson<T>(response: Response): Promise<T> {
  const contentType = response.headers?.get?.("content-type") ?? "";
  if (contentType.includes("text/html")) {
    throw new Error("The server returned an HTML fallback page instead of JSON. Wait a moment and try again.");
  }
  return await response.json().catch(() => ({})) as T;
}

export type GeminiServerStatus = {
  configured: boolean;
  geminiConfigured?: boolean;
  radiumConfigured?: boolean;
  openrouterConfigured?: boolean;
  defaultModel: string;
  imageModel: string;
};

export async function fetchGeminiStatus(signal?: AbortSignal): Promise<GeminiServerStatus> {
  const response = await fetch("/api/gemini/status", { signal });
  const payload = await parseApiJson<Partial<GeminiServerStatus> & { error?: string }>(response);
  if (!response.ok || typeof payload.configured !== "boolean") {
    throw new Error(payload.error || "Could not check Gemini server status.");
  }
  return {
    configured: payload.configured,
    geminiConfigured: payload.geminiConfigured,
    radiumConfigured: payload.radiumConfigured,
    openrouterConfigured: payload.openrouterConfigured,
    defaultModel: payload.defaultModel || DEFAULT_GEMINI_MODEL,
    imageModel: payload.imageModel || "",
  };
}

export async function listGeminiModels(signal?: AbortSignal): Promise<GeminiModelOption[]> {
  const response = await fetch("/api/gemini/models", { signal });
  const payload = await parseApiJson<{ models?: GeminiModelOption[]; error?: string }>(response);
  if (!response.ok) {
    throw new Error(payload.error || "Could not load models. Please try again.");
  }
  const seen = new Set<string>();
  const models = (payload.models || []).filter((item) => {
    if (!item?.id || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
  if (!models.length) {
    throw new Error("No compatible Gemini text models were listed.");
  }
  return models;
}

export async function probeGeminiModel(modelInput: string, signal?: AbortSignal): Promise<GeminiModelCheck> {
  const startedAt = Date.now();
  let modelId = modelInput;
  try {
    modelId = normalizeGeminiModelName(modelInput);
    const response = await fetch("/api/gemini/probe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: modelId }),
      signal,
    });
    const payload = await parseApiJson<Partial<GeminiModelCheck> & { error?: string }>(response);
    if (!response.ok) {
      return {
        modelId,
        displayName: modelId,
        status: "error",
        message: payload.error || ("Gemini model test failed (" + response.status + ")."),
        durationMs: Date.now() - startedAt,
      };
    }
    if (payload.status && payload.message) {
      return {
        modelId: payload.modelId || modelId,
        displayName: payload.displayName || modelId,
        status: payload.status,
        message: payload.message,
        durationMs: typeof payload.durationMs === "number" ? payload.durationMs : Date.now() - startedAt,
      };
    }
    return {
      modelId,
      displayName: modelId,
      status: "error",
      message: "Unexpected response from model test endpoint.",
      durationMs: Date.now() - startedAt,
    };
  } catch (error) {
    if (signal?.aborted || (error instanceof DOMException && error.name === "AbortError")) {
      throw error;
    }
    return {
      modelId,
      displayName: modelId,
      status: "error",
      message: error instanceof Error ? error.message : "Could not test this model.",
      durationMs: Date.now() - startedAt,
    };
  }
}

export async function testGeminiModel(modelInput: string, signal?: AbortSignal): Promise<{ modelId: string; displayName: string }> {
  const result = await probeGeminiModel(modelInput, signal);
  if (result.status !== "ready") throw new Error(result.message);
  return { modelId: result.modelId, displayName: result.displayName };
}

export function isAbortError(error: unknown): boolean {
  if (typeof DOMException !== "undefined" && error instanceof DOMException && error.name === "AbortError") {
    return true;
  }
  return error instanceof Error && (error.name === "AbortError" || /\bAbortError\b|operation was aborted|user aborted/i.test(error.message));
}

export async function generateJson<T>(
  model: string,
  prompt: string,
  referenceImages: ReferenceImage[] = [],
  signal?: AbortSignal,
): Promise<T> {
  if (signal?.aborted) {
    throw new DOMException("The operation was aborted.", "AbortError");
  }
  const modelId = normalizeGeminiModelName(model);
  const references = referenceImages
    .filter((image) => image.data && image.mimeType.startsWith("image/"))
    .map(({ mimeType, data }) => ({ mimeType, data }));

  const response = await fetch("/api/gemini/generate-json", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: modelId, prompt, referenceImages: references }),
    signal,
  });

  if (signal?.aborted) {
    throw new DOMException("The operation was aborted.", "AbortError");
  }

  const payload = await parseApiJson<{
    data?: T;
    modelUsed?: string;
    fallbackReason?: "unsupported" | "overload" | "timeout";
    error?: string;
  }>(response);

  if (signal?.aborted) {
    throw new DOMException("The operation was aborted.", "AbortError");
  }

  if (!response.ok) {
    throw new Error(payload.error || ("Gemini request failed (" + response.status + ")."));
  }

  if (
    payload.modelUsed
    && payload.modelUsed !== modelId
    && typeof window !== "undefined"
  ) {
    if (payload.fallbackReason !== "overload" && payload.fallbackReason !== "timeout") {
      window.dispatchEvent(new CustomEvent("gemini-model-fallback", { detail: payload.modelUsed }));
    }
    if (payload.fallbackReason === "timeout" || payload.fallbackReason === "overload") {
      window.dispatchEvent(new CustomEvent("gemini-model-recovered", {
        detail: {
          requestedModel: modelId,
          modelUsed: payload.modelUsed,
          reason: payload.fallbackReason,
        },
      }));
    }
  }

  if (payload.data === undefined) {
    throw new Error("Gemini returned no structured data. Please try again.");
  }

  return payload.data;
}
