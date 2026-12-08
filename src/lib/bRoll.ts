import { z } from "zod";
import type { BRollCategory, BRollClip, Storyboard, VideoForm } from "../types";
import { draftSource, translatedBoard } from "./draftTranslation";
import { FLOW_SUPPORTED_DURATIONS } from "./flowProduction";
import { resolveVisualStyleSummary } from "./visualStyles";

const text = z.string().trim().min(1).max(30_000);
const optionalText = z.string().max(30_000).default("");

export const bRollItemOutputSchema = z.object({
  targetSceneNumber: z.number().int().positive().nullable().optional().default(null),
  category: z.enum(["insert", "atmosphere", "action", "transition", "reaction"]).default("insert"),
  title: text,
  purpose: text,
  durationSeconds: z.number().positive().max(600).optional(),
  shotSize: text,
  cameraMovement: text,
  lighting: text,
  mood: text,
  openingFrame: text,
  flowPrompt: text,
  imagePrompt: optionalText,
  sfx: optionalText,
  negativePrompt: optionalText,
  referenceIds: z.array(z.string().trim().min(1).max(200)).max(12).optional().default([]),
  preparationMode: z.enum(["text-to-video", "image-to-video"]).optional(),
  titleEn: z.string().max(30_000).optional(),
  purposeEn: z.string().max(30_000).optional(),
  shotSizeEn: z.string().max(30_000).optional(),
  cameraMovementEn: z.string().max(30_000).optional(),
  lightingEn: z.string().max(30_000).optional(),
  moodEn: z.string().max(30_000).optional(),
  openingFrameEn: z.string().max(30_000).optional(),
  flowPromptEn: z.string().max(30_000).optional(),
  imagePromptEn: z.string().max(30_000).optional(),
  sfxEn: z.string().max(30_000).optional(),
  negativePromptEn: z.string().max(30_000).optional(),
});

export const bRollOutputSchema = z.object({
  bRolls: z.array(bRollItemOutputSchema).min(1).max(24),
});

export function bRollCode(bRoll: Pick<BRollClip, "bRollNumber">): string {
  return "BR" + String(bRoll.bRollNumber).padStart(2, "0");
}

export function defaultBRollDuration(form: Pick<VideoForm, "flowModel" | "clipDuration">): number {
  const supported = FLOW_SUPPORTED_DURATIONS[form.flowModel] ?? [4, 6, 8];
  if (supported.includes(4)) return 4;
  if (supported.includes(form.clipDuration)) return form.clipDuration;
  return supported[0] ?? 4;
}

export function bRollRecommendedCount(board: Storyboard): number {
  const sceneCount = Math.max(1, board.scenes.length);
  return Math.max(2, Math.min(10, Math.ceil(sceneCount * 0.75)));
}

