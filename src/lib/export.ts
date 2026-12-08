import { buildContactSheetPrompt } from "./flowProduction";
import { bRollCode, bRollVideoPrompt } from "./bRoll";
import type { SavedProject, Storyboard, VideoConcept, VideoForm } from "../types";
import { effectiveVisualStyleLabel } from "./visualStyles";

const safe = (value: string) => value.trim() || "Not specified";

export function storyboardMarkdown(form: VideoForm | SavedProject["form"], concept: VideoConcept | undefined, storyboard: Storyboard): string {
  const lines = [
    "# " + (storyboard.projectTitle || form.topic), "",
    "**Topic:** " + safe(form.topic) + "  ",
    "**Goal:** " + safe(form.goal) + "  ",
    "**Platform:** " + form.platform + " · **Target:** " + form.targetDuration + "s · **Aspect:** " + form.aspectRatio,
    "**Flow model:** " + form.flowModel + " · **Mode:** " + form.generationMode + " · **Clip length:** " + form.clipDuration + "s",
    "**Language:** " + form.language + " · **Visual style:** " + effectiveVisualStyleLabel(form, "en"), "",
    "## Selected concept", "**" + (concept?.title || "Storyboard") + "**", concept?.summary || "", "",
    "## Logline", storyboard.logline, "", "## Visual bible", storyboard.visualBible, "", "## Continuity rules",
    ...(storyboard.continuityRules.length ? storyboard.continuityRules.map((item) => "- " + item) : ["- Keep the visual identity consistent across all clips."]),
    "", "## Reference notes", safe(form.referenceNotes), "", "## Scene prompts",
  ];
  const fence = String.fromCharCode(96).repeat(3);
  storyboard.scenes.forEach((scene) => {
    lines.push("", "### Scene " + scene.sceneNumber + ": " + scene.title + " (" + scene.durationSeconds + "s)", "",
      "**Objective:** " + scene.objective, "**Visual:** " + scene.visualDescription,
      "**Shot / Camera:** " + scene.shotSize + " · " + scene.cameraMovement,
      "**Lighting / Mood:** " + scene.lighting + " · " + scene.mood, "**Action:** " + scene.action, "",
      "**Google Flow prompt (copy into Flow):**", "", fence + "text", scene.flowPrompt, fence, "",
      "**Voiceover (" + form.language + "):** " + (scene.voiceover || "No voiceover"),
      "**Audio direction:** " + scene.audioNotes, "**Transition:** " + scene.transition,
      "**Opening frame:** " + scene.openingFrame, "**Final frame:** " + scene.finalFrame,
      "**Negative prompt:** " + scene.negativePrompt,
      "**Reference assets:** " + (scene.referenceAssets.join(", ") || "None"), "**Handoff:** " + scene.handoff);
  });
  if (storyboard.bRolls?.length) {
    lines.push("", "## B-Roll cutaways");
    storyboard.bRolls.forEach((clip) => {
      lines.push(
        "",
        "### " + bRollCode(clip) + ": " + clip.title + " (" + clip.durationSeconds + "s · " + clip.category + (clip.targetSceneNumber ? " · For Scene " + clip.targetSceneNumber : "") + ")",
        "",
        "**Purpose:** " + safe(clip.purpose),
        "**Shot / Camera:** " + clip.shotSize + " · " + clip.cameraMovement,
        "**Lighting / Mood:** " + clip.lighting + " · " + clip.mood,
        "**SFX:** " + safe(clip.sfx),
        "",
        "**Google Flow B-Roll prompt:**",
        "",
        fence + "text",
        bRollVideoPrompt(clip, storyboard, form),
        fence,
      );
    });
  }
  lines.push("", "## Global negative prompt", storyboard.globalNegativePrompt, "", "## Production notes");
  storyboard.productionNotes.forEach((item) => lines.push("- " + item));
  lines.push("", "> Prompts are prepared for manual use in Google Flow. Verify the active model, duration, mode, and credit cost before generating.");
  return lines.join("\n");
}

