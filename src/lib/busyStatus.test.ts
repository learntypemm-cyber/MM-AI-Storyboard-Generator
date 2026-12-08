import { describe, expect, it } from "vitest";
import { describeBusyTask, formatElapsedTime, resolveModelDisplayName } from "./busyStatus";

describe("busyStatus", () => {
  it("formats elapsed seconds and minutes cleanly", () => {
    expect(formatElapsedTime(0)).toBe("0s");
    expect(formatElapsedTime(14)).toBe("14s");
    expect(formatElapsedTime(65)).toBe("1m 05s");
    expect(formatElapsedTime(-3)).toBe("0s");
  });

  it("resolves known preset model display names", () => {
    expect(resolveModelDisplayName("gemini-4-hydrogen")).toBe("Gemini 4 Hydrogen");
    expect(resolveModelDisplayName("radium:clarke-1.0")).toBe("Radium Clarke 1.0");
    expect(resolveModelDisplayName("clarke-1.0")).toBe("Radium Clarke 1.0");
    expect(resolveModelDisplayName("openrouter:google/gemini-2.5-flash")).toBe("OpenRouter · Gemini 2.5 Flash");
    expect(resolveModelDisplayName("custom-model-v2")).toBe("custom-model-v2");
  });

  it("returns null when idle", () => {
    expect(describeBusyTask(null, { uiLang: "my", model: "gemini-4-hydrogen" })).toBeNull();
    expect(describeBusyTask("", { uiLang: "en", model: "gemini-4-hydrogen" })).toBeNull();
  });

  it("describes AI tasks in Burmese and English with model label and timer", () => {
    const myScreenplay = describeBusyTask("screenplays", {
      uiLang: "my",
      model: "radium:clarke-1.0",
      elapsedSeconds: 12,
    });
    expect(myScreenplay).toMatchObject({
      title: "မြန်မာဇာတ်ညွှန်း ၃ မျိုး ရေးသားနေပါတယ်…",
      badgeText: "လုပ်နေပါတယ် · 12s",
      isAiTask: true,
      modelLabel: "Radium Clarke 1.0",
    });
    expect(myScreenplay?.detail).toContain("Radium Clarke 1.0");

    const enShot = describeBusyTask("shot-breakdown-scene-1", {
      uiLang: "en",
      model: "gemini-4-hydrogen",
      elapsedSeconds: 5,
    });
    expect(enShot?.title).toContain("shot-by-shot");
    expect(enShot?.badgeText).toBe("Working · 5s");
    expect(enShot?.detail).toContain("Gemini 4 Hydrogen");
  });

  it("marks local ZIP packaging tasks as non-AI", () => {
    const backup = describeBusyTask("backup", {
      uiLang: "en",
      model: "gemini-4-hydrogen",
      elapsedSeconds: 2,
    });
    expect(backup?.isAiTask).toBe(false);
    expect(backup?.detail).not.toContain("Model:");
    expect(backup?.badgeText).toBe("Working · 2s");
  });

  it("shows automatic backup reassurance after 40 seconds on AI tasks", () => {
    const slowEn = describeBusyTask("screenplays", {
      uiLang: "en",
      model: "gemini-4-hydrogen",
      elapsedSeconds: 45,
    });
    expect(slowEn?.detail).toContain("faster backup model");

    const slowMy = describeBusyTask("screenplays", {
      uiLang: "my",
      model: "gemini-4-hydrogen",
      elapsedSeconds: 45,
    });
    expect(slowMy?.detail).toContain("backup model");
  });
});
