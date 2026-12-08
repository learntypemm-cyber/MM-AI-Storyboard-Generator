import type { ScreenplayWorkflow, Storyboard, VideoForm } from "../types";
import { referencePromptMM, referencePromptSource } from "./fullPrompts";
import { storyboardSchema } from "./storyboardSchema";

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, canonical(v)]));
  return value;
}

export function referenceTranslationSource(
  ref: { kind: "character" | "background" | "prop"; title: string; description: string; fullPrompt?: string },
  form: VideoForm,
): string {
  return JSON.stringify([
    2,
    referencePromptSource({ ...ref, prompt: ref.description }, form),
    ref.fullPrompt ?? referencePromptMM({ ...ref, prompt: ref.description }, form),
  ]);
}

export function collectPretranslatedReferences(
  board: Storyboard,
  screenplay: ScreenplayWorkflow | undefined,
  form: VideoForm,
): Record<string, string> {
  const result: Record<string, string> = {};
  const inventoryRefs = screenplay?.inventory?.references;
  if (!inventoryRefs?.length || !board.referencePlan?.length) return result;
  for (const planRef of board.referencePlan) {
    const invRef = inventoryRefs.find((item) => item.id === planRef.id);
    if (!invRef?.englishDescription?.trim()) continue;
    const expectedSource = referenceTranslationSource(invRef, form);
    if (invRef.englishSource !== expectedSource) continue;
    const planFull = planRef.fullPrompt ?? referencePromptMM(planRef, form);
    const invFull = invRef.fullPrompt ?? referencePromptMM({ ...invRef, prompt: invRef.description }, form);
    if (planFull.trim() === invFull.trim()) {
      result[planRef.id] = invRef.englishDescription.trim();
    }
  }
  return result;
}

