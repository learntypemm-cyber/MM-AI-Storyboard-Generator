import { z } from "zod";
import type { ImageAsset, Scene, ShotBreakdown, Storyboard, VideoForm } from "../types";
import { assetHandle } from "./assetStore";
import { flowCompatibilityIssues } from "./flowProduction";
import { incomingContinuityContext, sceneNeighborSummary } from "./sceneContinuity";
import { resolveVisualStyleSummary } from "./visualStyles";

const promptText = z.string().trim().min(1).max(30000);
export const generatedShotSchema = z.object({
  shotNumber: z.number().int().positive(),
  title: promptText,
  purpose: promptText,
  shotSize: promptText,
  cameraMovement: promptText,
  action: promptText,
  durationSeconds: z.number().positive().max(600),
  openingFrame: promptText,
  finalFrame: promptText,
  imagePrompt: promptText,
  flowPrompt: promptText,
  referenceAssets: z.array(z.string().trim().min(1).max(500)).max(20),
  negativePrompt: promptText,
  voiceover: z.string().max(30000),
  audioNotes: promptText,
  sfx: promptText,
  backgroundMusic: z.string().max(30000).optional().default(""),
  titleEn: promptText.optional(),
  purposeEn: promptText.optional(),
  shotSizeEn: promptText.optional(),
  cameraMovementEn: promptText.optional(),
  actionEn: promptText.optional(),
  openingFrameEn: promptText.optional(),
  finalFrameEn: promptText.optional(),
  imagePromptEn: promptText.optional(),
  flowPromptEn: promptText.optional(),
  negativePromptEn: promptText.optional(),
  audioNotesEn: promptText.optional(),
  sfxEn: promptText.optional(),
  backgroundMusicEn: promptText.optional(),
});

export const shotBreakdownOutputSchema = z.object({
  shots: z.array(generatedShotSchema).min(1).max(4),
}).superRefine((value, context) => {
  const numbers = value.shots.map((shot) => shot.shotNumber);
  if (new Set(numbers).size !== numbers.length) {
    context.addIssue({ code: "custom", message: "Shot numbers must be unique." });
  }
});

export function shotReferences(shot: ShotBreakdown, scene: Scene, board: Storyboard, assets: ImageAsset[]) {
  const registry = (board.referencePlan || []).filter(ref => !ref.sceneIds.length || ref.sceneIds.includes(scene.id));
  const names = shot.referenceAssets;
  return registry.filter(ref => {
    const asset = assets.find(item => item.id === ref.id);
    return names.includes(ref.title) || names.includes(ref.id) || Boolean(asset && names.includes(assetHandle(asset)));
  })
    .map(ref => ({ ...ref, asset: assets.find(a => a.id === ref.id) }));
}

