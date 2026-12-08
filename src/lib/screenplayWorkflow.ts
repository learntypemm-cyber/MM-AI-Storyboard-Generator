import { referencePromptMM, referencePromptSource } from "./fullPrompts";
import { referenceImagePrompt } from "./automaticAssets";
import { draftSource, referenceTranslationSource } from "./draftTranslation";
import { sceneSchema, storyboardSchema } from "./storyboardSchema";
import { z } from "zod";
import type { Scene, ScreenplayWorkflow, Storyboard, VideoForm } from "../types";
import { sceneDetailRequirements } from "./promptGuidance";
import { polishGeneratedStoryboardCoverage } from "./sceneContinuity";
import { synthesizeFallbackBRolls } from "./bRoll";
import { normalizeVisualSubStyle, resolveVisualStyleSummary } from "./visualStyles";
const text = z.string().max(100000);
const required = text.refine(v => v.trim().length > 0, "Required text is empty");
const id = z.string().min(1).max(200);
function objectValue(value: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const candidate = value[key];
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
    if (Array.isArray(candidate)) {
      const joined = candidate.map((item) => normalizeScreenplayValue(item)).filter((item): item is string => typeof item === "string" && Boolean(item.trim())).join("\n");
      if (joined) return joined;
    }
  }
  return "";
}

function normalizeDialogue(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) return value.map((item) => normalizeDialogue(item)).filter(Boolean).join("\n");
  if (!value || typeof value !== "object") return "";
  const item = value as Record<string, unknown>;
  const speaker = objectValue(item, ["speaker", "character", "characterName", "character_name", "name"]);
  const words = objectValue(item, ["line", "text", "content", "dialogue", "words", "speech"]);
  if (speaker && words) return speaker + ": " + words;
  return words || objectValue(item, ["voiceover", "narration", "action", "description"]);
}

function isSceneRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  const keys = Object.keys(item).map((key) => key.toLowerCase());
  const has = (...names: string[]) => names.some((name) => keys.includes(name.toLowerCase()));
  return has("sceneNumber", "scene_number", "sceneTitle", "scene_title", "sceneHeading", "scene_heading", "slugline", "heading")
    || (has("location") && has("action", "visibleAction", "visualAction", "dialogue"))
    || (has("title") && has("action") && has("dialogue"));
}

function renderSceneRecord(item: Record<string, unknown>, index: number): string {
  const numberValue = item.sceneNumber ?? item.scene_number ?? item.number ?? item.sceneIndex ?? item.scene_index;
  const sceneNumber = typeof numberValue === "number" && Number.isFinite(numberValue) ? numberValue : index + 1;
  const heading = objectValue(item, ["sceneHeading", "scene_heading", "slugline", "heading", "sceneTitle", "scene_title", "location", "title"]);
  const headingText = heading && /^\s*(?:[၀-၉0-9]{1,3}\s*[။.)]|(?:SCENE|SHOT)\s+\d+)/i.test(heading)
    ? heading
    : String(sceneNumber) + ". " + (heading || ("Scene " + sceneNumber));
  const fields: string[] = [headingText];
  const action = objectValue(item, ["visibleAction", "visible_action", "visualAction", "visual_action", "action", "visualDescription", "visual_description", "description", "stageDirection", "stage_direction", "directions", "beat"]);
  if (action) fields.push(action);
  const parenthetical = objectValue(item, ["parenthetical", "direction", "performanceNote", "performance_note"]);
  if (parenthetical) fields.push("(" + parenthetical + ")");
  const dialogue = normalizeDialogue(item.dialogue);
  if (dialogue) fields.push(dialogue);
  const voiceover = objectValue(item, ["voiceover", "narration", "voiceOver", "voice_over"]);
  if (voiceover) fields.push(voiceover.startsWith("V.O.") || voiceover.startsWith("V.O:") ? voiceover : "V.O.: " + voiceover);
  const sound = objectValue(item, ["sfx", "soundEffects", "sound_effects", "ambientSound", "ambient_sound", "audio"]);
  if (sound) fields.push("SFX: " + sound);
  const transition = objectValue(item, ["transition", "handoff", "cut"]);
  if (transition) fields.push("TRANSITION: " + transition);
  return fields.filter(Boolean).join("\n");
}

export function normalizeScreenplayValue(value: unknown): unknown {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) {
    if (value.every((item) => typeof item === "string")) return value.map((item) => item.trim()).filter(Boolean).join("\n");
    if (value.length > 0 && value.every(isSceneRecord)) {
      return value.map((item, index) => renderSceneRecord(item, index)).filter(Boolean).join("\n\n");
    }
    return value.map((item) => normalizeScreenplayValue(item)).filter((item): item is string => typeof item === "string" && Boolean(item.trim())).join("\n");
  }
  if (!value || typeof value !== "object") return value;
  const item = value as Record<string, unknown>;
  if (item.screenplay !== undefined) return normalizeScreenplayValue(item.screenplay);
  if (item.script !== undefined) return normalizeScreenplayValue(item.script);
  if (Array.isArray(item.scenes)) return normalizeScreenplayValue(item.scenes);
  if (isSceneRecord(item)) return renderSceneRecord(item, 0);
  const text = objectValue(item, ["text", "content", "line", "script", "draft", "action", "description", "voiceover", "narration", "dialogue"]);
  return text || value;
}

function normalizeScreenplayChoiceItem(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const item = raw as Record<string, unknown>;
  const rawTitle = objectValue(item, ["title", "name", "heading", "conceptTitle", "concept_title", "label"]);
  const rawScreenplay =
    item.screenplay !== undefined
      ? item.screenplay
      : item.script !== undefined
        ? item.script
        : item.draft !== undefined
          ? item.draft
          : item.story !== undefined
            ? item.story
            : item.content !== undefined
              ? item.content
              : Array.isArray(item.scenes)
                ? item.scenes
                : raw;
  return {
    ...item,
    title: rawTitle || (typeof item.title === "string" ? item.title : ""),
    screenplay: rawScreenplay,
  };
}

export function normalizeScreenplayChoicesPayload(raw: unknown): unknown {
  let candidateList: unknown[] | null = null;
  if (Array.isArray(raw)) {
    candidateList = raw;
  } else if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    const nested = obj.data && typeof obj.data === "object" && !Array.isArray(obj.data)
      ? (obj.data as Record<string, unknown>)
      : obj;
    const arrayKey = ["choices", "screenplays", "options", "scripts", "drafts", "results", "variants", "concepts"]
      .find((key) => Array.isArray(nested[key]));
    if (arrayKey) {
      candidateList = nested[arrayKey] as unknown[];
    } else if (Array.isArray(obj.data)) {
      candidateList = obj.data;
    } else if (nested.choices && typeof nested.choices === "object" && !Array.isArray(nested.choices)) {
      candidateList = [nested.choices];
    } else if (
      nested.screenplay !== undefined
      || nested.script !== undefined
      || nested.draft !== undefined
      || Array.isArray(nested.scenes)
    ) {
      candidateList = [nested];
    }
  }
  if (!candidateList) return raw;
  const nonEmpty = candidateList
    .filter((entry) => entry !== null && entry !== undefined)
    .map(normalizeScreenplayChoiceItem)
    .slice(0, 3);
  return { choices: nonEmpty };
}

const screenplayText = z.preprocess(normalizeScreenplayValue, required);
export const screenplayChoicesSchema = z.preprocess(
  normalizeScreenplayChoicesPayload,
  z.object({ choices: z.array(z.object({ title: required, screenplay: screenplayText })).min(1).max(3) }),
);
export const screenplayRepairSchema = z.object({
  repairs: z.array(z.object({ index: z.number().int().min(0).max(2), title: required, screenplay: screenplayText })).min(1).max(3),
});

export function requiredScreenplaySceneCount(form: Pick<VideoForm, "targetDuration" | "clipDuration">): number {
  const runtime = Math.max(1, Number(form.targetDuration) || 1);
  const clipLength = Math.max(1, Number(form.clipDuration) || 1);
  return Math.max(1, Math.ceil(runtime / clipLength));
}

const SCREENPLAY_HEADING = /^[ \t]*(?:(?:[၀-၉0-9]{1,3}[ \t]*[။.)])|(?:SCENE|SHOT)[ \t]+\d+[ \t]*[:.)-])[ \t]*\S.*$/gim;

