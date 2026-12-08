import { describe, expect, it } from "vitest";
import type { Storyboard, VideoForm } from "../types";
import { draftSource } from "./draftTranslation";
import {
  flowProgressSummary,
  resetFlowChecklist,
  toggleBRollFlowDone,
  toggleReferenceFlowDone,
  toggleSceneFlowDone,
} from "./flowChecklist";

const sampleForm: VideoForm = {
  topic: "Yangon Morning Coffee",
  goal: "Short story",
  platform: "Facebook Reels",
  targetDuration: 16,
  language: "Burmese",
  audience: "Myanmar viewers",
  visualStyle: "3D animation",
  aspectRatio: "9:16",
  flowModel: "Veo 3.1 Fast",
  generationMode: "First Frame",
  clipDuration: 8,
  audioPolicy: "Natural Burmese voiceover and SFX only.",
  textPolicy: "Strictly NO on-screen text.",
  referenceNotes: "",
  referenceImages: [],
};

const baseBoard: Storyboard = {
  projectTitle: "Coffee",
  logline: "May makes coffee.",
  visualBible: "Warm 3D animation",
  continuityRules: ["Keep cream apron"],
  globalNegativePrompt: "No text",
  productionNotes: [],
  referencePlan: [
    { id: "ref-1", kind: "character", title: "MAY", prompt: "Young woman", sceneIds: ["s1"] },
    { id: "ref-2", kind: "background", title: "CAFE", prompt: "Warm cafe", sceneIds: ["s1", "s2"] },
  ],
  scenes: [
    {
      id: "s1", sceneNumber: 1, title: "Pour", durationSeconds: 8, objective: "Pour",
      visualDescription: "Counter", shotSize: "Medium", cameraMovement: "Slow push",
      lighting: "Warm", mood: "Cozy", action: "Pours", flowPrompt: "NO TEXT IN THE IMAGE.",
      voiceover: "", onscreenText: "", audioNotes: "Quiet", transition: "Cut",
      referenceAssets: [], negativePrompt: "No text", openingFrame: "Start", finalFrame: "End",
      handoff: "CUT",
    },
    {
      id: "s2", sceneNumber: 2, title: "Smile", durationSeconds: 8, objective: "Smile",
      visualDescription: "Window", shotSize: "Close-up", cameraMovement: "Static",
      lighting: "Warm", mood: "Warm", action: "Smiles", flowPrompt: "NO TEXT IN THE IMAGE.",
      voiceover: "", onscreenText: "", audioNotes: "Quiet", transition: "Cut",
      referenceAssets: [], negativePrompt: "No text", openingFrame: "Start 2", finalFrame: "End 2",
      handoff: "CUT", locked: true,
    },
  ],
  bRolls: [
    {
      id: "br-1", bRollNumber: 1, targetSceneNumber: 1, category: "insert",
      title: "Steam", purpose: "Detail", durationSeconds: 4, shotSize: "Macro",
      cameraMovement: "Tilt", lighting: "Warm", mood: "Cozy", openingFrame: "Steam",
      flowPrompt: "NO TEXT IN THE IMAGE.", imagePrompt: "Steam", sfx: "Steam",
      negativePrompt: "No text", referenceIds: ["ref-2"], referenceAssets: ["CAFE"],
    },
  ],
};

describe("flowChecklist", () => {
  it("toggles reference, scene (even locked), and B-roll done flags on and off and summarizes progress", () => {
    expect(flowProgressSummary(baseBoard)).toEqual({
      refsDone: 0,
      refsTotal: 2,
      scenesDone: 0,
      scenesTotal: 2,
      bRollsDone: 0,
      bRollsTotal: 1,
      totalDone: 0,
      totalItems: 5,
      percent: 0,
    });

    let updated = toggleReferenceFlowDone(baseBoard, "ref-1");
    updated = toggleSceneFlowDone(updated, "s2"); // locked scene can still be toggled
    updated = toggleBRollFlowDone(updated, "br-1");
    expect(flowProgressSummary(updated)).toEqual({
      refsDone: 1,
      refsTotal: 2,
      scenesDone: 1,
      scenesTotal: 2,
      bRollsDone: 1,
      bRollsTotal: 1,
      totalDone: 3,
      totalItems: 5,
      percent: 60,
    });

    // Unchecking works cleanly
    updated = toggleSceneFlowDone(updated, "s2");
    updated = toggleReferenceFlowDone(updated, "ref-1");
    expect(flowProgressSummary(updated).totalDone).toBe(1);

    // Reset clears everything
    const cleared = resetFlowChecklist(updated);
    expect(flowProgressSummary(cleared).totalDone).toBe(0);
  });

  it("does not change draftSource fingerprint when toggling flowDone flags", () => {
    const before = draftSource(baseBoard, sampleForm);
    const after = draftSource(
      toggleBRollFlowDone(toggleSceneFlowDone(toggleReferenceFlowDone(baseBoard, "ref-1"), "s1"), "br-1"),
      sampleForm,
    );
    expect(after).toBe(before);
  });
});