// Stable content snapshots avoid invalidating shots for review notes or unrelated assets.
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, canonical(v)]));
  return value;
}
const imageFingerprints = new WeakMap<ImageAsset, string>();
function imageFingerprint(asset: ImageAsset) {
  const cached = imageFingerprints.get(asset);
  if (cached) return cached;
  const data = asset.data;
  let hash = 2166136261;
  for (let i = 0; i < data.length; i++) hash = Math.imul(hash ^ data.charCodeAt(i), 16777619);
  const result = data.length + ":" + (hash >>> 0).toString(16);
  imageFingerprints.set(asset, result);
  return result;
}
export function shotSourceSnapshot(shot: ShotBreakdown, scene: Scene, board: Storyboard, form: VideoForm, assets: ImageAsset[] = []): string {
  const { shots: _shots, locked: _locked, reviewStatus: _status, reviewNotes: _notes, fullPromptSource: _stamp, ...sourceScene } = scene;
  const references = shotReferences(shot, scene, board, assets).map(({ asset, ...ref }) => ({ ...ref, fullPromptSource: undefined,
    image: asset ? { id: asset.id, title: asset.title, handle: assetHandle(asset), prompt: asset.prompt, fingerprint: imageFingerprint(asset) } : null }));
  const position = scene.shots?.findIndex(item => item.id === shot.id) ?? -1;
  const previous = position > 0 ? scene.shots![position - 1] : undefined;
  return JSON.stringify(canonical({ scene: sourceScene, adjacentScenes: sceneNeighborSummary(scene, board), references, incomingState: previous ? { id: previous.id, finalFrame: previous.finalFrame } : null, visualBible: board.visualBible, continuityRules: board.continuityRules,
    negative: board.globalNegativePrompt, settings: { visualStyle: form.visualStyle, visualSubStyle: form.visualSubStyle, customVisualStyle: form.customVisualStyle, lockedVisualBible: form.lockedVisualBible, aspectRatio: form.aspectRatio, flowModel: form.flowModel, generationMode: form.generationMode, clipDuration: form.clipDuration, audioPolicy: form.audioPolicy, textPolicy: form.textPolicy, language: form.language } }));
}
export function shotNeedsReview(shot: ShotBreakdown, scene: Scene, board: Storyboard, form: VideoForm, assets: ImageAsset[] = []): boolean {
  return !shot.sourceSnapshot || shot.sourceSnapshot !== shotSourceSnapshot(shot, scene, board, form, assets);
}
export function shotTranslationSource(shot: ShotBreakdown): string {
  const { englishJson: _json, englishSource: _source, imageApproved: _approved, sourceSnapshot: _snapshot, ...draft } = shot;
  return JSON.stringify(canonical(draft));
}
export function translatedShot(shot: ShotBreakdown): ShotBreakdown | null {
  if (!shot.englishJson || shot.englishSource !== shotTranslationSource(shot)) return null;
  try {
    const parsed = generatedShotSchema.safeParse(JSON.parse(shot.englishJson));
    return parsed.success ? { ...shot, ...parsed.data, id: shot.id, promptLanguage: undefined } : null;
  } catch { return null; }
}
export function validateShotTranslation(raw: unknown, shot: ShotBreakdown): ShotBreakdown {
  const value = generatedShotSchema.parse(raw);
  if (value.shotNumber !== shot.shotNumber || value.durationSeconds !== shot.durationSeconds || value.voiceover !== shot.voiceover || JSON.stringify(value.referenceAssets) !== JSON.stringify(shot.referenceAssets)) throw new Error("Translation changed timing, references or spoken words. Your Burmese draft is preserved.");
  for (const name of shot.referenceAssets) if (shot.flowPrompt.includes(name) && !value.flowPrompt.includes(name)) throw new Error("Translation changed a reference name. Your Burmese draft is preserved.");
  return { ...shot, englishJson: JSON.stringify(value), englishSource: shotTranslationSource(shot) };
}
export function shotTranslationRequest(shot: ShotBreakdown): string {
  return "Translate ALL descriptive fields of this approved Burmese shot into complete English, including imagePrompt, flowPrompt, frames, action, audio directions and negative prompt. Return one shot JSON object with the identical fields. Do not summarize or invent details. Preserve exact English character names, referenceAssets, @handles, shotNumber, durationSeconds, timecodes and every spoken line verbatim in its original language, including voiceover and speech inside flowPrompt.\n" + JSON.stringify(generatedShotSchema.parse(shot));
}