export function normalizeExistingScreenplay(screenplay: string): string {
  const lines = screenplay.replace(/\r\n?/g, "\n").split("\n");
  const numberedHeading = /^\s*(?:[၀-၉0-9]{1,3}\s*[။.)]|(?:SCENE|SHOT)\s+\d+\s*[:.)-])\s*\S.*$/i;
  const sluglineHeading = /^\s*(?:(?:INT\.|EXT\.|INT\/EXT\.|I\/E\.)\s+\S.*)$/i;
  const isHeading = (line: string) => numberedHeading.test(line) || sluglineHeading.test(line);
  if (!lines.some(isHeading)) return lines.join("\n").trim();
  let sceneNumber = 0;
  return lines.map((line) => {
    if (!isHeading(line)) return line;
    sceneNumber += 1;
    const heading = line.trim().replace(/^(?:[၀-၉0-9]{1,3}\s*[။.)]\s*|(?:SCENE|SHOT)\s+\d+\s*[:.)-]\s*)/i, "");
    return sceneNumber + ". " + heading;
  }).join("\n").trim();
}

export function screenplaySceneCount(screenplay: string): number {
  return [...screenplay.matchAll(SCREENPLAY_HEADING)].length;
}

function screenplaySceneBodies(screenplay: string): string[] {
  const matches = [...screenplay.matchAll(SCREENPLAY_HEADING)];
  return matches.map((match, index) => {
    const headingEnd = screenplay.indexOf("\n", (match.index ?? 0) + match[0].length);
    if (headingEnd < 0) return "";
    const bodyStart = headingEnd + 1;
    const nextHeading = matches[index + 1]?.index ?? screenplay.length;
    return screenplay.slice(bodyStart, nextHeading).trim();
  });
}

export function screenplayCompletenessIssues(screenplay: string, form: Pick<VideoForm, "targetDuration" | "clipDuration">): string[] {
  const expected = requiredScreenplaySceneCount(form);
  const actual = screenplaySceneCount(screenplay);
  const issues: string[] = [];
  if (actual !== expected) issues.push("Expected exactly " + expected + " numbered clip-scenes for " + form.targetDuration + "s at " + form.clipDuration + "s per clip, but found " + actual + ".");
  if (actual > 0) {
    const shortScenes = screenplaySceneBodies(screenplay)
      .filter(body => Array.from(body.replace(/\s/g, "")).length < 100).length;
    if (shortScenes) issues.push(shortScenes + " scene(s) have less than 100 non-space characters of action/dialogue.");
  }
  return issues;
}
const reference = z.object({ id, kind: z.enum(["character", "background", "prop"]), title: required, description: required, fullPrompt: text.optional(), fullPromptSource: text.optional(), englishSummary: text.optional(), englishDescription: text.optional(), englishSource: text.optional(), imageRevision: text.optional() });
const shot = z.object({ id, title: required, location: required, action: required, dialogue: text, durationSeconds: z.number().positive().max(600), referenceIds: z.array(id).max(3) });
/** Keep AI-generated inventory compatible with the 12-reference registry limit
 * and three-reference-per-scene limit. Deduplicates references, prioritizes the
 * most-used characters/backgrounds/props when over 12, removes trimmed IDs from
 * scenes, and reports trimmed counts so the UI can ask users to review them.
 */
export function normalizeInventoryReferenceIds(value: unknown): { value: unknown; trimmedSceneNumbers: number[]; trimmedReferenceCount: number } {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { value, trimmedSceneNumbers: [], trimmedReferenceCount: 0 };
  }
  const root = value as Record<string, unknown>;
  const rawScenes = Array.isArray(root.scenes) ? root.scenes : null;
  const rawRefs = Array.isArray(root.references) ? root.references : null;

  let references = rawRefs;
  let trimmedReferenceCount = 0;
  const droppedRefIds = new Set<string>();

  if (rawRefs) {
    const seenIds = new Set<string>();
    const uniqueRefs: unknown[] = [];
    for (const ref of rawRefs) {
      if (ref && typeof ref === "object" && !Array.isArray(ref) && typeof (ref as { id?: unknown }).id === "string") {
        const refId = (ref as { id: string }).id;
        if (seenIds.has(refId)) continue;
        seenIds.add(refId);
      }
      uniqueRefs.push(ref);
    }

    if (uniqueRefs.length > 12) {
      const usageCount = new Map<string, number>();
      if (rawScenes) {
        for (const scene of rawScenes) {
          if (!scene || typeof scene !== "object" || Array.isArray(scene)) continue;
          const ids = (scene as { referenceIds?: unknown }).referenceIds;
          if (!Array.isArray(ids)) continue;
          const uniqueSceneIds = new Set(ids.filter((item): item is string => typeof item === "string"));
          for (const refId of uniqueSceneIds) {
            usageCount.set(refId, (usageCount.get(refId) ?? 0) + 1);
          }
        }
      }
      const kindRank = (ref: unknown): number => {
        const kind = ref && typeof ref === "object" ? (ref as { kind?: unknown }).kind : undefined;
        if (kind === "character") return 0;
        if (kind === "background") return 1;
        return 2;
      };
      const ranked = uniqueRefs
        .map((ref, index) => ({
          ref,
          index,
          id: ref && typeof ref === "object" && typeof (ref as { id?: unknown }).id === "string"
            ? (ref as { id: string }).id
            : null,
          usage: ref && typeof ref === "object" && typeof (ref as { id?: unknown }).id === "string"
            ? (usageCount.get((ref as { id: string }).id) ?? 0)
            : 0,
          rank: kindRank(ref),
        }))
        .sort((a, b) => (b.usage - a.usage) || (a.rank - b.rank) || (a.index - b.index));

      const keptIndexes = new Set(ranked.slice(0, 12).map((item) => item.index));
      for (const item of ranked.slice(12)) {
        if (item.id) droppedRefIds.add(item.id);
      }
      references = uniqueRefs.filter((_, index) => keptIndexes.has(index));
      trimmedReferenceCount = uniqueRefs.length - references.length;
    } else {
      references = uniqueRefs;
    }
  }

  if (!rawScenes) {
    return {
      value: references ? { ...root, references } : value,
      trimmedSceneNumbers: [],
      trimmedReferenceCount,
    };
  }

  const trimmedSceneNumbers: number[] = [];
  const scenes = rawScenes.map((scene, index) => {
    if (!scene || typeof scene !== "object" || Array.isArray(scene)) return scene;
    const record = scene as Record<string, unknown>;
    if (!Array.isArray(record.referenceIds)) return scene;

    const originalIds = record.referenceIds;
    const survivingIds = droppedRefIds.size
      ? originalIds.filter((referenceId) => typeof referenceId !== "string" || !droppedRefIds.has(referenceId))
      : originalIds;
    const uniqueIds = survivingIds.filter((referenceId, position, all) => all.indexOf(referenceId) === position);
    if (originalIds.length > 3 || uniqueIds.length > 3) trimmedSceneNumbers.push(index + 1);
    return { ...record, referenceIds: uniqueIds.slice(0, 3) };
  });

  return {
    value: { ...root, ...(references ? { references } : {}), scenes },
    trimmedSceneNumbers,
    trimmedReferenceCount,
  };
}

