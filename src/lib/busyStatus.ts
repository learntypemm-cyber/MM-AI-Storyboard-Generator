import type { PromptMode } from "../types";
import { OPENROUTER_MODEL_PRESETS, PROMPT_MODEL_PRESETS, RADIUM_MODEL_PRESETS } from "./gemini";
import type { UiLanguage } from "./i18n";

export type BusyStatusSummary = {
  title: string;
  detail: string;
  badgeText: string;
  isAiTask: boolean;
  modelLabel?: string;
};

export function formatElapsedTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

export function resolveModelDisplayName(modelId: string): string {
  const clean = modelId.trim();
  if (!clean) return "";
  const preset = [...PROMPT_MODEL_PRESETS, ...RADIUM_MODEL_PRESETS, ...OPENROUTER_MODEL_PRESETS].find(
    (item) => item.id === clean || item.id === `radium:${clean}` || item.id === `openrouter:${clean}`,
  );
  return preset ? preset.displayName : clean;
}

export function describeBusyTask(
  busyKey: string | null | undefined,
  options: {
    uiLang: UiLanguage;
    model?: string;
    assetProgress?: string;
    elapsedSeconds?: number;
    promptMode?: PromptMode;
  },
): BusyStatusSummary | null {
  const key = typeof busyKey === "string" ? busyKey.trim() : "";
  if (!key) return null;

  const { uiLang, model = "", assetProgress = "", elapsedSeconds = 0, promptMode } = options;
  const elapsed = formatElapsedTime(elapsedSeconds);
  const modelLabel = resolveModelDisplayName(model);

  let titleEn = "Working on your project…";
  let titleMy = "လုပ်ဆောင်နေပါတယ်…";
  let isAiTask = true;

  if (key === "screenplays") {
    if (promptMode === "english") {
      titleEn = "Writing 3 English-ready screenplays…";
      titleMy = "English prompt အတွက် ဇာတ်ညွှန်း ၃ မျိုး ရေးသားနေပါတယ်…";
    } else {
      titleEn = "Writing 3 Burmese screenplays…";
      titleMy = "မြန်မာဇာတ်ညွှန်း ၃ မျိုး ရေးသားနေပါတယ်…";
    }
  } else if (key === "polish") {
    titleEn = "Polishing screenplay & opening hook…";
    titleMy = "ဇာတ်ညွှန်းနှင့် အဖွင့် Hook ကို ချောရေးနေပါတယ်…";
  } else if (key === "inventory") {
    titleEn = "Extracting characters, locations & scenes…";
    titleMy = "ဇာတ်ကောင်၊ နောက်ခံနှင့် Scene စာရင်း ခွဲထုတ်နေပါတယ်…";
  } else if (key === "storyboard") {
    titleEn = "Generating scene prompts from approved screenplay…";
    titleMy = "အတည်ပြုထားသော ဇာတ်ညွှန်းမှ Scene prompts ထုတ်နေပါတယ်…";
  } else if (key === "reference-translation-all") {
    titleEn = "Translating all reference prompts to English…";
    titleMy = "Reference prompt အားလုံးကို English ပြန်ဆိုနေပါတယ်…";
  } else if (key === "translation") {
    titleEn = "Translating storyboard draft & prompts…";
    titleMy = "Storyboard နှင့် Prompt များကို ဘာသာပြန်ဆိုနေပါတယ်…";
  } else if (key === "assets") {
    titleEn = "Preparing reference prompts & visual assets…";
    titleMy = "Reference prompts နှင့် ပုံအညွှန်းများ ပြင်ဆင်နေပါတယ်…";
  } else if (key === "broll") {
    titleEn = "Generating B-Roll cutaway prompts…";
    titleMy = "B-Roll cutaway prompts ထုတ်နေပါတယ်…";
  } else if (key === "scene-batch") {
    titleEn = "Regenerating storyboard scene prompts…";
    titleMy = "Storyboard scene prompts များ ပြန်ထုတ်နေပါတယ်…";
  } else if (key === "shot-breakdown-all") {
    titleEn = "Splitting all storyboard scenes into multi-shot clips…";
    titleMy = "Scene အားလုံးကို Shot အသေးများအဖြစ် အစဉ်လိုက် ခွဲထုတ်နေပါတယ်…";
  } else if (key.startsWith("shot-breakdown-")) {
    titleEn = "Splitting scene into shot-by-shot prompts…";
    titleMy = "Scene ကို Shot အသေးများအဖြစ် ခွဲထုတ်နေပါတယ်…";
  } else if (key.startsWith("translate-shot-")) {
    titleEn = "Translating shot prompt to English…";
    titleMy = "Shot prompt ကို English ပြန်ဆိုနေပါတယ်…";
  } else if (key === "flow-download") {
    titleEn = "Packaging Flow prompt ZIP archive…";
    titleMy = "Flow prompt ZIP ဖိုင် ပြင်ဆင်နေပါတယ်…";
    isAiTask = false;
  } else if (key === "backup") {
    titleEn = "Creating project backup ZIP…";
    titleMy = "Project Backup ZIP ဖိုင် သိမ်းဆည်းနေပါတယ်…";
    isAiTask = false;
  } else if (key === "restore") {
    titleEn = "Restoring project from ZIP archive…";
    titleMy = "Backup ZIP ဖိုင်မှ Project ပြန်ဖွင့်နေပါတယ်…";
    isAiTask = false;
  } else if (key === "comfy") {
    titleEn = "Running ComfyUI workflow…";
    titleMy = "ComfyUI workflow လုပ်ဆောင်နေပါတယ်…";
    isAiTask = false;
  } else {
    titleEn = "Regenerating scene prompt…";
    titleMy = "Scene prompt ပြန်ထုတ်နေပါတယ်…";
  }

  const title = uiLang === "my" ? titleMy : titleEn;
  const parts: string[] = [];

  if (isAiTask && modelLabel) {
    parts.push(uiLang === "my" ? `မော်ဒယ်: ${modelLabel}` : `Model: ${modelLabel}`);
  }
  if (assetProgress.trim()) {
    parts.push(assetProgress.trim());
  }
  parts.push(
    isAiTask
      ? elapsedSeconds >= 40
        ? uiLang === "my"
          ? "အဖြေကြာနေပါက ပိုမြန်သော backup model ဖြင့် အလိုအလျောက် ဆက်ကြိုးစားပေးပါမည်။"
          : "Taking longer than usual — a faster backup model will be tried automatically if needed."
        : uiLang === "my"
          ? "AI ဆီမှ အဖြေစောင့်နေပါတယ် — Tab မပိတ်ဘဲ ခဏစောင့်ပေးပါ။"
          : "Waiting for AI response — please keep this tab open."
      : uiLang === "my"
        ? "ဖိုင်များ စီစဉ်နေပါတယ် — ခဏစောင့်ပေးပါ။"
        : "Processing files locally — please wait.",
  );

  const badgeText =
    uiLang === "my" ? `လုပ်နေပါတယ် · ${elapsed}` : `Working · ${elapsed}`;

  return {
    title,
    detail: parts.join(" · "),
    badgeText,
    isAiTask,
    modelLabel: modelLabel || undefined,
  };
}