export function bRollRequest(board: Storyboard, form: VideoForm, requestedCount?: number): string {
  const count = requestedCount ?? bRollRecommendedCount(board);
  const clipLength = defaultBRollDuration(form);
  const isBurmese = board.promptLanguage === "my";
  const references = (board.referencePlan || []).map((ref) => ({
    id: ref.id,
    kind: ref.kind,
    title: ref.title,
    description: ref.prompt,
  }));
  const scenes = board.scenes.map((scene) => ({
    sceneNumber: scene.sceneNumber,
    title: scene.title,
    durationSeconds: scene.durationSeconds,
    objective: scene.objective,
    visualDescription: scene.visualDescription,
    action: scene.action,
    lighting: scene.lighting,
    mood: scene.mood,
    voiceover: scene.voiceover,
    referenceAssets: scene.referenceAssets,
  }));

  return [
    "You are an experienced film director and editor planning high-value B-ROLL CUTAWAY CLIPS to elevate the main storyboard.",
    isBurmese
      ? "Return valid JSON only: {\"bRolls\":[{targetSceneNumber,category,title,purpose,durationSeconds,shotSize,cameraMovement,lighting,mood,openingFrame,flowPrompt,imagePrompt,sfx,negativePrompt,referenceIds,preparationMode,titleEn,purposeEn,shotSizeEn,cameraMovementEn,lightingEn,moodEn,openingFrameEn,flowPromptEn,imagePromptEn,sfxEn,negativePromptEn}]}."
      : "Return valid JSON only: {\"bRolls\":[{targetSceneNumber,category,title,purpose,durationSeconds,shotSize,cameraMovement,lighting,mood,openingFrame,flowPrompt,imagePrompt,sfx,negativePrompt,referenceIds,preparationMode}]}.",
    "",
    "WHAT GOOD B-ROLL DOES:",
    "- Plan approximately " + count + " distinct B-roll cutaway clips anchored to specific main scenes (set targetSceneNumber to 1..N, or null for general atmosphere).",
    "- Use a balanced mix of director categories: 'insert' (close-up hands, object, product, texture detail), 'atmosphere' (location mood, light, environmental rhythm), 'action' (supplemental cutaway motion), 'transition' (visual bridge between scenes), and 'reaction' (silent emotional beat).",
    "- NEVER repeat or duplicate the main A-roll scene verbatim. Create true supplemental cutaway coverage (macro details, over-the-shoulder angles, environmental textures, symbolic props) that cuts cleanly over voiceover/dialogue or covers edits.",
    "- ZERO DIALOGUE, ZERO ON-SCREEN TEXT & ZERO BACKGROUND MUSIC: B-roll plays under narration/dialogue or natural SFX, so never ask characters to speak on camera, NEVER include captions, subtitles, or on-screen text anywhere, and NEVER include background music, musical score, or instrumental tracks (realistic ambient SFX / foley only).",
    "- Preserve strict continuity with the project's Visual Bible, lighting direction, wardrobe, props, and approved references. Attach 0 to 3 matching referenceIds ONLY when those subjects/locations/props appear in the B-roll.",
    "- Clip length & ratio: set durationSeconds to " + clipLength + " seconds (matching " + form.flowModel + " support) and compose specifically for " + form.aspectRatio + " (" + form.platform + "). Explicitly state " + form.aspectRatio + " framing in flowPrompt and imagePrompt.",
    "- For EVERY flowPrompt: start the first line with 'NO TEXT IN THE IMAGE.', use 1-2 contiguous timed beats from 00:00 to 00:" + String(clipLength).padStart(2, "0") + " with clear camera framing, lens/focus feel, smooth movement, lighting, and explicit Opening frame and Final frame state. No literal 'Shot 1'/'B-roll 1' text on screen, and no music or soundtrack.",
    "- Also write imagePrompt beginning with 'GENERATE ONE FINISHED B-ROLL STILL IMAGE NOW. NO TEXT IN THE IMAGE.' describing the opening frame for optional image-to-video preparation. Set preparationMode to 'image-to-video' when referenceIds are attached, or 'text-to-video' for pure atmospheric inserts without locked character/location sheets.",
    isBurmese
      ? "- OUTPUT LANGUAGE: Write ALL base descriptive fields (title, purpose, shotSize, cameraMovement, lighting, mood, openingFrame, flowPrompt, imagePrompt, sfx, negativePrompt) IN NATURAL BURMESE for user review — AND ALSO include matching crisp, filmable English equivalents in parallel *En fields (titleEn, purposeEn, shotSizeEn, cameraMovementEn, lightingEn, moodEn, openingFrameEn, flowPromptEn, imagePromptEn, sfxEn, negativePromptEn) in the SAME JSON response so no second translation API call is needed. Keep 'NO TEXT IN THE IMAGE.', 'GENERATE ONE FINISHED B-ROLL STILL IMAGE NOW. NO TEXT IN THE IMAGE.', timestamps (00:00-00:04), enum keys, and English character names exact."
      : "- OUTPUT LANGUAGE: Write ALL descriptive fields in crisp, filmable ENGLISH for Google Flow.",
    "",
    "PROJECT:",
    JSON.stringify({
      projectTitle: board.projectTitle || form.topic,
      logline: board.logline,
      visualBible: board.visualBible,
      continuityRules: board.continuityRules,
      globalNegativePrompt: board.globalNegativePrompt,
      visualStyle: form.visualStyle,
      visualStyleDirective: resolveVisualStyleSummary(form).combinedPromptRule,
      aspectRatio: form.aspectRatio,
      flowModel: form.flowModel,
      textPolicy: form.textPolicy,
      references,
      scenes,
    }),
  ].join("\n");
}

const makeId = () => Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);

