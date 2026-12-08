import { z } from "zod";
import type { UiLanguage } from "./i18n";
import { isQuotaExceededError } from "./projectLibraryStorage";

type SerializedZodIssue = {
  code?: unknown;
  path?: unknown;
  message?: unknown;
  minimum?: unknown;
};

function parseSerializedZodIssues(message: string): SerializedZodIssue[] | null {
  const trimmed = message.trim();
  if (!trimmed.startsWith("[") || !trimmed.endsWith("]")) return null;
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    const looksLikeZod = parsed.every(
      (entry) =>
        Boolean(entry)
        && typeof entry === "object"
        && ("message" in entry || "code" in entry || "origin" in entry),
    );
    return looksLikeZod ? (parsed as SerializedZodIssue[]) : null;
  } catch {
    return null;
  }
}

function summarizeIssues(
  issues: ReadonlyArray<SerializedZodIssue>,
  uiLang: UiLanguage,
  fallbackMessage: string,
): string {
  const first = issues[0];
  if (!first) return fallbackMessage;
  const pathList = Array.isArray(first.path) ? first.path.map((part) => String(part)) : [];
  const pathText = pathList.join(".");
  const rawMsg = typeof first.message === "string" ? first.message.trim() : "";

  if (pathList.includes("choices")) {
    return uiLang === "my"
      ? "AI က ဇာတ်ညွှန်းရွေးချယ်စရာများကို ပြည့်စုံအောင် ပြန်မပေးနိုင်သေးပါ။ ထပ်မံကြိုးစားကြည့်ပါ သို့မဟုတ် Settings မှ Model ပြောင်းသုံးကြည့်ပါ။"
      : "AI returned incomplete screenplay choices. Please try again or switch models in Settings.";
  }

  if (pathList.includes("scenes") || pathList.includes("references")) {
    return uiLang === "my"
      ? `AI ပြန်ပေးသော Scene / Reference ဒေတာပုံစံ မပြည့်စုံပါ${pathText ? ` (${pathText})` : ""}။ ထပ်မံကြိုးစားကြည့်ပါ။`
      : `AI returned incomplete scene or reference data${pathText ? ` (${pathText})` : ""}. Please try again.`;
  }

  if (rawMsg) {
    return uiLang === "my"
      ? `AI ရလဒ်ပုံစံ မကိုက်ညီပါ${pathText ? ` (${pathText})` : ""}: ${rawMsg}။ ထပ်မံကြိုးစားကြည့်ပါ။`
      : `AI response format mismatch${pathText ? ` (${pathText})` : ""}: ${rawMsg}. Please try again.`;
  }

  return fallbackMessage;
}

export function formatUserFacingError(
  caught: unknown,
  uiLang: UiLanguage,
  fallbackMessage: string,
): string {
  if (isQuotaExceededError(caught)) {
    return uiLang === "my"
      ? "ဘရောက်ဇာ Storage ပြည့်နေပါပြီ။ Project Library မှ မလိုတော့သော project ဟောင်းများကို ဖျက်ပါ သို့မဟုတ် ZIP backup ထုတ်သိမ်းထားပါ။"
      : "Browser storage is full. Delete unused old projects from Project Library or export a ZIP backup.";
  }
  if (caught instanceof z.ZodError) {
    return summarizeIssues(caught.issues, uiLang, fallbackMessage);
  }
  if (caught instanceof Error) {
    const serialized = parseSerializedZodIssues(caught.message);
    if (serialized) {
      return summarizeIssues(serialized, uiLang, fallbackMessage);
    }
    return caught.message.trim() || fallbackMessage;
  }
  if (typeof caught === "string" && caught.trim()) {
    const serialized = parseSerializedZodIssues(caught);
    if (serialized) {
      return summarizeIssues(serialized, uiLang, fallbackMessage);
    }
    return caught.trim();
  }
  return fallbackMessage;
}