export const scriptInventorySchema = z.object({ references: z.array(reference).max(12), scenes: z.array(shot).min(1).max(200) }).superRefine((v, ctx) => {
  if (new Set(v.references.map(r => r.id)).size !== v.references.length || new Set(v.scenes.map(s => s.id)).size !== v.scenes.length) ctx.addIssue({ code: "custom", message: "Duplicate reference or scene IDs" });
  for (const s of v.scenes) if (s.referenceIds.some(id => !v.references.some(r => r.id === id))) ctx.addIssue({ code: "custom", message: "Scene contains an unknown reference" });
});
export const screenplayWorkflowSchema = z.object({ choices: z.array(z.object({ id, title: required, screenplay: text, versions: z.array(text).max(20), sourceType: z.enum(["generated", "existing"]).optional(), polishCandidate: text.optional(), polishFor: text.optional() })).min(1).max(3), selectedId: text, approvedScript: z.string().max(2000000).optional(), approvedInventory: z.string().max(3000000).optional(), inventory: scriptInventorySchema.safeExtend({ source: z.string().max(2000000) }).optional() });
export function isEnglishPromptMode(form?: Pick<VideoForm, "promptMode">): boolean {
  return form?.promptMode === "english";
}
function stable(value: unknown): unknown { if (Array.isArray(value)) return value.map(stable); if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, stable(v)])); return value; }
export function scriptSource(w: ScreenplayWorkflow, form: VideoForm): string {
  const choice = w.choices.find(c => c.id === w.selectedId);
  const { referenceImages: _images, promptMode, visualSubStyle, customVisualStyle, lockedVisualBible, ...restSettings } = form;
  const normSub = normalizeVisualSubStyle(form.visualStyle, visualSubStyle);
  const normCustom = (customVisualStyle || "").trim();
  const normLocked = (lockedVisualBible || "").trim();
  const settings = {
    ...restSettings,
    ...(promptMode === "english" ? { promptMode: "english" as const } : {}),
    ...(normSub ? { visualSubStyle: normSub } : {}),
    ...(normCustom ? { customVisualStyle: normCustom } : {}),
    ...(normLocked ? { lockedVisualBible: normLocked } : {}),
  };
  return JSON.stringify(stable({ choice: choice && { id: choice.id, title: choice.title, screenplay: choice.screenplay, sourceType: choice.sourceType ?? "generated" }, settings }));
}
export function scriptApproved(w: ScreenplayWorkflow, form: VideoForm): boolean { return Boolean(w.choices.find(c => c.id === w.selectedId)?.screenplay.trim() && w.approvedScript === scriptSource(w, form)); }
export function inventorySource(w: ScreenplayWorkflow, form: VideoForm): string {
  return JSON.stringify(stable({ script: scriptSource(w, form), references: w.inventory?.references.map(({ englishSummary: _enSummary, englishDescription: _en, englishSource: _src, ...ref }) => ref), scenes: w.inventory?.scenes }));
}
export function inventoryCurrent(w: ScreenplayWorkflow, form: VideoForm): boolean { return scriptApproved(w, form) && w.inventory?.source === scriptSource(w, form); }
export function inventoryApproved(w: ScreenplayWorkflow, form: VideoForm): boolean { return inventoryCurrent(w, form) && w.approvedInventory === inventorySource(w, form); }
export function pipelineCurrent(w: ScreenplayWorkflow | undefined, form: VideoForm, board: Storyboard | null): boolean { return !w || Boolean(inventoryApproved(w, form) && board?.pipelineSource === inventorySource(w, form)); }
export function screenplayRequest(form: VideoForm): string {
  const { referenceImages: _images, ...brief } = form;
  const count = requiredScreenplaySceneCount(form);
  const approximateSecondsPerScene = (form.targetDuration / count).toFixed(1);
  const scriptInEnglishOnly = form.language === "English";
  return [
    scriptInEnglishOnly
      ? "You are a professional short-form video screenwriter. Return valid JSON only: {choices:[{title,screenplay}]} with EXACTLY THREE meaningfully different, original, complete screenplays."
      : "You are a professional Burmese screenwriter for short-form video. Return valid JSON only: {choices:[{title,screenplay}]} with EXACTLY THREE meaningfully different, original, complete Burmese screenplays.",
    scriptInEnglishOnly
      ? "These must be FULL FILMABLE SCREENPLAYS, not summaries, concepts, outlines or three-act synopses. Write all scene headings, present-tense visual action, character names, parentheticals, spoken dialogue/voiceover, and sound cues in concise, vivid ENGLISH."
      : [
          "These must be FULL FILMABLE BURMESE SCREENPLAYS, not summaries, concepts, outlines or three-act synopses.",
          "BURMESE SCREENPLAY LANGUAGE RULE (MANDATORY): Write ALL choice titles, scene headings/locations, present-tense visual actions, character expressions, parentheticals, sound/SFX descriptions, transitions, and spoken dialogue/voiceover in natural, idiomatic BURMESE prose — NEVER write English narrative paragraphs or English scene action lines, even though instructions and USER BRIEF metadata fields (goal, audience, audioPolicy, textPolicy, referenceNotes) contain English text or even if promptMode is 'english' (which only means downstream Flow prompts skip Burmese drafts, NOT this screenplay).",
          form.language === "Burmese + English"
            ? "Spoken dialogue may naturally mix Burmese with brief English terms where natural, while all screenplay descriptions stay in Burmese."
            : "Keep spoken dialogue and voiceover in natural spoken Burmese.",
        ].join(" "),
    "",
    "RUNTIME AND CLIP COUNT — NON-NEGOTIABLE",
    "Target finished runtime: " + form.targetDuration + " seconds.",
    "Requested Google Flow clip length: " + form.clipDuration + " seconds.",
    "Each screenplay MUST contain EXACTLY " + count + " numbered scene headings. Each numbered scene is one separate video clip; never combine multiple clips into one scene and never summarize several clips in one paragraph.",
    scriptInEnglishOnly
      ? "Use sequential headings on separate lines, for example '1. INT. BEDROOM - DAY'."
      : "Use sequential numbered Burmese headings on separate lines, for example '၁။ အိပ်ခန်း (မနက်ခင်း)' or '1. ကော်ဖီဆိုင် - မနက်ခင်း'. The final screenplay must have headings numbered 1 through " + count + " (Burmese ၁။ ၂။ or Arabic 1. 2. numerals are both fine).",
    "Plan approximately " + approximateSecondsPerScene + " seconds of story action per scene so the scenes together cover the " + form.targetDuration + "-second story. The Flow clip setting may create clips of " + form.clipDuration + " seconds; mention the small edit trims needed to reach the exact target runtime only when necessary.",
    "",
    "DETAIL REQUIRED IN EVERY SCENE",
    scriptInEnglishOnly
      ? "- Start with an interior/exterior location and time slugline, including INT./EXT. where useful."
      : "- Start each numbered scene heading with the Burmese location and time of day (e.g. '၁။ လက်ဖက်ရည်ဆိုင် - ညနေခင်း').",
    "- Include several concrete, filmable visual actions with the character's expression, movement, props and meaningful changes during this clip.",
    "- Include natural " + form.language + " dialogue or voiceover paced for the clip's story beat (voiceover may be generated or recorded separately, so keep visual actions expressive and readable on screen; leave silent beats visual when appropriate). Never ask AI video to draw on-screen text or subtitles.",
    "- Add a relevant SFX / ambient audio cue where useful. Actions, reactions and dialogue must fit the allocated seconds.",
    "- Give each scene a beginning action, a meaningful development or reaction, and a clear visual endpoint/handoff. Keep continuity of the same people, wardrobe, props and location where intended.",
    "- Each scene body must be substantive: at least 3 concise screenplay lines and approximately 100–180 non-heading characters of visible action/dialogue on average. Do not use a single generic sentence to stand in for a whole clip. Avoid repeating the same action just to reach the count.",
    "",
    "SCROLL-STOPPING SCENE 1 HOOK — MANDATORY",
    "The first 1–3 seconds (Scene 1) decide whether viewers keep watching on " + form.platform + ". NEVER open Scene 1 with a generic greeting ('မင်္ဂလာပါ', 'ဒီနေ့ ပြောပြချင်တာက...', 'Hello everyone', 'Today I want to share...'), slow throat-clearing narration, or passive waking-up/walking-in filler.",
    "- Open Scene 1 mid-action, in visual tension, bold contrast, an urgent mistake, an unexpected result, or a sharp curiosity gap tailored specifically to " + form.audience + ".",
    "- Combine BOTH a visual hook (striking movement, reveal, or contrast in the very first frame) AND a tight spoken/audio hook (one punchy, natural spoken " + form.language + " line or sharp SFX—zero stiff textbook phrasing).",
    "- End Scene 1 on an open loop or immediate consequence that pulls the viewer straight into Scene 2.",
    "- Give the 3 screenplay choices 3 DISTINCT hook strategies so the user has genuine creative options:",
    "  1) Choice 1 — Visual Contrast / In-Media-Res Hook: open directly on the surprising result, peak problem, or dramatic visual moment before explaining how it happened.",
    "  2) Choice 2 — Curiosity Gap / Myth-Busting Hook: open with a counter-intuitive claim, hidden mistake, or provocative question that challenges what the audience assumes.",
    "  3) Choice 3 — Relatable Conflict / Emotional Tension Hook: drop the character straight into an immediate, recognizable struggle or micro-crisis in the first 2 seconds.",
    "",
    "STORY QUALITY",
    "After the Scene 1 hook, deliver clear setup, step-by-step development, a meaningful climax/payoff, and a satisfying ending / call to action appropriate to the goal. Spread these beats across all " + count + " scenes instead of rushing straight to the conclusion.",
    "Keep the story practical to produce in the requested visual style. Use distinct locations only when the story needs them. Do not introduce unsupported factual claims, real brand promises or unnecessary extra characters.",
    "VISUAL STYLE & CONSISTENCY DIRECTION:\n" + resolveVisualStyleSummary(form).combinedPromptRule,
    "The three screenplays must use different narrative approaches and different hook styles, and EVERY option must meet the full scene-count and detail requirements. No explanation before or after the JSON.",
    "",
    "USER BRIEF (preserve these settings):",
    JSON.stringify(brief),
  ].join("\n");
}