export function normalizeGeneratedBRolls(
  raw: unknown,
  board: Storyboard,
  form: VideoForm,
  preservedLocked: BRollClip[] = [],
): BRollClip[] {
  const parsed = bRollOutputSchema.parse(raw);
  const supported = FLOW_SUPPORTED_DURATIONS[form.flowModel] ?? [4, 6, 8];
  const fallbackDuration = defaultBRollDuration(form);
  const validSceneNumbers = new Set(board.scenes.map((scene) => scene.sceneNumber));
  const refById = new Map((board.referencePlan || []).map((ref) => [ref.id, ref]));

  const generated: BRollClip[] = parsed.bRolls.map((item) => {
    const uniqueRefIds = Array.from(new Set(item.referenceIds.filter((id) => refById.has(id)))).slice(0, 3);
    const referenceAssets = uniqueRefIds.map((id) => refById.get(id)!.title);
    const targetSceneNumber = item.targetSceneNumber && validSceneNumbers.has(item.targetSceneNumber)
      ? item.targetSceneNumber
      : null;
    const durationSeconds = item.durationSeconds && supported.includes(item.durationSeconds)
      ? item.durationSeconds
      : fallbackDuration;
    const rawPrompt = item.flowPrompt.trim();
    const flowPrompt = /^(NO TEXT IN THE IMAGE\.|NO VISIBLE TEXT\.)/i.test(rawPrompt)
      ? rawPrompt
      : "NO TEXT IN THE IMAGE.\n" + rawPrompt;
    const rawImage = item.imagePrompt.trim();
    const fallbackImagePrompt = "GENERATE ONE FINISHED B-ROLL STILL IMAGE NOW. NO TEXT IN THE IMAGE.\n" +
      item.openingFrame + "\n" + item.shotSize + " · " + item.lighting + " · " + resolveVisualStyleSummary(form).englishPromptStyle + " · " + form.aspectRatio;
    const imagePrompt = rawImage
      ? (/^GENERATE\b/i.test(rawImage) ? rawImage : "GENERATE ONE FINISHED B-ROLL STILL IMAGE NOW. NO TEXT IN THE IMAGE.\n" + rawImage)
      : fallbackImagePrompt;

    return {
      id: makeId(),
      bRollNumber: 1,
      targetSceneNumber,
      category: item.category,
      title: item.title.trim(),
      purpose: item.purpose.trim(),
      durationSeconds,
      shotSize: item.shotSize.trim(),
      cameraMovement: item.cameraMovement.trim(),
      lighting: item.lighting.trim(),
      mood: item.mood.trim(),
      openingFrame: item.openingFrame.trim(),
      flowPrompt,
      imagePrompt,
      sfx: item.sfx.trim() || (board.promptLanguage === "my" ? "သဘာဝပတ်ဝန်းကျင်အသံ" : "Subtle natural room tone and prop foley"),
      negativePrompt: item.negativePrompt.trim() || board.globalNegativePrompt,
      referenceIds: uniqueRefIds,
      referenceAssets,
      preparationMode: item.preparationMode || (uniqueRefIds.length ? "image-to-video" : "text-to-video"),
      locked: false,
    };
  });

  const combined = [...preservedLocked, ...generated];
  return combined.map((clip, index) => ({ ...clip, bRollNumber: index + 1 }));
}

