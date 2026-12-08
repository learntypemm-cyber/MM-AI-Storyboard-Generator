import { describe, expect, it } from "vitest";
import { applyBriefTemplate, QUICK_BRIEF_TEMPLATES } from "./briefTemplates";
import type { ReferenceImage, VideoForm } from "../types";

const BASE_IMAGE: ReferenceImage = {
  name: "character.png",
  mimeType: "image/png",
  data: "aGVsbG8=",
  previewUrl: "data:image/png;base64,aGVsbG8=",
};

const BASE_FORM: VideoForm = {
  topic: "",
  goal: "Default goal",
  platform: "Facebook Reels",
  targetDuration: 30,
  language: "Burmese",
  audience: "Myanmar-speaking viewers",
  visualStyle: "3D animation",
  aspectRatio: "9:16",
  flowModel: "Veo 3.1 Fast",
  generationMode: "Text to Video",
  clipDuration: 8,
  audioPolicy: "SFX only",
  textPolicy: "NO TEXT",
  referenceNotes: "",
  referenceImages: [BASE_IMAGE],
};

describe("QUICK_BRIEF_TEMPLATES & applyBriefTemplate", () => {
  it("exposes 4 distinct sample templates covering Reels story, Product ad, 3D education, and YouTube explainer", () => {
    expect(QUICK_BRIEF_TEMPLATES).toHaveLength(4);
    expect(QUICK_BRIEF_TEMPLATES.map((item) => item.id)).toEqual([
      "reels-story",
      "product-ad",
      "edu-3d",
      "youtube-explainer",
    ]);
  });

  it("fills topic, goal, audience, platform, visualStyle, and duration while preserving uploaded reference images", () => {
    for (const template of QUICK_BRIEF_TEMPLATES) {
      const nextMy = applyBriefTemplate(BASE_FORM, template.id, "my");
      expect(nextMy.topic).toBe(template.topicMy);
      expect(nextMy.goal).toBe(template.goalMy);
      expect(nextMy.audience).toBe(template.audienceMy);
      expect(nextMy.platform).toBe(template.platform);
      expect(nextMy.aspectRatio).toBe(template.aspectRatio);
      expect(nextMy.targetDuration).toBe(template.targetDuration);
      expect(nextMy.visualStyle).toBe(template.visualStyle);
      expect(nextMy.referenceImages).toEqual([BASE_IMAGE]);
      expect(nextMy.flowModel).toBe(BASE_FORM.flowModel);
      expect(nextMy.clipDuration).toBe(BASE_FORM.clipDuration);

      const nextEn = applyBriefTemplate(BASE_FORM, template.id, "en");
      expect(nextEn.topic).toBe(template.topicEn);
      expect(nextEn.goal).toBe(template.goalEn);
      expect(nextEn.audience).toBe(template.audienceEn);
      expect(nextEn.referenceImages).toEqual([BASE_IMAGE]);
    }
  });

  it("returns the current form unchanged for an unknown template ID", () => {
    // @ts-expect-error testing runtime guard
    expect(applyBriefTemplate(BASE_FORM, "unknown-id", "my")).toBe(BASE_FORM);
  });
});