export function screenplayCompletionRequest(
  form: VideoForm,
  existingChoices: Array<{ title: string; screenplay: string }>,
  neededCount: number,
): string {
  const { referenceImages: _images, ...brief } = form;
  const count = requiredScreenplaySceneCount(form);
  const approximateSecondsPerScene = (form.targetDuration / count).toFixed(1);
  const targetAdditional = Math.max(1, Math.min(2, Math.trunc(neededCount) || 1));
  const scriptInEnglishOnly = form.language === "English";
  const usedTitles = existingChoices.map((choice, idx) => `${idx + 1}) ${choice.title}`).join("; ");
  return [
    scriptInEnglishOnly
      ? `You are completing a short-form video screenplay set. Return valid JSON only: {choices:[{title,screenplay}]} with EXACTLY ${targetAdditional} MORE distinct, original, complete English screenplay option(s) (do NOT repeat any existing option below).`
      : `You are completing a Burmese short-form video screenplay set. Return valid JSON only: {choices:[{title,screenplay}]} with EXACTLY ${targetAdditional} MORE distinct, original, complete Burmese screenplay option(s) (do NOT repeat any existing option below).`,
    usedTitles ? `ALREADY GENERATED OPTIONS TO AVOID REPEATING: ${usedTitles}` : "",
    scriptInEnglishOnly
      ? "Write full filmable screenplays using a DIFFERENT Scene 1 hook strategy and narrative angle in concise vivid ENGLISH."
      : [
          "Write full filmable Burmese screenplays using a DIFFERENT Scene 1 hook strategy and narrative angle.",
          "BURMESE SCREENPLAY LANGUAGE RULE (MANDATORY): Write ALL choice titles, scene headings/locations, present-tense visual actions, character expressions, parentheticals, sound/SFX descriptions, transitions, and spoken dialogue/voiceover in natural, idiomatic BURMESE prose — NEVER write English narrative paragraphs or English scene action lines.",
        ].join(" "),
    `Each new screenplay MUST contain EXACTLY ${count} numbered scene headings (${scriptInEnglishOnly ? "e.g. '1. INT. ROOM - DAY'" : "e.g. '၁။ အိပ်ခန်း (မနက်ခင်း)' or '1. ကော်ဖီဆိုင် - မနက်ခင်း'"}), covering ${form.targetDuration} seconds at ${form.clipDuration} seconds per clip (~${approximateSecondsPerScene}s per scene), with substantive action/dialogue per scene (~100+ non-space chars) and a scroll-stopping Scene 1 opening hook (no generic greetings).`,
    "VISUAL STYLE & CONSISTENCY DIRECTION:\n" + resolveVisualStyleSummary(form).combinedPromptRule,
    "Return valid JSON only: {choices:[{title,screenplay}]}. No explanation before or after JSON.",
    "USER BRIEF (preserve these settings):",
    JSON.stringify(brief),
  ].filter(Boolean).join("\n");
}

export function screenplayRepairRequest(
  form: VideoForm,
  choices: Array<{ title: string; screenplay: string }>,
  invalidIndexes: number[],
): string {
  const count = requiredScreenplaySceneCount(form);
  const scriptInEnglishOnly = form.language === "English";
  const drafts = invalidIndexes.map(index => ({
    index,
    title: choices[index]?.title,
    screenplay: choices[index]?.screenplay,
    issues: screenplayCompletenessIssues(choices[index]?.screenplay || "", form),
  }));
  return [
    scriptInEnglishOnly
      ? "You are repairing incomplete video screenplays. Return valid JSON ONLY in this shape: {repairs:[{index,title,screenplay}]}"
      : "You are repairing incomplete Burmese screenplays. Return valid JSON ONLY in this shape: {repairs:[{index,title,screenplay}]}",
    "Rewrite only the listed screenplay options and keep each original title and core story idea. Do not return the already-complete options.",
    "Each repaired screenplay MUST contain exactly " + count + " numbered scene headings, one scene per " + form.clipDuration + "-second video clip, covering a target runtime of " + form.targetDuration + " seconds. Number headings sequentially on separate lines (for example 1. or ၁။).",
    "Do not summarize or compress the story into 3-4 scenes. Every scene needs at least 3 concise screenplay lines with visual action/reaction, concise dialogue or voiceover that fits the clip length, and useful sound cues. Keep each scene body at least 100 non-space characters, with a concrete beginning, development and endpoint.",
    "Spread the hook, story development, payoff and ending across all " + count + " scenes. Make Scene 1 a sharp, scroll-stopping opening hook (immediate visual action + curiosity/tension line—never slow greetings like 'မင်္ဂလာပါ' or 'Hello everyone'). Preserve character identities and story logic. " + (scriptInEnglishOnly ? "Write scene headings, visual action, and dialogue in concise English." : "Strictly write ALL scene headings, visual action, sound cues, and spoken dialogue in natural Burmese prose — NEVER revert to English action lines."),
    "For every repair, copy its original zero-based index and title exactly. Include every requested index exactly once.",
    "BRIEF: " + JSON.stringify({ topic: form.topic, goal: form.goal, targetDuration: form.targetDuration, clipDuration: form.clipDuration, language: form.language, promptMode: form.promptMode, audience: form.audience, visualStyle: form.visualStyle, visualSubStyle: form.visualSubStyle, customVisualStyle: form.customVisualStyle, lockedVisualBible: form.lockedVisualBible, platform: form.platform, audioPolicy: form.audioPolicy, referenceNotes: form.referenceNotes }),
    "VISUAL STYLE DIRECTION:\n" + resolveVisualStyleSummary(form).combinedPromptRule,
    "DRAFTS TO REPAIR: " + JSON.stringify(drafts),
  ].join("\n");
}

export const bilingualSceneSchema = sceneSchema.extend({
  titleEn: text.optional(),
  objectiveEn: text.optional(),
  visualDescriptionEn: text.optional(),
  shotSizeEn: text.optional(),
  cameraMovementEn: text.optional(),
  lightingEn: text.optional(),
  moodEn: text.optional(),
  actionEn: text.optional(),
  flowPromptEn: text.optional(),
  audioNotesEn: text.optional(),
  transitionEn: text.optional(),
  negativePromptEn: text.optional(),
  openingFrameEn: text.optional(),
  finalFrameEn: text.optional(),
  sfxEn: text.optional(),
  backgroundMusicEn: text.optional(),
});

export const bilingualStoryboardOutputSchema = storyboardSchema.extend({
  projectTitleEn: text.optional(),
  loglineEn: text.optional(),
  visualBibleEn: text.optional(),
  continuityRulesEn: z.array(text).optional(),
  globalNegativePromptEn: text.optional(),
  productionNotesEn: z.array(text).optional(),
  referenceEn: z.array(z.object({ id, title: text.optional(), prompt: text })).max(12).optional(),
  scenes: z.array(bilingualSceneSchema).max(200),
});

export type BilingualStoryboardOutput = z.infer<typeof bilingualStoryboardOutputSchema>;

function stripSceneEnglishFields(scene: BilingualStoryboardOutput["scenes"][number]): Scene {
  const {
    titleEn: _1, objectiveEn: _2, visualDescriptionEn: _3, shotSizeEn: _4, cameraMovementEn: _5,
    lightingEn: _6, moodEn: _7, actionEn: _8, flowPromptEn: _9, audioNotesEn: _10,
    transitionEn: _11, negativePromptEn: _12, openingFrameEn: _13, finalFrameEn: _14,
    sfxEn: _15, backgroundMusicEn: _16, ...baseScene
  } = scene;
  return baseScene;
}