export function applyGeneratedBRollsToBoard(
  raw: unknown,
  board: Storyboard,
  form: VideoForm,
  preservedLocked: BRollClip[] = [],
): Storyboard {
  const nextBRolls = normalizeGeneratedBRolls(raw, board, form, preservedLocked);
  const currentEnglish = board.promptLanguage === "my" ? translatedBoard(board, form) : null;
  if (!currentEnglish) {
    return { ...board, bRolls: nextBRolls };
  }

  const parsed = bRollOutputSchema.parse(raw);
  const generatedClips = nextBRolls.slice(preservedLocked.length);
  const hasEnglish = parsed.bRolls.length === generatedClips.length
    && parsed.bRolls.every((item) => Boolean(item.flowPromptEn?.trim() && item.titleEn?.trim()));

  if (!hasEnglish) {
    return { ...board, bRolls: nextBRolls };
  }

  const existingEnglishById = new Map((currentEnglish.bRolls || []).map((clip) => [clip.id, clip]));
  const refTitleByIdEn = new Map((currentEnglish.referencePlan || []).map((ref) => [ref.id, ref.title]));
  const nextEnglishBRolls: BRollClip[] = nextBRolls.map((clip, index) => {
    if (index < preservedLocked.length) {
      const existingEn = existingEnglishById.get(clip.id);
      return existingEn
        ? { ...existingEn, bRollNumber: clip.bRollNumber, targetSceneNumber: clip.targetSceneNumber, locked: clip.locked }
        : clip;
    }
    const item = parsed.bRolls[index - preservedLocked.length]!;
    const rawEnFlow = item.flowPromptEn!.trim();
    const flowPrompt = /^(NO TEXT IN THE IMAGE\.|NO VISIBLE TEXT\.)/i.test(rawEnFlow)
      ? rawEnFlow
      : "NO TEXT IN THE IMAGE.\n" + rawEnFlow;
    const rawEnImage = (item.imagePromptEn || "").trim();
    const openingFrame = item.openingFrameEn?.trim() || clip.openingFrame;
    const shotSize = item.shotSizeEn?.trim() || clip.shotSize;
    const lighting = item.lightingEn?.trim() || clip.lighting;
    const mood = item.moodEn?.trim() || clip.mood;
    const fallbackImagePrompt = "GENERATE ONE FINISHED B-ROLL STILL IMAGE NOW. NO TEXT IN THE IMAGE.\n" +
      openingFrame + "\n" + shotSize + " · " + lighting + " · " + form.visualStyle + " · " + form.aspectRatio;
    const imagePrompt = rawEnImage
      ? (/^GENERATE\b/i.test(rawEnImage) ? rawEnImage : "GENERATE ONE FINISHED B-ROLL STILL IMAGE NOW. NO TEXT IN THE IMAGE.\n" + rawEnImage)
      : fallbackImagePrompt;
    return {
      ...clip,
      title: item.titleEn!.trim(),
      purpose: item.purposeEn?.trim() || clip.purpose,
      shotSize,
      cameraMovement: item.cameraMovementEn?.trim() || clip.cameraMovement,
      lighting,
      mood,
      openingFrame,
      flowPrompt,
      imagePrompt,
      sfx: item.sfxEn?.trim() || clip.sfx,
      negativePrompt: item.negativePromptEn?.trim() || currentEnglish.globalNegativePrompt || clip.negativePrompt,
      referenceAssets: clip.referenceIds.map((id) => refTitleByIdEn.get(id) || clip.referenceAssets[clip.referenceIds.indexOf(id)] || "").filter(Boolean),
    };
  });

  const updatedEnglishBoard: Storyboard = {
    ...currentEnglish,
    bRolls: nextEnglishBRolls,
  };
  const updatedBoardBase: Storyboard = {
    ...board,
    bRolls: nextBRolls,
    englishJson: undefined,
    englishSource: undefined,
  };
  return {
    ...updatedBoardBase,
    englishJson: JSON.stringify(updatedEnglishBoard),
    englishSource: draftSource(updatedBoardBase, form),
  };
}

export function createBlankBRoll(board: Storyboard, form: VideoForm, targetSceneNumber: number | null = board.scenes[0]?.sceneNumber ?? null): BRollClip {
  const existing = board.bRolls || [];
  const durationSeconds = defaultBRollDuration(form);
  const my = board.promptLanguage === "my";
  return {
    id: makeId(),
    bRollNumber: existing.length + 1,
    targetSceneNumber,
    category: "insert",
    title: my ? "B-Roll အသစ်" : "New B-roll cutaway",
    purpose: my ? "Voiceover အောက်တွင် ဖြတ်ထည့်ရန် insert shot" : "Supplemental cutaway insert over dialogue/voiceover",
    durationSeconds,
    shotSize: my ? "Close-up detail" : "Close-up insert",
    cameraMovement: my ? "Slow subtle push-in" : "Slow subtle push-in",
    lighting: board.scenes.find((s) => s.sceneNumber === targetSceneNumber)?.lighting || (my ? "နွေးထွေးသော သဘာဝအလင်း" : "Natural warm directional light"),
    mood: board.scenes.find((s) => s.sceneNumber === targetSceneNumber)?.mood || (my ? "တည်ငြိမ်နွေးထွေး" : "Calm and focused"),
    openingFrame: "",
    flowPrompt: "NO TEXT IN THE IMAGE.\n00:00–00:" + String(durationSeconds).padStart(2, "0") + "\n",
    imagePrompt: "GENERATE ONE FINISHED B-ROLL STILL IMAGE NOW. NO TEXT IN THE IMAGE.\n",
    sfx: my ? "သဘာဝပတ်ဝန်းကျင်အသံ" : "Subtle ambient sound",
    negativePrompt: board.globalNegativePrompt,
    referenceIds: [],
    referenceAssets: [],
    preparationMode: "text-to-video",
    locked: false,
  };
}