export function shotBreakdownRequest(scene: Scene, board: Storyboard, form: VideoForm, assets: ImageAsset[] = [], count: number | "auto" = "auto"): string {
  const references = (board.referencePlan || [])
    .filter((reference) => !reference.sceneIds.length || reference.sceneIds.includes(scene.id))
    .map((reference) => {
      const asset = assets.find((item) => item.id === reference.id);
      return { id: reference.id, kind: reference.kind, title: reference.title, description: reference.prompt, handle: asset ? assetHandle(asset) : undefined };
    });
  const source = {
    projectTitle: board.projectTitle,
    visualBible: board.visualBible,
    continuityRules: board.continuityRules,
    globalNegativePrompt: board.globalNegativePrompt,
    scene: {
      sceneNumber: scene.sceneNumber, title: scene.title, durationSeconds: scene.durationSeconds,
      objective: scene.objective, visualDescription: scene.visualDescription, shotSize: scene.shotSize,
      cameraMovement: scene.cameraMovement, lighting: scene.lighting, mood: scene.mood, action: scene.action,
      flowPrompt: scene.flowPrompt, voiceover: scene.voiceover, audioNotes: scene.audioNotes,
      openingFrame: scene.openingFrame, finalFrame: scene.finalFrame, referenceAssets: scene.referenceAssets,
      sfx: scene.sfx, backgroundMusic: scene.backgroundMusic, backgroundAngle: scene.backgroundAngle, handoff: scene.handoff,
    },
    availableReferences: references,
    adjacentScenes: sceneNeighborSummary(scene, board),
    settings: {
      visualStyle: form.visualStyle, visualStyleDirective: resolveVisualStyleSummary(form).combinedPromptRule, aspectRatio: form.aspectRatio, language: form.language,
      selectedFlowModel: form.flowModel, generationMode: form.generationMode, clipDurationSeconds: form.clipDuration,
      audioPolicy: form.audioPolicy, textPolicy: form.textPolicy,
    },
  };
  const isBurmeseDraft = board.promptLanguage === "my";
  return [
    "You are a professional film director and Google Flow prompt engineer. Return valid JSON only: {shots:[...]}.",
    "Break the ONE supplied screenplay scene into " + (count === "auto" ? "1 to 4 distinct, chronological, filmable shots. For scenes 5 seconds or longer or beats with dialogue, reaction, emotional turns, or prop interaction, plan 2 to 3 contrasting shots (e.g. wide/medium setup -> OTS/reaction close-up -> detail insert) instead of keeping everything in one locked static shot; reserve 1 continuous shot only for ultra-short beats or flowing tracking choreography" : count + " distinct, chronological, filmable shots") + ". These shot cards are individual clip prompts the user will manually generate in Google Flow and assemble in an external video editor. Do not create images or videos.",
    "Preserve the original scene's story, character identities, wardrobe, props, location, dialogue and outcome. Do not invent characters, plot events, products or locations. Ensure chronological continuity across the shot list AND with adjacentScenes: Shot 1's opening state must bridge cleanly from adjacentScenes.previousScene.finalFrame (matching posture, held props, wardrobe, lighting and position when previousScene.handoff is CONTINUATION), each later shot's opening state must plausibly follow the preceding shot's final state, and the last shot's finalFrame must set up adjacentScenes.nextScene.openingFrame cleanly when present. Describe incoming state in full inside each prompt; never use vague previous-shot references. Vary framing, shot size (wide, medium two-shot, OTS, reaction close-up, macro prop insert) and active camera choreography (slow dolly push-in, gentle orbital arc, lateral track, expressive handheld movement) purposefully from shot to shot so each angle has clear storytelling energy; NEVER leave consecutive shots as passive 'Static' locked-off frames.",
    isBurmeseDraft
      ? "Each shot must stand alone as a complete, detailed Burmese draft that can later be translated into a copy-paste English video prompt. Keep required policy markers exact. Start flowPrompt with exactly 'NO TEXT IN THE IMAGE.'. NEVER include captions, subtitles, or on-screen text anywhere, and NEVER include background music, musical scores, or instrumental tracks (always set backgroundMusic to \"\" and keep audioNotes and sfx strictly realistic ambient sound and spoken dialogue only). Include subject appearance, exact environment, one clear primary action, composition, shot size, camera movement, lighting, mood, temporal movement, and explicit opening and final frames. Never say 'same as the previous shot' or 'as before', and never rely on hidden model memory. Never render camera labels, shot numbers, subtitles, readable UI, grids, reference labels, or watermarks."
      : "Each shot must stand alone as a complete, copy-paste ENGLISH Google Flow prompt. Keep required policy markers exact. Start flowPrompt with exactly 'NO TEXT IN THE IMAGE.'. NEVER include captions, subtitles, or on-screen text anywhere, and NEVER include background music, musical scores, or instrumental tracks (always set backgroundMusic to \"\" and keep audioNotes and sfx strictly realistic ambient sound and spoken dialogue only). Include subject appearance, exact environment, one clear primary action, composition, shot size, camera movement, lighting, mood, temporal movement, and explicit opening and final frames. Never say 'same as the previous shot' or 'as before', and never rely on hidden model memory. Never render camera labels, shot numbers, subtitles, readable UI, grids, reference labels, or watermarks.",
    "Use 2 to 4 contiguous timed action ranges inside each flowPrompt, beginning at 00:00 and ending at 00:" + String(form.clipDuration).padStart(2, "0") + ". These are directions within one continuous setup, not a sequence of cuts; avoid camera resets. No gaps, overlaps or invented action. Time labels must never appear as visible text.",
    "When a provided reference has a handle, repeat that exact canonical @Handle in every applicable imagePrompt and flowPrompt; never invent, rename or alter a provided handle. Keep exact asset titles in referenceAssets. These prompts will be used with the matching reference image attachments.",
    "Also return imagePrompt for a pre-generation still QA gate. It must begin exactly with 'GENERATE THE STORYBOARD IMAGE NOW.' then direct the model to create exactly ONE opening-frame still, not a contact sheet, collage or video. Always include 'NO TEXT IN THE IMAGE.' and strictly forbid captions, subtitles, or on-screen text. Preserve the provided identities, wardrobe, environment, props, lighting, composition, aspect ratio and attached reference images. The still should be reviewed before the user generates the video.",
    "Each shot durationSeconds must equal " + form.clipDuration + " seconds, matching the chosen Flow clip setting. Shots are separate clips; the user will manually trim and assemble them to keep the scene at approximately " + scene.durationSeconds + " seconds. Use aspect ratio " + form.aspectRatio + ". Do not put multiple hard cuts or different camera setups inside one shot prompt.",
    isBurmeseDraft
      ? "IMPORTANT OUTPUT LANGUAGE OVERRIDE: Write ALL base descriptive fields (title, purpose, shotSize, cameraMovement, action, openingFrame, finalFrame, imagePrompt, flowPrompt, negativePrompt, audioNotes, sfx) IN BURMESE IN FULL, not a summary — AND ALSO provide matching copy-ready English versions in the parallel *En fields (titleEn, purposeEn, shotSizeEn, cameraMovementEn, actionEn, openingFrameEn, finalFrameEn, imagePromptEn, flowPromptEn, negativePromptEn, audioNotesEn, sfxEn) in the SAME JSON response so the user does not need a second translation API call. Always set backgroundMusic and backgroundMusicEn to \"\" (no background music, no musical score, no instrumental track). Keep the required English text-policy markers ('GENERATE THE STORYBOARD IMAGE NOW.', 'NO TEXT IN THE IMAGE.'), timecodes, English character names, exact @handles and exact reference titles unchanged in both Burmese and English versions. Preserve spoken dialogue/voiceover verbatim in its original language (never translate spoken lines inside flowPromptEn), distribute it chronologically across shots without omitting, inventing or repeating lines. Only use the supplied reference registry; list only references actually visible in this shot."
      : "IMPORTANT OUTPUT LANGUAGE OVERRIDE: Write ALL descriptive fields directly in crisp, filmable ENGLISH ready for Google Flow (do NOT write Burmese draft prose or redundant *En duplicate fields). Always set backgroundMusic to \"\" (strictly no background music, no musical score, no instrumental track). Keep required markers ('GENERATE THE STORYBOARD IMAGE NOW.', 'NO TEXT IN THE IMAGE.'), timecodes, English character names, exact @handles and exact reference titles exact. Preserve spoken dialogue/voiceover verbatim in its original language (" + form.language + ") and never translate spoken lines inside flowPrompt; distribute it chronologically across shots without omitting, inventing or repeating lines. Only use the supplied reference registry; list only references actually visible in this shot.",
    "Return exactly this structure. shotNumber starts at 1 and increases by one. Return every field:",
    isBurmeseDraft
      ? '{"shots":[{"shotNumber":1,"title":"string","titleEn":"string","purpose":"string","purposeEn":"string","shotSize":"string","shotSizeEn":"string","cameraMovement":"string","cameraMovementEn":"string","action":"string","actionEn":"string","durationSeconds":' + form.clipDuration + ',"openingFrame":"string","openingFrameEn":"string","finalFrame":"string","finalFrameEn":"string","imagePrompt":"GENERATE THE STORYBOARD IMAGE NOW. Create one opening still. NO TEXT IN THE IMAGE. ...","imagePromptEn":"GENERATE THE STORYBOARD IMAGE NOW. Create one opening still. NO TEXT IN THE IMAGE. ...","flowPrompt":"NO TEXT IN THE IMAGE. ...","flowPromptEn":"NO TEXT IN THE IMAGE. ...","referenceAssets":["exact reference title"],"negativePrompt":"string","negativePromptEn":"string","voiceover":"string","audioNotes":"string","audioNotesEn":"string","sfx":"string","sfxEn":"string","backgroundMusic":"","backgroundMusicEn":""}]}'
      : '{"shots":[{"shotNumber":1,"title":"string","purpose":"string","shotSize":"string","cameraMovement":"string","action":"string","durationSeconds":' + form.clipDuration + ',"openingFrame":"string","finalFrame":"string","imagePrompt":"GENERATE THE STORYBOARD IMAGE NOW. Create one opening still. NO TEXT IN THE IMAGE. ...","flowPrompt":"NO TEXT IN THE IMAGE. ...","referenceAssets":["exact reference title"],"negativePrompt":"string","voiceover":"string","audioNotes":"string","sfx":"string","backgroundMusic":""}]}',
    "SOURCE DATA (use only this information):",
    JSON.stringify(source),
  ].join("\n");
}