export function inventoryRequest(w: ScreenplayWorkflow, form: VideoForm): string {
  const selected = w.choices.find(c => c.id === w.selectedId);
  const count = selected?.sourceType === "existing" ? screenplaySceneCount(selected.screenplay) : requiredScreenplaySceneCount(form);
  const englishDirect = isEnglishPromptMode(form);
  const sceneRule = selected?.sourceType === "existing"
    ? "This is the user's EXISTING screenplay. Preserve its scene count and order exactly; do not rewrite, add, remove, merge or split scenes."
    : "Never merge two numbered scenes into one inventory scene, never split one numbered scene into multiple scenes, and never omit a numbered scene.";
  if (englishDirect) {
    return "Extract a production inventory ONLY from this approved screenplay (the screenplay may be written in Burmese). JSON {references:[{id,kind:'character'|'background'|'prop',title,description}],scenes:[{id,title,location,action,dialogue,durationSeconds,referenceIds:[]}]}. Write ALL reference titles and visual design descriptions AND scene title, location, and action directly in concise, filmable ENGLISH (the user selected direct English prompt generation without Burmese drafts; do NOT include 16:9 sheet layout boilerplate in description because the app adds layout rules). Use unique short IDs; reuse one reference for each identity/outfit and location. Every character title MUST be a short English-only / Latin-letter name (for example LEO, LILI, MAY). Give every inventory scene a unique story-beat title naming its specific dramatic action (NEVER copy the same location heading like 'COFFEE SHOP EVENING' onto multiple scenes). Include visible single-scene characters, important props and environments, no invented extra cast. Character description: face/hair/build, complete wardrobe, palette and identifying details; location: spatial layout, fixed objects, materials, light direction. IMPORTANT: produce EXACTLY " + count + " inventory scenes, one for each numbered screenplay scene in the same order. " + sceneRule + " Set each durationSeconds to " + form.clipDuration + " to match the requested Google Flow clip length; final editing can trim the combined clips to the target " + form.targetDuration + " seconds. Copy exact dialogue into dialogue verbatim in its spoken language (" + form.language + "); do not paraphrase or omit it. Each shot links at most 3 needed reference IDs (characters + background first so A/B/C/D camera angles stay anchored; only swap a prop into slot 3 when 1 character is framed or the shot focuses tightly on that prop). At most 12 references total. No video prompts yet.\n" + scriptSource(w, form);
  }
  return "Extract a production inventory ONLY from this approved Burmese screenplay. JSON {references:[{id,kind:'character'|'background'|'prop',title,description,englishDescription}],scenes:[{id,title,location,action,dialogue,durationSeconds,referenceIds:[]}]}. Write reference description in Burmese AND provide a matching concise English visual design description in englishDescription in the same response so the user does not need a separate translation call (do NOT include 16:9 sheet layout boilerplate in englishDescription; the app adds layout rules). Use unique short IDs; reuse one reference for each identity/outfit and location. Every character title MUST be a short English-only / Latin-letter name (for example LEO, LILI, MAY), because it is reused verbatim in character sheets and Flow prompts. Background and prop titles may stay Burmese. Give every inventory scene a unique Burmese beat title describing what happens in that clip (NEVER copy the location name as the title across multiple scenes). Include visible single-scene characters, important props and environments, no invented extra cast. Character description: face/hair/build, complete wardrobe, palette and identifying details; location: spatial layout, fixed objects, materials, light direction. IMPORTANT: produce EXACTLY " + count + " inventory scenes, one for each numbered screenplay scene in the same order. " + sceneRule + " Set each durationSeconds to " + form.clipDuration + " to match the requested Google Flow clip length; final editing can trim the combined clips to the target " + form.targetDuration + " seconds. Copy exact dialogue into dialogue; do not paraphrase or omit it. Each shot links at most 3 needed reference IDs. List them in priority order: main visible character(s), then the location/background (keep the background reference for recurring rooms so A/B/C/D camera angles stay anchored), and swap in a prop only when space remains or the shot focuses tightly on that prop. Include only references actually visible or materially needed in that scene; never attach the full reference registry to every scene. At most 12 references total. No video prompts yet.\n" + scriptSource(w, form);
}
export function approvedSceneRequest(w: ScreenplayWorkflow, form: VideoForm): string {
  const englishDirect = isEnglishPromptMode(form);
  if (englishDirect) {
    return [
      "Generate a DIRECT ENGLISH-ONLY storyboard JSON ready for Google Flow ONLY from the approved screenplay AND edited inventory below (the user does not need Burmese drafts).",
      "Return valid JSON only: {projectTitle,logline,visualBible,continuityRules:[],globalNegativePrompt,productionNotes:[],scenes:[{id,sceneNumber,title,durationSeconds,objective,visualDescription,shotSize,cameraMovement,lighting,mood,action,flowPrompt,voiceover,onscreenText,audioNotes,transition,referenceAssets:[],negativePrompt,openingFrame,finalFrame,handoff:'CUT'|'CONTINUATION',backgroundAngle:'A'|'B'|'C'|'D',sfx,backgroundMusic}]}.",
      "One scene per inventory scene, same IDs, order, duration and exact dialogue. Give EVERY scene a unique beat-specific title — NEVER repeat the same location name across multiple scene titles. Do not invent characters, wardrobe, locations, props, dialogue or events. Refer to approved reference IDs/names; full identity descriptions must match the registry.",
      "CHAIN EVERY SCENE CAREFULLY & ROTATE ANGLES: Decide handoff='CONTINUATION' when the next scene continues uninterrupted in the same space and moment, and handoff='CUT' for camera angle cuts, time jumps or new locations (always use handoff='CUT' on the final scene). For every CONTINUATION, write the next scene's openingFrame and 00:00 beat to match the preceding scene's finalFrame explicitly (exact subject placement, posture, held props, wardrobe, gaze and lighting). For every same-location CUT, rotate backgroundAngle across A (front/wide), B (right 3/4), C (back/reverse/OTS), and D (left) — NEVER keep consecutive same-location CUT scenes on the same angle ('A -> A -> A'), preserve wardrobe/prop placement/lighting/room geography, and write a concrete transition note.",
      "DYNAMIC SHOT CHOREOGRAPHY INSIDE EACH SCENE: Act like a cinematic director — NEVER leave the storyboard feeling static or locked on one fixed tripod setup. Give each scene motivated camera motion (slow push-in, gentle orbital drift, lateral track, OTS reveal, or expressive handheld motion) instead of 'Static' / 'Static locked-off' defaults. When a scene is 5s+ with dialogue, reaction, or a key object/screen beat, build 2 contrasting shots directly inside flowPrompt (e.g. 00:00-00:04 medium/OTS setup -> clean motivated cut -> 00:04-00:08 close-up reaction or detail insert) while preserving character appearance, wardrobe, props, lighting and room geography. Use 1 continuous shot ONLY with purposeful camera movement (tracking/dolly/pan), never a stiff stationary frame. Never use literal labels like 'Shot 1', 'Shot 2' or 'Scene 1'.",
      "KEEP PROMPTS HIGH-SIGNAL FOR GOOGLE FLOW: Keep each scene's flowPrompt crisp, concrete and filmable without filler words, so every timed beat, camera move, lighting detail and opening/final frame stays crystal clear. Treat Scene 1 as the visual hook clip: open immediately at 00:00 on the strongest curiosity/action frame with clear focal contrast and zero slow ramp-up.",
      "TARGET PLATFORM & ASPECT RATIO: This video is for " + form.platform + " in " + form.aspectRatio + " aspect ratio (" + (form.aspectRatio === "9:16" ? "vertical portrait framing" : "widescreen horizontal framing") + "). Explicitly state " + form.aspectRatio + " framing in every scene's flowPrompt and compose openingFrame and finalFrame specifically for " + form.aspectRatio + ".",
      "VISUAL STYLE & CHANNEL CONSISTENCY DIRECTION:\n" + resolveVisualStyleSummary(form).combinedPromptRule,
      "ENGLISH-ONLY OUTPUT RULES: Write ALL descriptive fields (projectTitle, logline, visualBible, continuityRules, globalNegativePrompt, productionNotes, and scene title/objective/visualDescription/shotSize/cameraMovement/lighting/mood/action/flowPrompt/audioNotes/transition/negativePrompt/openingFrame/finalFrame/sfx) directly in crisp, filmable ENGLISH for Google Flow. Do NOT write Burmese draft prose or redundant *En fields. Keep spoken dialogue inside voiceover verbatim in its original language (" + form.language + ") and never translate spoken lines inside flowPrompt. Always start flowPrompt with 'NO TEXT IN THE IMAGE.' with exact timecodes and explicit Opening frame and Final frame directions. NEVER include captions, subtitles, on-screen text, background music, musical scores, or instrumental tracks anywhere in the scene, and always set onscreenText to \"\" and backgroundMusic to \"\". Audio must be natural voiceover and realistic ambient SFX only.",
      sceneDetailRequirements,
      "APPROVED SOURCE:",
      inventorySource(w, form),
    ].join("\n");
  }
  return [
    "Generate a SINGLE bilingual storyboard JSON (Burmese for user review + ready-to-use English prompts for Google Flow in ONE response) ONLY from the approved screenplay AND edited inventory below.",
    "Return valid JSON only: {projectTitle,projectTitleEn,logline,loglineEn,visualBible,visualBibleEn,continuityRules:[],continuityRulesEn:[],globalNegativePrompt,globalNegativePromptEn,productionNotes:[],productionNotesEn:[],referenceEn:[{id,title,prompt}],scenes:[{id,sceneNumber,title,titleEn,durationSeconds,objective,objectiveEn,visualDescription,visualDescriptionEn,shotSize,shotSizeEn,cameraMovement,cameraMovementEn,lighting,lightingEn,mood,moodEn,action,actionEn,flowPrompt,flowPromptEn,voiceover,onscreenText,audioNotes,audioNotesEn,transition,transitionEn,referenceAssets:[],negativePrompt,negativePromptEn,openingFrame,openingFrameEn,finalFrame,finalFrameEn,handoff:'CUT'|'CONTINUATION',backgroundAngle:'A'|'B'|'C'|'D',sfx,sfxEn,backgroundMusic,backgroundMusicEn}]}.",
    "One scene per inventory scene, same IDs, order, duration and exact dialogue. Give EVERY scene a unique beat-specific title/titleEn — NEVER repeat the same location name across multiple scene titles. Do not invent characters, wardrobe, locations, props, dialogue or events. Refer to approved reference IDs/names; full identity descriptions must match the registry.",
    "CHAIN EVERY SCENE CAREFULLY & ROTATE ANGLES: Decide handoff='CONTINUATION' when the next scene continues uninterrupted in the same space and moment, and handoff='CUT' for camera angle cuts, time jumps or new locations (always use handoff='CUT' on the final scene). For every CONTINUATION, write the next scene's openingFrame/openingFrameEn and 00:00 beat to match the preceding scene's finalFrame/finalFrameEn explicitly (exact subject placement, posture, held props, wardrobe, gaze and lighting). For every same-location CUT, rotate backgroundAngle across A (front/wide), B (right 3/4), C (back/reverse/OTS), and D (left) — NEVER keep consecutive same-location CUT scenes on the same angle ('A -> A -> A'), preserve wardrobe/prop placement/lighting/room geography, and write a concrete transition note.",
    "DYNAMIC SHOT CHOREOGRAPHY INSIDE EACH SCENE: Act like a cinematic director — NEVER leave the storyboard feeling static or locked on one fixed tripod setup. Give each scene motivated camera motion (slow push-in, gentle orbital drift, lateral track, OTS reveal, or expressive handheld motion) instead of 'Static' / 'Static locked-off' defaults. When a scene is 5s+ with dialogue, reaction, or a key object/screen beat, build 2 contrasting shots directly inside BOTH flowPrompt (Burmese) and flowPromptEn (English) (e.g. 00:00-00:04 medium/OTS setup -> clean motivated cut -> 00:04-00:08 close-up reaction or detail insert) while preserving exact character appearance, wardrobe, props, lighting and room geography. Use 1 continuous shot ONLY with purposeful camera movement (tracking/dolly/pan), never a stiff stationary frame. Never use literal labels like 'Shot 1', 'Shot 2' or 'Scene 1'.",
    "KEEP PROMPTS HIGH-SIGNAL FOR GOOGLE FLOW: Keep each scene's flowPrompt and flowPromptEn crisp, concrete and filmable without filler words, so every timed beat, camera move, lighting detail and opening/final frame stays crystal clear. Treat Scene 1 as the visual hook clip: open immediately at 00:00 on the strongest curiosity/action frame with clear focal contrast and zero slow ramp-up.",
    "TARGET PLATFORM & ASPECT RATIO: This video is for " + form.platform + " in " + form.aspectRatio + " aspect ratio (" + (form.aspectRatio === "9:16" ? "vertical portrait framing" : "widescreen horizontal framing") + "). Explicitly state " + form.aspectRatio + " framing in every scene's flowPrompt and flowPromptEn, and compose openingFrame/openingFrameEn and finalFrame/finalFrameEn specifically for " + form.aspectRatio + ".",
    "VISUAL STYLE & CHANNEL CONSISTENCY DIRECTION:\n" + resolveVisualStyleSummary(form).combinedPromptRule,
    "BILINGUAL PARALLEL RULES (SAVES EXTRA TRANSLATION API CALLS): Write natural Burmese in the base fields (projectTitle, logline, visualBible, continuityRules, globalNegativePrompt, productionNotes, and scene title/objective/visualDescription/shotSize/cameraMovement/lighting/mood/action/flowPrompt/audioNotes/transition/negativePrompt/openingFrame/finalFrame/sfx). Write matching precise English for Google Flow in the *En fields AND referenceEn (concise English visual description for each reference ID; keep character titles identical Latin names). Keep the exact Burmese spoken dialogue inside voiceover verbatim, never translate dialogue inside flowPromptEn, and always start BOTH flowPrompt and flowPromptEn with 'NO TEXT IN THE IMAGE.' plus exact timecodes and explicit Opening frame and Final frame directions. NEVER include captions, subtitles, on-screen text, background music, musical scores, or instrumental tracks anywhere in the scene, and always set onscreenText to \"\" and backgroundMusic/backgroundMusicEn to \"\". Audio must be natural voiceover and realistic ambient SFX only.",
    sceneDetailRequirements,
    "APPROVED SOURCE:",
    inventorySource(w, form),
  ].join("\n");
}