export function bRollImagePrompt(bRoll: BRollClip, board: Storyboard, form: VideoForm): string {
  const refs = (board.referencePlan || [])
    .filter((ref) => bRoll.referenceIds.includes(ref.id))
    .map((ref) => `${ref.title}: ${ref.prompt}`)
    .join("\n");
  const base = bRoll.imagePrompt.trim() || [
    "GENERATE ONE FINISHED B-ROLL STILL IMAGE NOW. NO TEXT IN THE IMAGE.",
    bRoll.openingFrame || bRoll.title,
    `${bRoll.shotSize}. ${bRoll.lighting}. ${bRoll.mood}. ${form.visualStyle}. Aspect ratio: ${form.aspectRatio}.`,
  ].join("\n\n");
  const extras = [
    board.visualBible ? `Visual bible: ${board.visualBible}` : "",
    refs ? `Reference guides:\n${refs}` : "",
    bRoll.negativePrompt ? `Avoid: ${bRoll.negativePrompt}` : "",
  ].filter(Boolean);
  return extras.length ? `${base}\n\n${extras.join("\n\n")}` : base;
}

export function bRollVideoPrompt(
  bRoll: BRollClip,
  board: Storyboard,
  form?: Pick<VideoForm, "aspectRatio" | "platform">,
): string {
  const refs = (board.referencePlan || [])
    .filter((ref) => bRoll.referenceIds.includes(ref.id))
    .map((ref) => `${ref.title}: ${ref.prompt}`)
    .join("\n");
  const core = bRoll.flowPrompt.trim();
  const topGuard = /^STRICTLY NO SUBTITLES/i.test(core)
    ? ""
    : "STRICTLY NO SUBTITLES, NO CAPTIONS, NO ON-SCREEN TEXT, NO WATERMARKS. STRICTLY NO BACKGROUND MUSIC, NO MUSICAL SCORE, NO INSTRUMENTAL TRACK. Clean full-bleed footage with natural ambient SFX only.";
  const ratioLine = form?.aspectRatio
    ? `ASPECT RATIO: ${form.aspectRatio}${form.platform ? ` (${form.platform})` : ""}`
    : "";
  const avoidParts = [bRoll.negativePrompt?.trim(), "subtitles, burned-in captions, on-screen text, text overlays, watermarks, background music, musical score, instrumental soundtrack, BGM"].filter(Boolean);
  const lines = [
    topGuard,
    core,
    ratioLine,
    bRoll.cameraMovement ? `CAMERA: ${bRoll.shotSize} · ${bRoll.cameraMovement}` : "",
    bRoll.lighting ? `LIGHT / MOOD: ${bRoll.lighting} · ${bRoll.mood}` : "",
    refs ? `REFERENCES:\n${refs}` : "",
    bRoll.sfx ? `SFX: ${bRoll.sfx}` : "",
    "AUDIO: Natural ambient SFX only — strictly NO background music, NO musical score, NO instrumental track.",
    `AVOID: ${avoidParts.join("; ")}`,
  ].filter(Boolean);
  return lines.join("\n\n");
}

export function bRollCategoryLabel(category: BRollCategory, lang: "en" | "my"): string {
  const labels: Record<BRollCategory, { en: string; my: string }> = {
    insert: { en: "Detail Insert", my: "အသေးစိတ် Insert" },
    atmosphere: { en: "Atmosphere", my: "ပတ်ဝန်းကျင်/အငွေ့အသက်" },
    action: { en: "Cutaway Action", my: "လှုပ်ရှားမှု Cutaway" },
    transition: { en: "Visual Bridge", my: "အကူးအပြောင်း Bridge" },
    reaction: { en: "Reaction Beat", my: "တုံ့ပြန်မှု Reaction" },
  };
  return labels[category][lang];
}