type GeneratedShot = z.infer<typeof generatedShotSchema>;

export function buildShotsFromGeneratedOutput(
  generatedShots: GeneratedShot[],
  scene: Scene,
  board: Storyboard,
  form: VideoForm,
  assets: ImageAsset[] = [],
  makeId: () => string = () => Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8),
): ShotBreakdown[] {
  const isBurmeseDraft = board.promptLanguage === "my";
  const shots: ShotBreakdown[] = generatedShots.map((rawShot, index) => {
    const {
      titleEn,
      purposeEn,
      shotSizeEn,
      cameraMovementEn,
      actionEn,
      openingFrameEn,
      finalFrameEn,
      imagePromptEn,
      flowPromptEn,
      negativePromptEn,
      audioNotesEn,
      sfxEn,
      backgroundMusicEn,
      ...baseFields
    } = rawShot;

    if (!isBurmeseDraft) {
      return {
        ...baseFields,
        title: titleEn?.trim() || baseFields.title,
        purpose: purposeEn?.trim() || baseFields.purpose,
        shotSize: shotSizeEn?.trim() || baseFields.shotSize,
        cameraMovement: cameraMovementEn?.trim() || baseFields.cameraMovement,
        action: actionEn?.trim() || baseFields.action,
        openingFrame: openingFrameEn?.trim() || baseFields.openingFrame,
        finalFrame: finalFrameEn?.trim() || baseFields.finalFrame,
        imagePrompt: imagePromptEn?.trim() || baseFields.imagePrompt,
        flowPrompt: flowPromptEn?.trim() || baseFields.flowPrompt,
        negativePrompt: negativePromptEn?.trim() || baseFields.negativePrompt,
        audioNotes: audioNotesEn?.trim() || baseFields.audioNotes,
        sfx: sfxEn?.trim() || baseFields.sfx,
        backgroundMusic: "",
        id: makeId(),
        shotNumber: index + 1,
        imageApproved: false,
        promptLanguage: undefined,
        durationSeconds: form.clipDuration,
        referenceAssets: rawShot.referenceAssets,
      };
    }

    let shot: ShotBreakdown = {
      ...baseFields,
      backgroundMusic: "",
      id: makeId(),
      shotNumber: index + 1,
      imageApproved: false,
      promptLanguage: "my",
      durationSeconds: form.clipDuration,
      referenceAssets: rawShot.referenceAssets,
    };

    if (flowPromptEn?.trim() && imagePromptEn?.trim() && titleEn?.trim() && openingFrameEn?.trim() && finalFrameEn?.trim()) {
      const englishCandidate = {
        shotNumber: shot.shotNumber,
        title: titleEn.trim(),
        purpose: purposeEn?.trim() || shot.purpose,
        shotSize: shotSizeEn?.trim() || shot.shotSize,
        cameraMovement: cameraMovementEn?.trim() || shot.cameraMovement,
        action: actionEn?.trim() || shot.action,
        durationSeconds: shot.durationSeconds,
        openingFrame: openingFrameEn.trim(),
        finalFrame: finalFrameEn.trim(),
        imagePrompt: imagePromptEn.trim(),
        flowPrompt: flowPromptEn.trim(),
        referenceAssets: shot.referenceAssets,
        negativePrompt: negativePromptEn?.trim() || shot.negativePrompt,
        voiceover: shot.voiceover,
        audioNotes: audioNotesEn?.trim() || shot.audioNotes,
        sfx: sfxEn?.trim() || shot.sfx,
        backgroundMusic: "",
      };
      try {
        shot = validateShotTranslation(englishCandidate, shot);
      } catch {
        // Leave English snapshot unset if returned *En omitted required references.
      }
    }

    return shot;
  });

  const withSnapshots = { ...scene, shots };
  for (const shot of shots) {
    shot.sourceSnapshot = shotSourceSnapshot(shot, withSnapshots, board, form, assets);
  }
  return shots;
}