export const bilingualSceneChunkSchema = z.object({
  scenes: z.array(bilingualSceneSchema).min(1).max(200),
});

export type SceneChunkContext = {
  startIndex: number;
  endIndex: number;
  previousScene?: {
    sceneNumber: number;
    title: string;
    finalFrame: string;
    handoff: "CUT" | "CONTINUATION";
    transition: string;
    backgroundAngle?: "A" | "B" | "C" | "D";
    lighting: string;
  };
};

export function approvedSceneChunkRequest(
  w: ScreenplayWorkflow,
  form: VideoForm,
  chunk: SceneChunkContext,
): string {
  const inventory = w.inventory;
  if (!inventory) throw new Error("Missing approved inventory.");
  const englishDirect = isEnglishPromptMode(form);
  const allScenes = inventory.scenes;
  const slice = allScenes.slice(chunk.startIndex, chunk.endIndex);
  const nextInventoryScene = allScenes[chunk.endIndex] ?? null;
  const isFirstChunk = chunk.startIndex === 0;
  const neededRefIds = new Set(slice.flatMap((scene) => scene.referenceIds));
  const usedReferences = inventory.references
    .filter((ref) => neededRefIds.has(ref.id))
    .map(({ englishSummary: _enSummary, englishDescription: _en, englishSource: _src, ...ref }) => ref);
  const selected = w.choices.find((c) => c.id === w.selectedId);
  const scopedSource = JSON.stringify({
    title: selected?.title || form.topic,
    settings: {
      topic: form.topic,
      goal: form.goal,
      platform: form.platform,
      targetDuration: form.targetDuration,
      language: form.language,
      promptMode: form.promptMode,
      audience: form.audience,
      visualStyle: form.visualStyle,
      visualSubStyle: form.visualSubStyle,
      customVisualStyle: form.customVisualStyle,
      lockedVisualBible: form.lockedVisualBible,
      aspectRatio: form.aspectRatio,
      flowModel: form.flowModel,
      generationMode: form.generationMode,
      clipDuration: form.clipDuration,
      audioPolicy: form.audioPolicy,
      textPolicy: form.textPolicy,
      referenceNotes: form.referenceNotes,
    },
    references: isFirstChunk
      ? inventory.references.map(({ englishSummary: _enSummary, englishDescription: _en, englishSource: _src, ...ref }) => ref)
      : usedReferences,
    totalScenes: allScenes.length,
    batchRange: { firstSceneNumber: chunk.startIndex + 1, lastSceneNumber: chunk.startIndex + slice.length },
    ...(chunk.previousScene ? { precedingSceneOutput: chunk.previousScene } : {}),
    ...(nextInventoryScene ? { upcomingNextScenePreview: { sceneNumber: chunk.endIndex + 1, title: nextInventoryScene.title, location: nextInventoryScene.location, action: nextInventoryScene.action } } : {}),
    scenesToGenerateNow: slice.map((scene, offset) => ({ ...scene, sceneNumber: chunk.startIndex + offset + 1 })),
  });

  if (isFirstChunk) {
    return [
      englishDirect
        ? `Generate scenes ${chunk.startIndex + 1}–${chunk.startIndex + slice.length} (of ${allScenes.length} total) as a DIRECT ENGLISH-ONLY storyboard JSON ready for Google Flow.`
        : `Generate scenes ${chunk.startIndex + 1}–${chunk.startIndex + slice.length} (of ${allScenes.length} total) as a SINGLE bilingual storyboard JSON (Burmese + English *En fields) ready for Google Flow.`,
      englishDirect
        ? "Return valid JSON only: {projectTitle,logline,visualBible,continuityRules:[],globalNegativePrompt,productionNotes:[],scenes:[{id,sceneNumber,title,durationSeconds,objective,visualDescription,shotSize,cameraMovement,lighting,mood,action,flowPrompt,voiceover,onscreenText,audioNotes,transition,referenceAssets:[],negativePrompt,openingFrame,finalFrame,handoff:'CUT'|'CONTINUATION',backgroundAngle:'A'|'B'|'C'|'D',sfx,backgroundMusic}]}."
        : "Return valid JSON only: {projectTitle,projectTitleEn,logline,loglineEn,visualBible,visualBibleEn,continuityRules:[],continuityRulesEn:[],globalNegativePrompt,globalNegativePromptEn,productionNotes:[],productionNotesEn:[],referenceEn:[{id,title,prompt}],scenes:[{id,sceneNumber,title,titleEn,durationSeconds,objective,objectiveEn,visualDescription,visualDescriptionEn,shotSize,shotSizeEn,cameraMovement,cameraMovementEn,lighting,lightingEn,mood,moodEn,action,actionEn,flowPrompt,flowPromptEn,voiceover,onscreenText,audioNotes,audioNotesEn,transition,transitionEn,referenceAssets:[],negativePrompt,negativePromptEn,openingFrame,openingFrameEn,finalFrame,finalFrameEn,handoff:'CUT'|'CONTINUATION',backgroundAngle:'A'|'B'|'C'|'D',sfx,sfxEn,backgroundMusic,backgroundMusicEn}]}.",
      `Return EXACTLY the ${slice.length} scenes listed in scenesToGenerateNow, keeping their exact id, sceneNumber, order, durationSeconds and verbatim dialogue.`,
      "Give EVERY scene a unique beat-specific title — never copy location names like 'COFFEE SHOP EVENING' onto multiple scenes. Rotate backgroundAngle across A/B/C/D on consecutive same-location CUT scenes, and use motivated camera motion plus 2-shot cut coverage (e.g. medium/OTS -> reaction/insert close-up) rather than 'Static' locked-off frames.",
      "Keep every field crisp, high-signal, and strictly valid JSON (escape all quotes and newlines inside strings).",
      "TARGET PLATFORM & ASPECT RATIO: Compose every scene for " + form.platform + " in " + form.aspectRatio + " aspect ratio and explicitly state " + form.aspectRatio + " framing inside flowPrompt" + (englishDirect ? "." : " and flowPromptEn."),
      "VISUAL STYLE & CHANNEL CONSISTENCY DIRECTION:\n" + resolveVisualStyleSummary(form).combinedPromptRule,
      englishDirect
        ? "Write ALL descriptive fields directly in crisp, filmable ENGLISH. Keep spoken dialogue inside voiceover verbatim in " + form.language + ". Always start flowPrompt with 'NO TEXT IN THE IMAGE.' with timecodes and explicit Opening frame and Final frame directions. NEVER include captions, subtitles, on-screen text, background music, musical scores, or instrumental tracks, and always set onscreenText to \"\" and backgroundMusic to \"\". Natural voiceover and realistic ambient SFX only."
        : "Write natural Burmese in base fields and matching precise English in *En fields + referenceEn. Keep spoken dialogue verbatim in voiceover. Always start both flowPrompt and flowPromptEn with 'NO TEXT IN THE IMAGE.' with timecodes and explicit Opening frame and Final frame directions. NEVER include captions, subtitles, on-screen text, background music, musical scores, or instrumental tracks, and always set onscreenText to \"\" and backgroundMusic/backgroundMusicEn to \"\". Natural voiceover and realistic ambient SFX only.",
      sceneDetailRequirements,
      "APPROVED BATCH SOURCE:",
      scopedSource,
    ].join("\n");
  }

  return [
    englishDirect
      ? `Continue the DIRECT ENGLISH-ONLY storyboard JSON for Google Flow by generating ONLY scenes ${chunk.startIndex + 1}–${chunk.startIndex + slice.length} (of ${allScenes.length} total).`
      : `Continue the bilingual storyboard JSON (Burmese + English *En fields) by generating ONLY scenes ${chunk.startIndex + 1}–${chunk.startIndex + slice.length} (of ${allScenes.length} total).`,
    englishDirect
      ? "Return valid JSON only: {scenes:[{id,sceneNumber,title,durationSeconds,objective,visualDescription,shotSize,cameraMovement,lighting,mood,action,flowPrompt,voiceover,onscreenText,audioNotes,transition,referenceAssets:[],negativePrompt,openingFrame,finalFrame,handoff:'CUT'|'CONTINUATION',backgroundAngle:'A'|'B'|'C'|'D',sfx,backgroundMusic}]}."
      : "Return valid JSON only: {scenes:[{id,sceneNumber,title,titleEn,durationSeconds,objective,objectiveEn,visualDescription,visualDescriptionEn,shotSize,shotSizeEn,cameraMovement,cameraMovementEn,lighting,lightingEn,mood,moodEn,action,actionEn,flowPrompt,flowPromptEn,voiceover,onscreenText,audioNotes,audioNotesEn,transition,transitionEn,referenceAssets:[],negativePrompt,negativePromptEn,openingFrame,openingFrameEn,finalFrame,finalFrameEn,handoff:'CUT'|'CONTINUATION',backgroundAngle:'A'|'B'|'C'|'D',sfx,sfxEn,backgroundMusic,backgroundMusicEn}]}.",
    `Return EXACTLY the ${slice.length} scenes listed in scenesToGenerateNow, keeping their exact id, sceneNumber, order, durationSeconds and verbatim dialogue.`,
    "BRIDGE SEAMLESSLY FROM precedingSceneOutput: If precedingSceneOutput.handoff is CONTINUATION, match its finalFrame explicitly in the first generated scene's openingFrame and 00:00 beat. For same-location CUT transitions, vary backgroundAngle away from precedingSceneOutput.backgroundAngle (cycle A/B/C/D) and give each scene a distinct beat title and active camera motion (avoid 'Static'). Use handoff='CUT' on the final scene of the whole video.",
    "Keep every field crisp, high-signal, and strictly valid JSON (escape all quotes and newlines inside strings).",
    "TARGET PLATFORM & ASPECT RATIO: Compose every scene for " + form.platform + " in " + form.aspectRatio + " aspect ratio and explicitly state " + form.aspectRatio + " framing inside flowPrompt" + (englishDirect ? "." : " and flowPromptEn."),
    "VISUAL STYLE & CHANNEL CONSISTENCY DIRECTION:\n" + resolveVisualStyleSummary(form).combinedPromptRule,
    englishDirect
      ? "Write ALL descriptive fields directly in crisp, filmable ENGLISH. Keep spoken dialogue inside voiceover verbatim in " + form.language + ". Always start flowPrompt with 'NO TEXT IN THE IMAGE.' with timecodes and explicit Opening frame and Final frame directions. NEVER include captions, subtitles, on-screen text, background music, musical scores, or instrumental tracks, and always set onscreenText to \"\" and backgroundMusic to \"\". Natural voiceover and realistic ambient SFX only."
      : "Write natural Burmese in base fields and matching precise English in *En fields. Keep spoken dialogue verbatim in voiceover. Always start both flowPrompt and flowPromptEn with 'NO TEXT IN THE IMAGE.' with timecodes and explicit Opening frame and Final frame directions. NEVER include captions, subtitles, on-screen text, background music, musical scores, or instrumental tracks, and always set onscreenText to \"\" and backgroundMusic/backgroundMusicEn to \"\". Natural voiceover and realistic ambient SFX only.",
    sceneDetailRequirements,
    "APPROVED BATCH SOURCE:",
    scopedSource,
  ].join("\n");
}
export function bindApprovedBoard(raw: BilingualStoryboardOutput | Storyboard, w: ScreenplayWorkflow, form: VideoForm): Storyboard {
  if (!inventoryApproved(w, form) || !w.inventory) throw new Error("Approve the current screenplay and reference inventory first.");
  const source = w.inventory;
  if (!Array.isArray(raw.scenes) || raw.scenes.length !== source.scenes.length || new Set(raw.scenes.map(s => s.id)).size !== source.scenes.length || source.scenes.some(s => !raw.scenes.some(t => t.id === s.id))) throw new Error("Scene generation changed the approved scene list. Your approvals are preserved; retry.");

  const rawBilingual = raw as BilingualStoryboardOutput;
  const {
    projectTitleEn,
    loglineEn,
    visualBibleEn,
    continuityRulesEn,
    globalNegativePromptEn,
    productionNotesEn,
    referenceEn,
    scenes: rawScenes,
    ...rawBoardBase
  } = rawBilingual;

  if (isEnglishPromptMode(form)) {
    const directBoard: Storyboard = {
      ...rawBoardBase,
      projectTitle: projectTitleEn?.trim() || rawBoardBase.projectTitle,
      logline: loglineEn?.trim() || rawBoardBase.logline,
      visualBible: visualBibleEn?.trim() || rawBoardBase.visualBible,
      continuityRules: continuityRulesEn?.length ? continuityRulesEn : rawBoardBase.continuityRules,
      globalNegativePrompt: globalNegativePromptEn?.trim() || rawBoardBase.globalNegativePrompt,
      productionNotes: productionNotesEn?.length ? productionNotesEn : rawBoardBase.productionNotes,
      promptLanguage: undefined,
      englishJson: undefined,
      englishSource: undefined,
      pipelineSource: inventorySource(w, form),
      referencePlan: source.references.map((r) => {
        const refPrompt = r.englishSummary?.trim() || r.description.trim();
        const fullPrompt = r.fullPrompt ?? r.englishDescription?.trim() ?? referenceImagePrompt({ id: r.id, kind: r.kind, title: r.title, prompt: refPrompt, sceneIds: [] }, form);
        return {
          id: r.id,
          kind: r.kind,
          title: r.title,
          prompt: refPrompt,
          fullPrompt,
          fullPromptSource: referencePromptSource({ ...r, prompt: refPrompt }, form),
          sceneIds: source.scenes.filter(s => s.referenceIds.includes(r.id)).map(s => s.id),
        };
      }),
      scenes: source.scenes.map((s, i) => {
        const matched = rawScenes.find(t => t.id === s.id)!;
        const base = stripSceneEnglishFields(matched);
        return {
          ...base,
          id: s.id,
          sceneNumber: i + 1,
          title: matched.titleEn?.trim() || base.title || s.title,
          objective: matched.objectiveEn?.trim() || base.objective,
          visualDescription: matched.visualDescriptionEn?.trim() || base.visualDescription,
          shotSize: matched.shotSizeEn?.trim() || base.shotSize,
          cameraMovement: matched.cameraMovementEn?.trim() || base.cameraMovement,
          lighting: matched.lightingEn?.trim() || base.lighting,
          mood: matched.moodEn?.trim() || base.mood,
          action: matched.actionEn?.trim() || base.action || s.action,
          flowPrompt: matched.flowPromptEn?.trim() || base.flowPrompt,
          audioNotes: matched.audioNotesEn?.trim() || base.audioNotes,
          transition: matched.transitionEn?.trim() || base.transition,
          negativePrompt: matched.negativePromptEn?.trim() || base.negativePrompt,
          openingFrame: matched.openingFrameEn?.trim() || base.openingFrame,
          finalFrame: matched.finalFrameEn?.trim() || base.finalFrame,
          sfx: matched.sfxEn?.trim() || base.sfx,
          backgroundMusic: "",
          durationSeconds: s.durationSeconds,
          voiceover: s.dialogue,
          onscreenText: "",
          assetIds: [...s.referenceIds],
          referenceAssets: s.referenceIds.map(id => source.references.find(r => r.id === id)!.title),
          locked: false,
          reviewStatus: "draft",
        };
      }),
    };
    const polishedDirect = polishGeneratedStoryboardCoverage(directBoard);
    return {
      ...polishedDirect,
      bRolls: synthesizeFallbackBRolls(polishedDirect, form),
    };
  }

  let draftBoard: Storyboard = polishGeneratedStoryboardCoverage({
    ...rawBoardBase,
    promptLanguage: "my",
    englishJson: undefined,
    englishSource: undefined,
    pipelineSource: inventorySource(w, form),
    referencePlan: source.references.map(r => ({
      id: r.id,
      kind: r.kind,
      title: r.title,
      prompt: r.description,
      fullPrompt: r.fullPrompt ?? referencePromptMM({ ...r, prompt: r.description }, form),
      fullPromptSource: referencePromptSource({ ...r, prompt: r.description }, form),
      sceneIds: source.scenes.filter(s => s.referenceIds.includes(r.id)).map(s => s.id),
    })),
    scenes: source.scenes.map((s, i) => {
      const matched = rawScenes.find(t => t.id === s.id)!;
      const base = stripSceneEnglishFields(matched);
      return {
        ...base,
        id: s.id,
        sceneNumber: i + 1,
        title: base.title?.trim() || s.title,
        durationSeconds: s.durationSeconds,
        action: s.action,
        voiceover: s.dialogue,
        onscreenText: "",
        backgroundMusic: "",
        assetIds: [...s.referenceIds],
        referenceAssets: s.referenceIds.map(id => source.references.find(r => r.id === id)!.title),
        locked: false,
        reviewStatus: "draft",
      };
    }),
  });
  draftBoard = {
    ...draftBoard,
    bRolls: synthesizeFallbackBRolls(draftBoard, form),
  };

  const hasSceneEnglish = source.scenes.every((s) => {
    const t = rawScenes.find(item => item.id === s.id);
    return Boolean(t?.flowPromptEn?.trim() && t?.titleEn?.trim() && t?.openingFrameEn?.trim() && t?.finalFrameEn?.trim());
  });

  if (hasSceneEnglish) {
    const refEnById = new Map((referenceEn || []).map(item => [item.id, item]));
    const englishRefTitles = new Map<string, string>();
    const englishRefPlan = source.references.map((r) => {
      const refEn = refEnById.get(r.id);
      const validPretranslated = Boolean(r.englishDescription?.trim() && r.englishSource === referenceTranslationSource(r, form));
      const enTitle = r.kind === "character" ? r.title : (refEn?.title?.trim() || r.title);
      englishRefTitles.set(r.id, enTitle);
      const enPrompt = refEn?.prompt?.trim()
        || r.englishSummary?.trim()
        || (validPretranslated ? r.englishDescription!.trim() : r.description);
      return {
        id: r.id,
        kind: r.kind,
        title: enTitle,
        prompt: enPrompt,
        ...(validPretranslated ? { fullPrompt: r.englishDescription!.trim() } : {}),
        sceneIds: source.scenes.filter(s => s.referenceIds.includes(r.id)).map(s => s.id),
      };
    });

    const englishBoardCandidateRaw: Storyboard = polishGeneratedStoryboardCoverage({
      ...draftBoard,
      bRolls: undefined,
      promptLanguage: undefined,
      englishJson: undefined,
      englishSource: undefined,
      projectTitle: projectTitleEn?.trim() || draftBoard.projectTitle,
      logline: loglineEn?.trim() || draftBoard.logline,
      visualBible: visualBibleEn?.trim() || draftBoard.visualBible,
      continuityRules: continuityRulesEn?.length ? continuityRulesEn : draftBoard.continuityRules,
      globalNegativePrompt: globalNegativePromptEn?.trim() || draftBoard.globalNegativePrompt,
      productionNotes: productionNotesEn?.length ? productionNotesEn : draftBoard.productionNotes,
      referencePlan: englishRefPlan,
      scenes: source.scenes.map((s, i) => {
        const matched = rawScenes.find(t => t.id === s.id)!;
        const base = draftBoard.scenes[i];
        return {
          ...base,
          title: matched.titleEn?.trim() || base.title,
          objective: matched.objectiveEn?.trim() || base.objective,
          visualDescription: matched.visualDescriptionEn?.trim() || base.visualDescription,
          shotSize: matched.shotSizeEn?.trim() || base.shotSize,
          cameraMovement: matched.cameraMovementEn?.trim() || base.cameraMovement,
          lighting: matched.lightingEn?.trim() || base.lighting,
          mood: matched.moodEn?.trim() || base.mood,
          action: matched.actionEn?.trim() || base.action,
          flowPrompt: matched.flowPromptEn!.trim(),
          voiceover: s.dialogue,
          onscreenText: "",
          audioNotes: matched.audioNotesEn?.trim() || base.audioNotes,
          transition: matched.transitionEn?.trim() || base.transition,
          negativePrompt: matched.negativePromptEn?.trim() || base.negativePrompt,
          openingFrame: matched.openingFrameEn!.trim(),
          finalFrame: matched.finalFrameEn!.trim(),
          sfx: matched.sfxEn?.trim() || base.sfx,
          backgroundMusic: "",
          referenceAssets: s.referenceIds.map(refId => englishRefTitles.get(refId) ?? source.references.find(r => r.id === refId)!.title),
          fullImagePrompt: undefined,
          fullVideoPrompt: undefined,
          fullPromptSource: undefined,
        };
      }),
    });
    const englishBoardCandidate: Storyboard = {
      ...englishBoardCandidateRaw,
      bRolls: synthesizeFallbackBRolls(englishBoardCandidateRaw, form),
    };

    const validatedEnglish = storyboardSchema.safeParse(englishBoardCandidate);
    if (validatedEnglish.success) {
      draftBoard = {
        ...draftBoard,
        englishJson: JSON.stringify(validatedEnglish.data),
        englishSource: draftSource(draftBoard, form),
      };
    }
  }

  return draftBoard;
}