const FALLBACK_CATEGORIES: BRollCategory[] = ["insert", "atmosphere", "action", "reaction", "transition"];

function selectSceneIndicesForBRoll(sceneCount: number, targetCount: number): number[] {
  if (sceneCount <= 0 || targetCount <= 0) return [];
  const chosen: number[] = [];
  for (let i = 0; i < targetCount; i++) {
    const idx = sceneCount === 1
      ? 0
      : Math.min(sceneCount - 1, Math.round((i * (sceneCount - 1)) / Math.max(1, targetCount - 1)));
    chosen.push(idx);
  }
  return chosen;
}

function summarizeMoment(value: string, fallback: string): string {
  const trimmed = value.replace(/\s+/g, " ").trim();
  if (!trimmed) return fallback;
  return trimmed.length > 160 ? trimmed.slice(0, 157).trimEnd() + "..." : trimmed;
}

export function synthesizeFallbackBRolls(board: Storyboard, form: VideoForm): BRollClip[] {
  if (board.bRolls?.length) return board.bRolls;
  if (!board.scenes.length) return [];

  const my = board.promptLanguage === "my";
  const count = bRollRecommendedCount(board);
  const clipLength = defaultBRollDuration(form);
  const padSec = String(clipLength).padStart(2, "0");
  const allRefs = board.referencePlan || [];
  const propRefs = allRefs.filter((ref) => ref.kind === "prop");
  const bgRefs = allRefs.filter((ref) => ref.kind === "background");
  const sceneIndices = selectSceneIndicesForBRoll(board.scenes.length, count);

  const cameraMoves: Record<BRollCategory, { en: string; my: string; shotEn: string; shotMy: string }> = {
    insert: {
      en: "Slow macro dolly push-in with shallow depth of field",
      my: "အနီးကပ် Macro Dolly ဖြင့် ညင်သာစွာ တိုးဝင်ရိုက်ကူးမှု",
      shotEn: "Macro close-up insert",
      shotMy: "Macro အနီးကပ် Insert ရိုက်ကွက်",
    },
    atmosphere: {
      en: "Gentle lateral glide across ambient light and foreground texture",
      my: "အလင်းနှင့် ပတ်ဝန်းကျင်အငွေ့အသက်ကို ဘေးတိုက်ညင်သာစွာ ရွေ့ရိုက်ကူးမှု",
      shotEn: "Atmospheric medium-wide cutaway",
      shotMy: "ပတ်ဝန်းကျင်အငွေ့အသက် Medium-Wide ရိုက်ကွက်",
    },
    action: {
      en: "Smooth over-the-shoulder micro-tracking follow",
      my: "လှုပ်ရှားမှုအတိုင်း OTS ထောင့်မှ ညင်သာစွာ လိုက်ရိုက်ကူးမှု",
      shotEn: "Close-up action cutaway",
      shotMy: "လှုပ်ရှားမှု အနီးကပ် Cutaway ရိုက်ကွက်",
    },
    reaction: {
      en: "Subtle eye-level dolly-in focusing on expression and posture",
      my: "အမူအရာနှင့် ခံစားချက်ဆီ ညင်သာစွာ Dolly တိုးဝင်ရိုက်ကူးမှု",
      shotEn: "Tight medium reaction cutaway",
      shotMy: "အမူအရာ Medium Cutaway ရိုက်ကွက်",
    },
    transition: {
      en: "Fluid lateral whip-soft drift bridging toward next space",
      my: "နောက်တစ်ခန်းသို့ ချောမွေ့စွာ ကူးပြောင်းပေးမည့် ဘေးတိုက်ရွေ့လျားမှု",
      shotEn: "Environmental transition shot",
      shotMy: "အကူးအပြောင်း ပတ်ဝန်းကျင်ရိုက်ကွက်",
    },
  };

  return sceneIndices.map((sceneIdx, idx) => {
    const scene = board.scenes[sceneIdx]!;
    const category = FALLBACK_CATEGORIES[idx % FALLBACK_CATEGORIES.length]!;
    const sceneLinkedRefs = allRefs.filter((ref) => ref.sceneIds.includes(scene.id));

    const pickedRefs = (() => {
      if (category === "insert") {
        const prioritized = [
          ...sceneLinkedRefs.filter((r) => r.kind === "prop"),
          ...propRefs,
          ...sceneLinkedRefs.filter((r) => r.kind === "background"),
          ...bgRefs,
        ];
        return Array.from(new Map(prioritized.map((r) => [r.id, r])).values()).slice(0, 2);
      }
      if (category === "atmosphere" || category === "transition") {
        const prioritized = [
          ...sceneLinkedRefs.filter((r) => r.kind === "background"),
          ...bgRefs,
          ...sceneLinkedRefs.filter((r) => r.kind === "prop"),
        ];
        return Array.from(new Map(prioritized.map((r) => [r.id, r])).values()).slice(0, 2);
      }
      return Array.from(
        new Map([...sceneLinkedRefs, ...bgRefs.slice(0, 1)].map((r) => [r.id, r])).values(),
      ).slice(0, 2);
    })();

    const refIds = pickedRefs.map((r) => r.id);
    const refAssets = pickedRefs.map((r) => r.title);
    const propTitle = pickedRefs.find((r) => r.kind === "prop")?.title || pickedRefs[0]?.title || "";
    const cam = cameraMoves[category];
    const visualContext = summarizeMoment(
      scene.visualDescription || scene.action || scene.openingFrame,
      scene.title,
    );
    const actionBeat = summarizeMoment(
      scene.action || scene.finalFrame || scene.visualDescription,
      scene.title,
    );
    const openingMoment = summarizeMoment(
      scene.openingFrame || scene.visualDescription,
      scene.title,
    );
    const endingMoment = summarizeMoment(
      scene.finalFrame || actionBeat,
      openingMoment,
    );
    const lighting = scene.lighting?.trim() || (my ? "နွေးထွေးသော သဘာဝအလင်း" : "Natural directional cinematic lighting");
    const mood = scene.mood?.trim() || (my ? "သဘာဝကျ၍ စိတ်ဝင်စားဖွယ်" : "Engaging and cohesive");
    const sfx = scene.sfx?.trim() || scene.audioNotes?.trim() || (my ? "သဘာဝပတ်ဝန်းကျင်အသံနှင့် ပစ္စည်းထိခတ်သံ" : "Subtle ambient room tone and crisp prop foley");
    const halfSec = String(Math.max(1, Math.floor(clipLength / 2))).padStart(2, "0");

    const title = my
      ? `${scene.title} — ${bRollCategoryLabel(category, "my")}${propTitle ? ` (${propTitle})` : ""}`
      : `${scene.title} — ${bRollCategoryLabel(category, "en")}${propTitle ? ` (${propTitle})` : ""}`;

    const purpose = my
      ? `Scene ${scene.sceneNumber} (${scene.title}) ၏ voiceover/dialogue အောက်တွင် အသေရိုက်ကွက်မဖြစ်စေဘဲ အရှိန်အဟုန်နှင့် ရုပ်ပုံအမြင် ကွဲပြားစေရန် ဖြတ်ထည့်မည့် B-Roll။`
      : `Dynamic cutaway coverage under Scene ${scene.sceneNumber} (${scene.title}) to maintain visual pacing and editorial depth.`;

    const openingFrame = my
      ? `${openingMoment}${propTitle ? ` (${propTitle} ကို အနီးကပ်အလေးပေးထားပုံ)` : ""}`
      : `Isolated cutaway detail for ${scene.title}: ${openingMoment}${propTitle ? ` highlighting ${propTitle}` : ""}.`;

    const flowPrompt = my
      ? [
          "NO TEXT IN THE IMAGE.",
          `00:00–00:${halfSec}: ${form.aspectRatio} vertical cutaway frame focusing cleanly on ${openingMoment} (${cam.shotMy}). ${cam.my}။`,
          `00:${halfSec}–00:${padSec}: ${actionBeat} ကို အသေးစိတ်ဖြတ်ပြပြီး နောက်ဆုံး frame တွင် ${endingMoment} ဖြင့် အဆုံးသတ်သည်။ (Voiceover/စာတန်းထိုး/နောက်ခံတေးဂီတ လုံးဝမပါစေရ)`,
        ].join("\n")
      : [
          "NO TEXT IN THE IMAGE.",
          `00:00–00:${halfSec}: ${form.aspectRatio} cutaway frame opens on ${openingMoment} (${cam.shotEn}). ${cam.en}.`,
          `00:${halfSec}–00:${padSec}: Visual detail develops naturally (${actionBeat}) while preserving consistent lighting (${lighting}) and ending cleanly on ${endingMoment}. Zero spoken dialogue, zero subtitles, and zero background music.`,
        ].join("\n");

    const resolvedStyle = my
      ? resolveVisualStyleSummary(form).myanmarPromptStyle
      : resolveVisualStyleSummary(form).englishPromptStyle;
    const imagePrompt = my
      ? [
          "GENERATE ONE FINISHED B-ROLL STILL IMAGE NOW. NO TEXT IN THE IMAGE.",
          `${openingFrame}`,
          `${cam.shotMy} · ${lighting} · ${mood} · ${resolvedStyle} · ${form.aspectRatio}`,
        ].join("\n\n")
      : [
          "GENERATE ONE FINISHED B-ROLL STILL IMAGE NOW. NO TEXT IN THE IMAGE.",
          `${openingFrame}`,
          `${cam.shotEn} · ${lighting} · ${mood} · ${resolvedStyle} · Aspect ratio: ${form.aspectRatio}`,
        ].join("\n\n");

    return {
      id: "auto-br-" + String(idx + 1).padStart(2, "0"),
      bRollNumber: idx + 1,
      targetSceneNumber: scene.sceneNumber,
      category,
      title,
      purpose: `${purpose} (${visualContext})`,
      durationSeconds: clipLength,
      shotSize: my ? cam.shotMy : cam.shotEn,
      cameraMovement: my ? cam.my : cam.en,
      lighting,
      mood,
      openingFrame,
      flowPrompt,
      imagePrompt,
      sfx,
      negativePrompt: board.globalNegativePrompt || "subtitles, captions, on-screen text, watermark, background music",
      referenceIds: refIds,
      referenceAssets: refAssets,
      preparationMode: refIds.length ? "image-to-video" : "text-to-video",
      locked: false,
    };
  });
}