export function shotImagePromptText(shot: ShotBreakdown, scene: Scene, board: Storyboard, form: VideoForm, assets: ImageAsset[] = []): string {
  if (shot.imagePrompt?.trim()) return shot.imagePrompt;
  const references = shotReferences(shot, scene, board, assets)
    .map((reference) => (reference.asset ? assetHandle(reference.asset) + " - " : "") + reference.kind + " " + reference.title + ": " + reference.prompt);
  const position = scene.shots?.findIndex((item) => item.id === shot.id) ?? -1;
  const previousShot = position > 0 ? scene.shots?.[position - 1] : undefined;
  const incomingBridge = previousShot?.finalFrame.trim()
    ? "Continuity from Shot " + previousShot.shotNumber + " final state: " + previousShot.finalFrame.trim()
    : incomingContinuityContext(scene, board, "en");
  return [
    "GENERATE THE STORYBOARD IMAGE NOW.",
    "Create exactly ONE finished still image for the opening frame of Scene " + scene.sceneNumber + ", Shot " + shot.shotNumber + ". Do not create a contact sheet, collage, grid, storyboard layout or video.",
    "NO TEXT IN THE IMAGE. No captions, labels, watermarks, panel borders or generated typography.",
    "Shot title: " + shot.title,
    "Purpose: " + shot.purpose,
    "Opening frame: " + shot.openingFrame,
    incomingBridge ? "Incoming continuity: " + incomingBridge : "",
    "Subject action/state: " + shot.action,
    "Composition: " + shot.shotSize + ". Camera: " + shot.cameraMovement,
    "Project visual bible: " + board.visualBible,
    "Scene environment: " + scene.visualDescription,
    "Visual style: " + resolveVisualStyleSummary(form).englishPromptStyle + ". Aspect ratio: " + form.aspectRatio,
    "Approved reference descriptions (use attached images to preserve identity and design):\n" + references.join("\n"),
    "Avoid: " + [board.globalNegativePrompt, shot.negativePrompt, "extra people, duplicate subjects, text, logos, contact sheets, split panels"].filter(Boolean).join("; "),
  ].filter(Boolean).join("\n\n");
}