export function flowPromptPack(form: VideoForm | SavedProject["form"], concept: VideoConcept | undefined, storyboard: Storyboard): string {
  const contactSheetPrompt = buildContactSheetPrompt(form, storyboard);
  const lines = [
    "GOOGLE FLOW PROMPT PACK",
    "",
    "VISUAL STORYBOARD CONTACT SHEET PROMPT",
    "Copy this prompt into a compatible image generator to create a reference sheet before generating each video clip.",
    "",
    contactSheetPrompt,
    "",
    "================================================================",
    "Project: " + safe(storyboard.projectTitle || form.topic),
    "Topic: " + safe(form.topic),
    "Goal: " + safe(form.goal),
    "Platform: " + form.platform + " | Target runtime: " + form.targetDuration + "s | Aspect ratio: " + form.aspectRatio,
    "Flow model: " + form.flowModel + " | Mode: " + form.generationMode + " | Desired clip length: " + form.clipDuration + "s",
    "Language: " + form.language + " | Visual style: " + effectiveVisualStyleLabel(form, "en"),
    "",
    "HOW TO USE THIS FILE",
    "For each scene, paste only the text under PROMPT TO PASTE INTO GOOGLE FLOW into Flow.",
    "Use the voiceover, audio, and editing notes separately in your video editor.",
    "Do not ask the video model to render captions, subtitles, on-screen text, website UI text, or background music / musical scores / instrumental tracks.",
    "Verify the active Flow model, mode, supported duration, and credit cost before generating.",
    "",
    "SELECTED CONCEPT",
    concept?.title || "Storyboard",
    concept?.summary || "",
    "",
    "VISUAL BIBLE",
    storyboard.visualBible || "Keep subject, props, palette, and camera language consistent.",
    "",
    "CONTINUITY RULES",
    ...(storyboard.continuityRules.length ? storyboard.continuityRules.map((item) => "- " + item) : ["- Keep visual identity consistent across clips."]),
    "",
    "REFERENCE NOTES",
    safe(form.referenceNotes),
    "",
    "GLOBAL NEGATIVE PROMPT",
    storyboard.globalNegativePrompt || "Avoid flicker, malformed hands, illegible generated text, fake website UI, duplicate objects, and watermarks where relevant."
  ];

  storyboard.scenes.forEach((scene) => {
    lines.push(
      "",
      "================================================================",
      "SCENE " + scene.sceneNumber + ": " + scene.title,
      "CLIP LENGTH: " + scene.durationSeconds + " seconds",
      "OBJECTIVE: " + safe(scene.objective),
      "",
      "PROMPT TO PASTE INTO GOOGLE FLOW",
      "----------------------------------------------------------------",
      scene.flowPrompt.trim() || "[Missing prompt: edit this scene before generating.]",
      "",
      "VOICEOVER (" + form.language + ") — ADD SEPARATELY",
      scene.voiceover.trim() || "(No voiceover)",
      "",
      "AUDIO DIRECTION",
      scene.audioNotes.trim() || safe(form.audioPolicy),
      "",
      "EDIT / TRANSITION",
      safe(scene.transition),
      "",
      "OPENING FRAME",
      scene.openingFrame.trim() || "(Not specified)",
      "",
      "FINAL FRAME",
      scene.finalFrame.trim() || "(Not specified)",
      "",
      "NEGATIVE PROMPT",
      scene.negativePrompt.trim() || "(None specified; use only if supported by the active Flow UI.)",
      "",
      "REFERENCE ASSETS",
      scene.referenceAssets.length ? scene.referenceAssets.map((item) => "- " + item).join("\n") : "- None specified",
      "",
      "HANDOFF",
      scene.handoff
    );
  });

  if (storyboard.bRolls?.length) {
    lines.push("", "================================================================", "B-ROLL CUTAWAYS");
    storyboard.bRolls.forEach((clip) => {
      lines.push(
        "",
        "----------------------------------------------------------------",
        bRollCode(clip) + ": " + clip.title + " (" + clip.durationSeconds + "s · " + clip.category + (clip.targetSceneNumber ? " · For Scene " + clip.targetSceneNumber : "") + ")",
        "PURPOSE: " + safe(clip.purpose),
        "B-ROLL VIDEO PROMPT:",
        bRollVideoPrompt(clip, storyboard, form),
        "SFX: " + safe(clip.sfx),
      );
    });
  }

  if (storyboard.productionNotes.length) {
    lines.push("", "PRODUCTION NOTES", ...storyboard.productionNotes.map((item) => "- " + item));
  }
  lines.push("", "Generated by MM AI Storyboard Generator. This file contains prompts and production notes; it does not generate videos or connect to Google Flow automatically.");
  return lines.join("\n");
}

export function downloadText(filename: string, content: string, mimeType = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url; link.download = filename;
  document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
}

export function fileSlug(value: string): string {
  return value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "mm-storyboard";
}