export function draftSource(board: Storyboard, form: VideoForm): string {
  const { englishJson: _json, englishSource: _source, ...rest } = board;
  const draft = {
    ...rest,
    scenes: rest.scenes.map(({ flowDone: _done, shots: _shots, ...scene }) => scene),
    ...(rest.referencePlan ? { referencePlan: rest.referencePlan.map(({ flowDone: _done, ...ref }) => ref) } : {}),
    ...(rest.bRolls ? { bRolls: rest.bRolls.map(({ flowDone: _done, ...clip }) => clip) } : {}),
  };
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

export function validateTranslation(
  raw: unknown,
  original: Storyboard,
  pretranslatedRefs: Record<string, string> = {},
): Storyboard {
  const translated = storyboardSchema.parse(stripReturnedShots(raw));
  if (translated.scenes.length !== original.scenes.length || new Set(translated.scenes.map(s => s.id)).size !== original.scenes.length || original.scenes.some(s => !translated.scenes.some(t => t.id === s.id))) throw new Error("Translation omitted or changed scene IDs. Your Burmese draft is preserved; retry translation.");
  const refs = original.referencePlan || [];
  const returnedRefs = translated.referencePlan || [];
  const requiredRefs = refs.filter((r) => !pretranslatedRefs[r.id]);
  if (requiredRefs.some((r) => !returnedRefs.some((t) => t.id === r.id))) {
    throw new Error("Translation omitted reference prompts. Your draft is preserved.");
  }
  if (new Set(returnedRefs.map((r) => r.id)).size !== returnedRefs.length || returnedRefs.some((t) => !refs.some((r) => r.id === t.id))) {
    throw new Error("Translation returned invalid or duplicate reference IDs. Your draft is preserved.");
  }
  const fields = ["title", "objective", "visualDescription", "shotSize", "cameraMovement", "lighting", "mood", "action", "flowPrompt", "audioNotes", "transition", "negativePrompt", "openingFrame", "finalFrame", "sfx", "fullImagePrompt", "fullVideoPrompt"] as const;
  const origBRolls = original.bRolls || [];
  const returnedBRolls = translated.bRolls || [];
  if (origBRolls.length > 0) {
    if (
      origBRolls.some((item) => !returnedBRolls.some((t) => t.id === item.id))
      || new Set(returnedBRolls.map((item) => item.id)).size !== returnedBRolls.length
      || returnedBRolls.some((t) => !origBRolls.some((item) => item.id === t.id))
    ) {
      throw new Error("Translation omitted or changed B-roll IDs. Your Burmese draft is preserved.");
    }
  }
  const bRollFields = ["title", "purpose", "shotSize", "cameraMovement", "lighting", "mood", "openingFrame", "flowPrompt", "imagePrompt", "sfx", "negativePrompt"] as const;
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
      return { ...scene, ...text, voiceover: scene.voiceover, onscreenText: "", backgroundMusic: "" };
    }),
    ...(origBRolls.length ? {
      bRolls: origBRolls.map((clip) => {
        const next = returnedBRolls.find((entry) => entry.id === clip.id)!;
        if (bRollFields.some((field) => clip[field]?.trim() && !next[field]?.trim())) {
          throw new Error("Translation left B-roll details blank. Your Burmese draft is preserved.");
        }
        const text = Object.fromEntries(bRollFields.map((field) => [field, next[field] ?? clip[field]]));
        return { ...clip, ...text };
      }),
    } : {}),
    referencePlan: refs.map(ref => {
      const pretranslated = pretranslatedRefs[ref.id];
      const next = returnedRefs.find(r => r.id === ref.id);
      if (pretranslated && !next) {
        return { ...ref, prompt: pretranslated, fullPrompt: pretranslated };
      }
      if (!next) throw new Error("Translation omitted reference prompts. Your draft is preserved.");
      if (!next.title.trim() || !next.prompt.trim()) throw new Error("Translation left a reference blank.");
      if (ref.fullPrompt?.trim() && !next.fullPrompt?.trim()) throw new Error("Translation omitted the complete reference prompt.");
      return { ...ref, title: next.title, prompt: next.prompt, fullPrompt: next.fullPrompt };
    }),
  };
}
export function translationPayload(board: Storyboard, skipReferenceIds?: ReadonlySet<string>) {
  const { promptLanguage: _lang, englishJson: _json, englishSource: _source, pipelineSource: _pipeline, ...draft } = board;
  return {
    ...draft,
    referencePlan: draft.referencePlan
      ?.filter((ref) => !skipReferenceIds?.has(ref.id))
      .map(({ fullPromptSource: _stamp, flowDone: _done, ...ref }) => ref),
    scenes: draft.scenes.map(({ fullPromptSource: _stamp, shots: _shots, flowDone: _done, ...scene }) => scene),
    ...(draft.bRolls?.length ? { bRolls: draft.bRolls.map(({ flowDone: _done, ...clip }) => clip) } : {}),
  };
}
export function translationPrompt(board: Storyboard, pretranslatedRefs: Record<string, string> = {}): string {
  const skipIds = new Set(Object.keys(pretranslatedRefs));
  const payload = translationPayload(board, skipIds.size ? skipIds : undefined);
  const skipNote = skipIds.size
    ? " Note: " + skipIds.size + " already-translated reference(s) were omitted from referencePlan to save tokens; translate ONLY the references present in referencePlan (keep referencePlan as [] if empty) plus all scenes" + (board.bRolls?.length ? " and bRolls." : ".")
    : "";
  const bRollNote = board.bRolls?.length
    ? " Also translate all bRolls[] descriptive fields (title, purpose, shotSize, cameraMovement, lighting, mood, openingFrame, flowPrompt, imagePrompt, sfx, negativePrompt) into crisp English while preserving each B-roll id, bRollNumber, targetSceneNumber, category, durationSeconds, referenceIds and referenceAssets."
    : "";
  return "Translate this approved Burmese storyboard and ALL included reference design prompts into precise English for Google Flow. Return the complete identical JSON structure, not a summary. Do not add ideas, actions, camera moves, characters or objects. Preserve scene/reference IDs, scene order, duration, angle, handoff, reference links, technical fields, and the exact voiceover/dialogue in its original language. Never include captions, subtitles, on-screen text, background music, musical scores, or instrumental tracks, and keep onscreenText and backgroundMusic as empty strings \"\". Translate only descriptive text, including timed flowPrompt beats, internal camera framing/cut transitions, and sfx, without inserting literal 'Shot 1', 'Shot 2' or 'Scene 1' labels. Translate fullPrompt, fullImagePrompt and fullVideoPrompt IN FULL, including every layout, label, camera, timing, continuity and audio instruction. These are the final copyable prompts: do not append anything or replace them with summaries. CRITICAL: All spoken dialogue must stay in its original language, including Burmese words inside the fullVideoPrompt DIALOGUE block. Never translate dialogue, even when the rest of the video prompt is English. Preserve exact spoken dialogue inside these prompts in its original language. Preserve all detail and timing. Omit promptLanguage, englishSource and englishJson." + bRollNote + skipNote + "\n" + JSON.stringify(payload);
}