export function validateShotPrompt(shot: ShotBreakdown, form: VideoForm, board: Storyboard, scene: Scene, assets: ImageAsset[] = []): string[] {
  const prompt = (shot.flowPrompt || "").trim();
  const firstLine = prompt.split(/\r?\n/).map((line) => line.trim()).find(Boolean) || "";
  const words = prompt.split(/\s+/).filter(Boolean).length;
  const ranges = prompt.match(/\b\d{2}:\d{2}\s*[-–]\s*\d{2}:\d{2}\b/g) || [];
  const endTime = String(Math.floor(form.clipDuration / 60)).padStart(2, "0") + ":" + String(Math.floor(form.clipDuration % 60)).padStart(2, "0");
  const imagePrompt = shotImagePromptText(shot, scene, board, form, assets).trim();
  const issues: string[] = [];
  if (!/^NO TEXT IN THE IMAGE\./i.test(firstLine) && !/^INTENTIONAL TEXT IN THE IMAGE:\s*\S/i.test(firstLine)) issues.push("Add a text policy on the first line.");
  if (shot.promptLanguage !== "my" && words < 80) issues.push("Video prompt is short; add subject, action, camera, lighting and continuity details.");
  if (!/opening frame|first frame|အဖွင့်|အစပုံ/i.test(prompt)) issues.push("Opening-frame direction is missing.");
  if (!/final frame|last frame|အဆုံး|နောက်ဆုံး/i.test(prompt)) issues.push("Final-frame direction is missing.");
  if (ranges.length < 2 || !/00:00\s*[-–]/.test(prompt) || !ranges.some((range) => range.endsWith(endTime))) issues.push("Use contiguous time-coded action ranges from 00:00 through " + endTime + ".");
  let previousEnd = 0;
  for (const range of ranges) {
    const [start, end] = range.split(/\s*[-–]\s*/).map(time => { const [m, s] = time.split(":").map(Number); return s < 60 ? m * 60 + s : NaN; });
    if (start !== previousEnd || !Number.isFinite(end) || end <= start || end > shot.durationSeconds) { issues.push("Timing has a gap, overlap or invalid range. Keep action ranges continuous and ordered."); break; }
    previousEnd = end;
  }
  if (/as before|same as (?:the )?previous|same person as|continue from previous shot/i.test(prompt)) issues.push("Replace vague previous-shot references with explicit details and attached references.");
  if (/(?:#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})\b|\b\d{3,4}\s?K\b)/i.test(prompt)) issues.push("Replace hex colours and Kelvin values with plain visual descriptions.");
  if (prompt.includes("—")) issues.push("Replace em dashes with a full stop, comma or regular hyphen.");
  const promptHandles = prompt.match(/@[A-Za-z0-9_-]+/g) || [];
  if (promptHandles.some((handle) => !/^@[A-Z][A-Za-z0-9]*$/.test(handle))) issues.push("Use canonical @PascalCase reference handles without spaces or hyphens.");
  if (!shot.title.trim() || !shot.action.trim()) issues.push("Shot title and action are required.");
  if (!/^GENERATE THE STORYBOARD IMAGE NOW\./i.test(imagePrompt)) issues.push("Opening still prompt must start with GENERATE THE STORYBOARD IMAGE NOW.");
  const linkedReferences = shotReferences(shot, scene, board, assets);
  for (const name of shot.referenceAssets) if (!linkedReferences.some(ref => ref.title === name || ref.id === name || (ref.asset && assetHandle(ref.asset) === name))) issues.push("Unknown reference: " + name + ". Choose a reference from this scene's registry.");
  const requiredHandles = linkedReferences
    .map((reference) => reference.asset)
    .filter((asset): asset is ImageAsset => Boolean(asset))
    .map(assetHandle);
  for (const handle of requiredHandles) {
    if (!prompt.includes(handle)) issues.push("Video prompt should include the attached reference handle " + handle + ".");
    if (!imagePrompt.includes(handle)) issues.push("Opening still prompt should include the attached reference handle " + handle + ".");
  }
  issues.push(...flowCompatibilityIssues(form));
  if (shot.durationSeconds !== form.clipDuration) issues.push("Duration differs from the selected Flow clip length (" + form.clipDuration + "s). Check the active model's supported duration.");
  return issues;
}

export function shotPromptText(shot: ShotBreakdown, scene: Scene, board?: Storyboard, form?: VideoForm, assets: ImageAsset[] = []): string {
  const stale = board && form && shotNeedsReview(shot, scene, board, form, assets);
  const english = translatedShot(shot);
  const active = english || shot;
  const hasBilingual = Boolean(english && shot.promptLanguage === "my");
  const stillPrompt = board && form ? shotImagePromptText(active, scene, board, form, assets) : (active.imagePrompt || "GENERATE THE STORYBOARD IMAGE NOW. Create one opening still. NO TEXT IN THE IMAGE.");
  const burmeseStillPrompt = board && form ? shotImagePromptText(shot, scene, board, form, assets) : (shot.imagePrompt || "");
  return [
    "SCENE " + String(scene.sceneNumber).padStart(2, "0") + " - " + scene.title,
    "SHOT " + String(active.shotNumber).padStart(2, "0") + " - " + active.title,
    "Prompt language: " + (active.promptLanguage === "my" ? "BURMESE DRAFT - English translation not prepared" : "ENGLISH"),
    "Source review: " + (stale ? "REVIEW REQUIRED - source changed or legacy source is unknown" : "Current"),
    "Purpose: " + active.purpose,
    "Duration: " + active.durationSeconds + " seconds",
    "Shot size: " + active.shotSize,
    "Camera: " + active.cameraMovement,
    "Opening frame: " + active.openingFrame,
    "Final frame: " + active.finalFrame,
    "OPENING STILL PROMPT",
    stillPrompt,
    "Still review status: " + (active.imageApproved && !stale ? "APPROVED" : "NOT APPROVED - review the opening still in Google Flow before using the video prompt."),
    "References: " + (active.referenceAssets.join("; ") || "Use the approved scene reference list."),
    "Attach the matching reference images manually in Flow. A name or @handle alone does not upload or bind an image.",
    "GOOGLE FLOW VIDEO PROMPT",
    active.flowPrompt,
    "Negative prompt: " + active.negativePrompt,
    "Voiceover: " + active.voiceover,
    "Audio: " + active.audioNotes,
    "SFX: " + active.sfx,
    "Background music: None (strictly no background music, musical score, or instrumental track)",
    ...(hasBilingual ? [
      "--- BURMESE DRAFT / မြန်မာမူကြမ်း ---",
      "Shot title (Myanmar): " + shot.title,
      "OPENING STILL PROMPT (MYANMAR)",
      burmeseStillPrompt,
      "GOOGLE FLOW VIDEO PROMPT (MYANMAR)",
      shot.flowPrompt,
    ] : []),
  ].join("\n\n");
}

export function sceneShotsText(scene: Scene, board?: Storyboard, form?: VideoForm, assets: ImageAsset[] = []): string {
  const shots = scene.shots || [];
  if (!shots.length) return "Scene " + scene.sceneNumber + " - " + scene.title + "\nNo shot breakdown has been generated yet.";
  return shots.map((shot) => shotPromptText(shot, scene, board, form, assets)).join("\n\n----------------------------------------\n\n");
}

export function shotPackageText(board: Storyboard, form?: VideoForm, assets: ImageAsset[] = []): string {
  return [
    "MULTI-SHOT GOOGLE FLOW PROMPT PACKAGE",
    "Each shot is an independent prompt for manual generation in Google Flow. Review and approve its opening still first. Then generate video manually and assemble/trim clips in your video editor. Confirm the active Flow model settings.",
    "Project: " + board.projectTitle,
    "Story: " + board.logline,
    ...(board.scenes.filter((scene) => scene.shots?.length).map((scene) => sceneShotsText(scene, board, form, assets))),
  ].join("\n\n========================================\n\n");
}