export function resolveExportBRolls(board: Storyboard, form: VideoForm): BRollClip[] {
  return board.bRolls?.length ? board.bRolls : synthesizeFallbackBRolls(board, form);
}

export function bRollPackageText(
  board: Storyboard,
  form: VideoForm,
  burmeseSource?: Storyboard,
): string {
  const clips = resolveExportBRolls(board, form);
  const myClips = burmeseSource ? resolveExportBRolls(burmeseSource, form) : null;
  if (!clips.length) return "No B-roll cutaways available.";

  return [
    "B-ROLL CUTAWAY PROMPTS — " + (board.projectTitle || form.topic),
    `Platform: ${form.platform} · Aspect ratio: ${form.aspectRatio} · Total clips: ${clips.length}`,
    "Rules: Cutaway inserts only · ZERO subtitles/on-screen text · ZERO background music (natural ambient SFX only).",
    ...clips.map((clip, index) => {
      const code = bRollCode(clip);
      const refText = (board.referencePlan || [])
        .filter((ref) => clip.referenceIds.includes(ref.id))
        .map((ref) => ref.title)
        .join(", ") || "None required";
      const lines = [
        `${code} — ${clip.title}`,
        `Category: ${clip.category} | Target Scene: ${clip.targetSceneNumber ? "Scene " + clip.targetSceneNumber : "General"} | Duration: ${clip.durationSeconds}s | Mode: ${clip.preparationMode || (clip.referenceIds.length ? "image-to-video" : "text-to-video")}`,
        `References: ${refText}`,
        `Purpose: ${clip.purpose}`,
        `SFX: ${clip.sfx || "Natural room tone"}`,
        "",
        "OPENING STILL IMAGE PROMPT (OPTIONAL):",
        bRollImagePrompt(clip, board, form),
        "",
        "VIDEO PROMPT:",
        bRollVideoPrompt(clip, board, form),
      ];
      const myClip = myClips?.find((item) => item.id === clip.id) || myClips?.[index];
      if (burmeseSource && myClip) {
        lines.push(
          "",
          "BURMESE OPENING STILL PROMPT (မြန်မာ):",
          bRollImagePrompt(myClip, burmeseSource, form),
          "",
          "BURMESE VIDEO PROMPT (မြန်မာ):",
          bRollVideoPrompt(myClip, burmeseSource, form),
        );
      }
      return lines.join("\n");
    }),
  ].join("\n\n--------------------\n\n");
}

