import { describe, expect, it } from "vitest";
import {
  applySavedStylePreset,
  buildSavedStylePreset,
  effectiveVisualStyleLabel,
  findSubStyle,
  getSubStylesFor,
  normalizeVisualSubStyle,
  resolveVisualStyleSummary,
  VISUAL_SUB_STYLES,
} from "./visualStyles";
import type { VideoForm, VisualStyle } from "../types";

const BASE_FORM: VideoForm = {
  topic: "New coffee shop vlog",
  goal: "Promote",
  platform: "TikTok",
  targetDuration: 30,
  language: "Burmese",
  audience: "Coffee lovers",
  visualStyle: "2D motion graphics",
  aspectRatio: "9:16",
  flowModel: "Veo 3.1 Fast",
  generationMode: "Text to Video",
  clipDuration: 8,
  audioPolicy: "Voiceover and ambient SFX only",
  textPolicy: "No subtitles or text",
  referenceNotes: "Keep my ceramic mug prop red",
  referenceImages: [],
};

describe("visualStyles", () => {
  it("gives every main VisualStyle at least 5 curated sub-styles with unique IDs", () => {
    const mainStyles: VisualStyle[] = [
      "Realistic tutorial",
      "Cinematic live action",
      "3D animation",
      "2D motion graphics",
      "Presenter-led",
      "Fast-paced social video",
    ];
    const ids = VISUAL_SUB_STYLES.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const style of mainStyles) {
      const subs = getSubStylesFor(style);
      expect(subs.length).toBeGreaterThanOrEqual(5);
    }
  });

  it("combines sub-style, custom style, and locked visual bible in resolveVisualStyleSummary", () => {
    const resolved = resolveVisualStyleSummary({
      ...BASE_FORM,
      visualStyle: "2D motion graphics",
      visualSubStyle: "2d-flat-vector",
      customVisualStyle: "Muted sage and cream pastel palette",
      lockedVisualBible: "Soft flat grain, crisp 2px warm charcoal outlines, sage background.",
    });
    expect(resolved.subStyle?.id).toBe("2d-flat-vector");
    expect(resolved.englishPromptStyle).toMatch(/Flat Vector Explainer/i);
    expect(resolved.englishPromptStyle).toMatch(/Muted sage and cream pastel palette/i);
    expect(resolved.englishPromptStyle).toMatch(/Soft flat grain/i);
    expect(resolved.combinedPromptRule).toMatch(/LOCKED CHANNEL STYLE DNA/i);
    expect(resolved.myanmarPromptStyle).toMatch(/Flat Vector/);
  });

  it("clears mismatched sub-style when switching main style, keeping custom", () => {
    expect(normalizeVisualSubStyle("Realistic tutorial", "2d-flat-vector")).toBeUndefined();
    expect(normalizeVisualSubStyle("Realistic tutorial", "tut-studio-desk")).toBe("tut-studio-desk");
    expect(normalizeVisualSubStyle("Realistic tutorial", "custom")).toBe("custom");
    expect(findSubStyle("Realistic tutorial", "2d-flat-vector")).toBeUndefined();
  });

  it("preserves topic and referenceNotes when building and applying a saved style preset", () => {
    const preset = buildSavedStylePreset({
      id: "style-1",
      name: "Tech Channel 2D",
      form: {
        ...BASE_FORM,
        visualStyle: "2D motion graphics",
        visualSubStyle: "2d-isometric-tech",
        customVisualStyle: "Soft teal & navy cards",
      },
      lockedVisualBible: "Clean isometric grid lighting, deep slate backdrop, teal accents.",
      includeProductionDefaults: true,
    });

    const nextVideoForm: VideoForm = {
      ...BASE_FORM,
      topic: "How AI saves freelancers time",
      referenceNotes: "Host wears yellow glasses",
      visualStyle: "Cinematic live action",
      visualSubStyle: "cin-moody-noir",
      customVisualStyle: "",
      lockedVisualBible: "",
    };

    const applied = applySavedStylePreset(nextVideoForm, preset);
    expect(applied.topic).toBe("How AI saves freelancers time");
    expect(applied.referenceNotes).toBe("Host wears yellow glasses");
    expect(applied.visualStyle).toBe("2D motion graphics");
    expect(applied.visualSubStyle).toBe("2d-isometric-tech");
    expect(applied.customVisualStyle).toBe("Soft teal & navy cards");
    expect(applied.lockedVisualBible).toBe("Clean isometric grid lighting, deep slate backdrop, teal accents.");
  });

  it("renders clean bilingual and English labels via effectiveVisualStyleLabel", () => {
    expect(
      effectiveVisualStyleLabel(
        { visualStyle: "2D motion graphics", visualSubStyle: "2d-paper-cutout", customVisualStyle: "", lockedVisualBible: "" },
        "en",
      ),
    ).toBe("2D motion graphics · Paper Cutout Collage");
    expect(
      effectiveVisualStyleLabel(
        { visualStyle: "2D motion graphics", visualSubStyle: "custom", customVisualStyle: "Retro crayon sketch", lockedVisualBible: "" },
        "my",
      ),
    ).toMatch(/Retro crayon sketch/);
  });
});
