import type { Storyboard, VideoForm } from "../types";
import { storyboardSchema } from "./projectArchive";

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, canonical(v)]));
  return value;
}
export function draftSource(board: Storyboard, form: VideoForm): string {
  const { englishJson: _json, englishSource: _source, ...draft } = board;
  const { referenceImages: _images, ...settings } = form;
  return JSON.stringify(canonical({ version: 2, draft, settings }));
}
export function translatedBoard(board: Storyboard, form: VideoForm): Storyboard | null {
  if (!board.englishJson || board.englishSource !== draftSource(board, form)) return null;
  try { return storyboardSchema.parse(JSON.parse(board.englishJson)); } catch { return null; }
}
/**
 * English motion directions are useful for Flow, but original Burmese spoken
 * lines must not be translated by the model inside its rendered video prompt.
 */
function preserveSpokenDialogue(prompt: string | undefined, spoken: string): string | undefined {
  if (!prompt || !/[\u1000-\u109F]/.test(spoken)) return prompt;
  return prompt.replace(/(DIALOGUE:\s*\n)[\s\S]*?(?=\n\s*ENDING FRAME:)/i,
    (_entire, heading: string) => heading + spoken.trim() + "\n");
}

function stripReturnedShots(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const record = raw as Record<string, unknown>;
  if (!Array.isArray(record.scenes)) return raw;
  return {
    ...record,
    scenes: record.scenes.map((item) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return item;
      const { shots: _ignoredShots, ...rest } = item as Record<string, unknown>;
      return rest;
    }),
  };
}

export function validateTranslation(raw: unknown, original: Storyboard): Storyboard {
  const translated = storyboardSchema.parse(stripReturnedShots(raw));
  if (translated.scenes.length !== original.scenes.length || new Set(translated.scenes.map(s => s.id)).size !== original.scenes.length || original.scenes.some(s => !translated.scenes.some(t => t.id === s.id))) throw new Error("Translation omitted or changed scene IDs. Your Burmese draft is preserved; retry translation.");
  const refs = original.referencePlan || [];
  if ((translated.referencePlan || []).length !== refs.length || new Set(translated.referencePlan?.map(r => r.id)).size !== refs.length || refs.some(r => !translated.referencePlan?.some(t => t.id === r.id))) throw new Error("Translation omitted reference prompts. Your draft is preserved.");
  const fields = ["title", "objective", "visualDescription", "shotSize", "cameraMovement", "lighting", "mood", "action", "flowPrompt", "audioNotes", "transition", "negativePrompt", "openingFrame", "finalFrame", "sfx", "backgroundMusic", "fullImagePrompt", "fullVideoPrompt"] as const;
  return { ...original, promptLanguage: undefined, englishJson: undefined, englishSource: undefined,
    projectTitle: translated.projectTitle, logline: translated.logline, visualBible: translated.visualBible,
    continuityRules: translated.continuityRules, globalNegativePrompt: translated.globalNegativePrompt, productionNotes: translated.productionNotes,
    scenes: original.scenes.map(scene => {
      const next = translated.scenes.find(s => s.id === scene.id)!;
      if (fields.some(field => scene[field]?.trim() && !next[field]?.trim())) throw new Error("Translation left scene details blank. Your draft is preserved.");
      const text = Object.fromEntries(fields.map(field => [field, next[field] ?? scene[field]]));
      // Preserve the original spoken Burmese inside exported English animation prompts.
      text.fullVideoPrompt = preserveSpokenDialogue(text.fullVideoPrompt, scene.voiceover);
      // IDs, timing, angles, locks, links, shots and exact spoken words remain user-owned.
      return { ...scene, ...text, voiceover: scene.voiceover, onscreenText: scene.onscreenText };
    }),
    referencePlan: refs.map(ref => { const next = translated.referencePlan!.find(r => r.id === ref.id)!; if (!next.title.trim() || !next.prompt.trim()) throw new Error("Translation left a reference blank."); if (ref.fullPrompt?.trim() && !next.fullPrompt?.trim()) throw new Error("Translation omitted the complete reference prompt."); return { ...ref, title: next.title, prompt: next.prompt, fullPrompt: next.fullPrompt }; }),
  };
}
export function translationPayload(board: Storyboard) {
  const { promptLanguage: _lang, englishJson: _json, englishSource: _source, pipelineSource: _pipeline, ...draft } = board;
  return {
    ...draft,
    referencePlan: draft.referencePlan?.map(({ fullPromptSource: _stamp, ...ref }) => ref),
    scenes: draft.scenes.map(({ fullPromptSource: _stamp, shots: _shots, ...scene }) => scene),
  };
}
export function translationPrompt(board: Storyboard): string {
  const payload = translationPayload(board);
  return "Translate this approved Burmese storyboard and ALL reference design prompts into precise English for Google Flow. Return the complete identical JSON structure, not a summary. Do not add ideas, actions, camera moves, characters or objects. Preserve scene/reference IDs, scene order, duration, angle, handoff, reference links, technical fields, and the exact voiceover/dialogue and caption text in their original language. Translate only descriptive text, including timed flowPrompt beats, sfx and music. Translate fullPrompt, fullImagePrompt and fullVideoPrompt IN FULL, including every layout, label, camera, timing, continuity and audio instruction. These are the final copyable prompts: do not append anything or replace them with summaries. CRITICAL: All spoken dialogue must stay in its original language, including Burmese words inside the fullVideoPrompt DIALOGUE block. Never translate dialogue, even when the rest of the video prompt is English. Preserve exact spoken dialogue inside these prompts in its original language. Preserve all detail and timing. Omit promptLanguage, englishSource and englishJson.\n" + JSON.stringify(payload);
}
