import type { Scene, Storyboard, VideoForm } from "../types";
import { draftSource, translatedBoard } from "./draftTranslation";
import { FLOW_SUPPORTED_DURATIONS } from "./flowProduction";
import { sceneVideoPrompt } from "./promptPackage";

export function maxFlowClipDuration(form: Pick<VideoForm, "flowModel">): number {
  const supported = FLOW_SUPPORTED_DURATIONS[form.flowModel];
  return supported?.length ? Math.max(...supported) : 8;
}

export type SceneMergeGroup = {
  mergedSceneNumber: number;
  sourceSceneNumbers: number[];
  sourceSceneIds: string[];
  backgroundLabel: string;
  framingLabel: string;
  narrativeBeatSummary: string;
  combinedDurationSeconds: number;
};

export type SceneMergeAnalysis = {
  groups: SceneMergeGroup[];
  mergeCount: number;
  originalCount: number;
  streamlinedCount: number;
};

export type SceneMergeOptions = {
  preserveLocked?: boolean;
  maxCombinedDurationSeconds?: number;
  form?: VideoForm;
};

export type StreamlinedBoardResult = {
  storyboard: Storyboard;
  analysis: SceneMergeAnalysis;
};

const STOP_WORDS = new Set([
  "a", "an", "the", "and", "or", "but", "in", "on", "at", "to", "for", "of", "with", "by", "from",
  "into", "as", "is", "are", "was", "were", "be", "been", "being", "that", "this", "these", "those",
  "then", "continue", "continuing", "continues", "still", "same", "keep", "keeping", "show", "showing",
  "scene", "shot", "clip", "frame", "beat",
]);

const TIME_OR_SCENE_BREAK_RE = /\b(time jump|later|next day|next morning|next evening|hours later|days later|fade to black|flashback|dream sequence|new location|cut to another|different location)\b|နောက်တစ်နေ့|နောက်ရက်|အချိန်ကုန်|နေရာပြောင်း|အတိတ်ပြန်/i;

const PHASE_CONFLICT_GROUPS: ReadonlyArray<RegExp> = [
  /\b(hook|opening|intro|introduce|setup)\b|အဖွင့်|မိတ်ဆက်/i,
  /\b(climax|twist|reveal|conflict|confrontation)\b|အထွတ်အထိပ်|ပဋိပက္ခ/i,
  /\b(ending|conclusion|outro|call to action|cta|farewell)\b|နိဂုံး|အဆုံးသတ်/i,
];

function normalizeText(value?: string): string {
  return (value || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function textTokens(value?: string): string[] {
  const normalized = normalizeText(value);
  if (!normalized) return [];
  const tokens: string[] = [];
  for (const word of normalized.split(" ")) {
    if (!word) continue;
    const isAscii = /^[a-z0-9]+$/.test(word);
    if (isAscii) {
      if (!STOP_WORDS.has(word) && word.length > 1) tokens.push(word);
    } else {
      // Burmese and non-space scripts: include whole word plus character 3-grams for robust overlap.
      tokens.push(word);
      const chars = Array.from(word);
      for (let i = 0; i <= chars.length - 3; i++) {
        tokens.push(chars.slice(i, i + 3).join(""));
      }
    }
  }
  return Array.from(new Set(tokens));
}

function tokenSimilarity(left?: string, right?: string): number {
  const a = normalizeText(left);
  const b = normalizeText(right);
  if (!a && !b) return 1;
  if (!a || !b) return 0;
  if (a === b) return 1;
  const tokensA = textTokens(a);
  const tokensB = textTokens(b);
  if (!tokensA.length || !tokensB.length) return a === b ? 1 : 0;
  const setB = new Set(tokensB);
  let shared = 0;
  for (const token of tokensA) {
    if (setB.has(token)) shared++;
  }
  // Dice coefficient works reliably on short descriptive strings.
  return (2 * shared) / (tokensA.length + tokensB.length);
}

function lightingPolarity(value?: string): "day" | "night" | null {
  const text = (value || "").toLowerCase();
  if (!text.trim()) return null;
  const isNight = /\b(night|midnight|moonlight|nocturnal|darkness)\b|ညဘက်|ညအချိန်|လရောင်/.test(text);
  const isDay = /\b(day|daylight|morning|noon|afternoon|sunlight|sunny)\b|နေ့ခင်း|မနက်|နေရောင်/.test(text);
  if (isNight && !isDay) return "night";
  if (isDay && !isNight) return "day";
  return null;
}

type ShotBucket =
  | "extreme-wide"
  | "wide"
  | "medium-wide"
  | "medium"
  | "medium-close"
  | "close-up"
  | "extreme-close"
  | "ots"
  | "pov";

function shotSizeBucket(value?: string): ShotBucket | null {
  const text = normalizeText(value);
  if (!text) return null;
  if (/\b(extreme wide|extreme long|ews|els|establishing)\b|မြင်ကွင်းကျယ်ကြီး/.test(text)) return "extreme-wide";
  if (/\b(extreme close|ecu|macro|insert|detail shot)\b|အလွန်အနီးကပ်|အသေးစိတ်/.test(text)) return "extreme-close";
  if (/\b(medium close|mcu|chest up)\b|ရင်ဘတ်အထက်/.test(text)) return "medium-close";
  if (/\b(medium wide|medium long|mws|mls|cowboy)\b/.test(text)) return "medium-wide";
  if (/\b(over the shoulder|ots)\b|ပခုံးကျော်/.test(text)) return "ots";
  if (/\b(pov|point of view|first person)\b/.test(text)) return "pov";
  if (/\b(close up|closeup|close|cu)\b|အနီးကပ်|မျက်နှာအနီးကပ်/.test(text)) return "close-up";
  if (/\b(wide|long shot|full shot|full body|ws|ls|fs)\b|မြင်ကွင်းကျယ်|ကိုယ်လုံးပေါ်/.test(text)) return "wide";
  if (/\b(medium|mid shot|ms|waist up)\b|အလယ်အလတ်|ခါးအထက်/.test(text)) return "medium";
  return null;
}

type CameraBucket = "static" | "push-in" | "pull-out" | "pan-tilt" | "track-follow" | "handheld";

function cameraMovementBucket(value?: string): CameraBucket | null {
  const text = normalizeText(value);
  if (!text) return null;
  if (/\b(static|locked|tripod|fixed|still|steady hold|stationary)\b|ငြိမ်|တည်ငြိမ်/.test(text)) return "static";
  if (/\b(push in|push|dolly in|zoom in|creep in)\b|ရှေ့တိုး/.test(text)) return "push-in";
  if (/\b(pull out|pull back|dolly out|zoom out)\b|နောက်ဆုတ်/.test(text)) return "pull-out";
  if (/\b(pan|tilt|whip|sweep)\b|ဘယ်ညာရွှေ့|အပေါ်အောက်/.test(text)) return "pan-tilt";
  if (/\b(track|follow|dolly|gimbal|steadicam|crane)\b|လိုက်ရိုက်/.test(text)) return "track-follow";
  if (/\b(handheld|shaky)\b|လက်ကိုင်/.test(text)) return "handheld";
  return null;
}

function sceneBackgroundIds(scene: Scene, board: Storyboard): string[] {
  const bgRefs = (board.referencePlan || []).filter((ref) => ref.kind === "background");
  const ids = bgRefs
    .filter((ref) => ref.sceneIds.includes(scene.id) || (scene.assetIds || []).includes(ref.id))
    .map((ref) => ref.id);
  return Array.from(new Set(ids));
}

function sceneCharacterIds(scene: Scene, board: Storyboard): string[] {
  const charRefs = (board.referencePlan || []).filter((ref) => ref.kind === "character");
  const ids = charRefs
    .filter((ref) => ref.sceneIds.includes(scene.id) || (scene.assetIds || []).includes(ref.id))
    .map((ref) => ref.id);
  return Array.from(new Set(ids));
}

function sameIdSet(left: string[], right: string[]): boolean {
  if (left.length !== right.length) return false;
  const rightSet = new Set(right);
  return left.every((id) => rightSet.has(id));
}

function speakerTag(voiceover?: string): string | null {
  const match = (voiceover || "").trim().match(/^([A-Za-z\u1000-\u109F][A-Za-z0-9\u1000-\u109F _-]{0,30})\s*[:：]/);
  return match ? match[1].trim().toLowerCase() : null;
}

function beatPhaseIndex(text: string): number | null {
  const matched = PHASE_CONFLICT_GROUPS.map((pattern, index) => (pattern.test(text) ? index : -1)).filter((index) => index >= 0);
  return matched.length === 1 ? matched[0] : null;
}

function hasSameVisualBackground(a: Scene, b: Scene, board: Storyboard): { ok: boolean; label: string } {
  const angleA = a.backgroundAngle || "A";
  const angleB = b.backgroundAngle || "A";
  if (angleA !== angleB) return { ok: false, label: "" };

  const polA = lightingPolarity(a.lighting);
  const polB = lightingPolarity(b.lighting);
  if (polA && polB && polA !== polB) return { ok: false, label: "" };

  const lightSim = tokenSimilarity(a.lighting, b.lighting);
  if (a.lighting.trim() && b.lighting.trim() && lightSim < 0.25 && !(polA && polA === polB)) {
    return { ok: false, label: "" };
  }

  const bgA = sceneBackgroundIds(a, board);
  const bgB = sceneBackgroundIds(b, board);
  if (bgA.length > 0 && bgB.length > 0) {
    if (!sameIdSet(bgA, bgB)) return { ok: false, label: "" };
    // Even with the same background sheet, reject if visualDescription explicitly introduces a different setting.
    const descSim = tokenSimilarity(a.visualDescription, b.visualDescription);
    if (a.visualDescription.trim() && b.visualDescription.trim() && descSim < 0.15 && a.handoff !== "CONTINUATION") {
      return { ok: false, label: "" };
    }
    const bgTitle = (board.referencePlan || []).find((ref) => ref.id === bgA[0])?.title || "Shared background";
    return { ok: true, label: `${bgTitle} (Angle ${angleA})` };
  }
  if (bgA.length !== bgB.length) return { ok: false, label: "" };

  // Fallback when no background reference is linked: compare visualDescription & lighting directly.
  const visualSim = tokenSimilarity(a.visualDescription, b.visualDescription);
  if (a.visualDescription.trim() && b.visualDescription.trim()) {
    if (visualSim < 0.35) return { ok: false, label: "" };
  }
  if (a.lighting.trim() && b.lighting.trim() && lightSim < 0.3 && (!polA || polA !== polB)) {
    return { ok: false, label: "" };
  }
  return { ok: true, label: a.visualDescription.trim() || a.lighting.trim() || `Angle ${angleA}` };
}

function hasSameFraming(a: Scene, b: Scene, board: Storyboard): { ok: boolean; label: string } {
  const bucketA = shotSizeBucket(a.shotSize);
  const bucketB = shotSizeBucket(b.shotSize);
  if (bucketA && bucketB) {
    if (bucketA !== bucketB) return { ok: false, label: "" };
  } else if (a.shotSize.trim() && b.shotSize.trim()) {
    if (tokenSimilarity(a.shotSize, b.shotSize) < 0.5) return { ok: false, label: "" };
  } else if (Boolean(a.shotSize.trim()) !== Boolean(b.shotSize.trim())) {
    return { ok: false, label: "" };
  }

  const camA = cameraMovementBucket(a.cameraMovement);
  const camB = cameraMovementBucket(b.cameraMovement);
  if (camA && camB) {
    if (camA !== camB) return { ok: false, label: "" };
  } else if (a.cameraMovement.trim() && b.cameraMovement.trim()) {
    if (tokenSimilarity(a.cameraMovement, b.cameraMovement) < 0.45) return { ok: false, label: "" };
  }

  // Framing also tracks which subjects are framed in the shot.
  const charsA = sceneCharacterIds(a, board);
  const charsB = sceneCharacterIds(b, board);
  if (charsA.length > 0 && charsB.length > 0 && !sameIdSet(charsA, charsB)) {
    return { ok: false, label: "" };
  }

  const framingParts = [a.shotSize || b.shotSize, a.cameraMovement || b.cameraMovement].filter((item) => item.trim());
  return { ok: true, label: framingParts.join(" · ") || "Matching framing" };
}

function hasSameNarrativeBeat(a: Scene, b: Scene): { ok: boolean; summary: string } {
  if (TIME_OR_SCENE_BREAK_RE.test(a.transition || "") || TIME_OR_SCENE_BREAK_RE.test(b.title || "")) {
    return { ok: false, summary: "" };
  }

  const speakerA = speakerTag(a.voiceover);
  const speakerB = speakerTag(b.voiceover);
  if (speakerA && speakerB && speakerA !== speakerB) {
    return { ok: false, summary: "" };
  }

  const phaseA = beatPhaseIndex(`${a.title} ${a.objective}`);
  const phaseB = beatPhaseIndex(`${b.title} ${b.objective}`);
  if (phaseA !== null && phaseB !== null && phaseA !== phaseB) {
    return { ok: false, summary: "" };
  }

  const objSim = tokenSimilarity(a.objective, b.objective);
  const titleSim = tokenSimilarity(a.title, b.title);
  const actionSim = tokenSimilarity(a.action, b.action);

  if (a.objective.trim() && b.objective.trim()) {
    const continuousBeatBridge = a.handoff === "CONTINUATION" && Math.max(objSim, titleSim, actionSim) >= 0.3;
    const strongSharedObjective = objSim >= 0.4 || (objSim >= 0.3 && Math.max(titleSim, actionSim) >= 0.35);
    if (!strongSharedObjective && !continuousBeatBridge) {
      return { ok: false, summary: "" };
    }
    return { ok: true, summary: a.objective.trim() || a.title.trim() };
  }

  const fallbackSim = Math.max(titleSim, actionSim);
  if (fallbackSim < 0.45 && !(a.handoff === "CONTINUATION" && fallbackSim >= 0.3)) {
    return { ok: false, summary: "" };
  }
  return { ok: true, summary: a.title.trim() || a.action.trim() || "Shared narrative beat" };
}

export function evaluateConsecutiveSceneMerge(
  a: Scene,
  b: Scene,
  board: Storyboard,
  options: SceneMergeOptions = {},
): { mergeable: boolean; backgroundLabel: string; framingLabel: string; narrativeBeatSummary: string } {
  const preserveLocked = options.preserveLocked ?? true;
  const maxDuration = options.maxCombinedDurationSeconds ?? 600;
  if (preserveLocked && (a.locked || b.locked)) {
    return { mergeable: false, backgroundLabel: "", framingLabel: "", narrativeBeatSummary: "" };
  }
  if ((a.durationSeconds || 0) + (b.durationSeconds || 0) > maxDuration) {
    return { mergeable: false, backgroundLabel: "", framingLabel: "", narrativeBeatSummary: "" };
  }

  const bg = hasSameVisualBackground(a, b, board);
  if (!bg.ok) return { mergeable: false, backgroundLabel: "", framingLabel: "", narrativeBeatSummary: "" };

  const framing = hasSameFraming(a, b, board);
  if (!framing.ok) return { mergeable: false, backgroundLabel: "", framingLabel: "", narrativeBeatSummary: "" };

  const beat = hasSameNarrativeBeat(a, b);
  if (!beat.ok) return { mergeable: false, backgroundLabel: "", framingLabel: "", narrativeBeatSummary: "" };

  return {
    mergeable: true,
    backgroundLabel: bg.label,
    framingLabel: framing.label,
    narrativeBeatSummary: beat.summary,
  };
}

function mergeDistinctStrings(values: Array<string | undefined>, separator: string): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const trimmed = (raw || "").trim();
    if (!trimmed) continue;
    const key = normalizeText(trimmed);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out.join(separator);
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

const TIMED_LINE_RE = /\(?(\d{1,2}):([0-5]\d)\s*[-–]\s*(\d{1,2}):([0-5]\d)\)?/g;
const POLICY_LINE_RE = /^(NO TEXT IN THE IMAGE\.|NO VISIBLE TEXT\.|INTENTIONAL TEXT IN THE IMAGE:[^\n]*)/i;

function stripBoilerplateForMerge(prompt: string): { policy: string; body: string } {
  const lines = prompt.replace(/\r\n?/g, "\n").split("\n");
  let policy = "";
  const kept: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (!policy && POLICY_LINE_RE.test(trimmed)) {
      policy = trimmed.match(POLICY_LINE_RE)![1].trim();
      const remainder = trimmed.replace(POLICY_LINE_RE, "").trim();
      if (remainder) kept.push(remainder);
      continue;
    }
    if (/^(?:Opening frame|Final frame|First frame|Last frame|ENDING FRAME)\s*:/i.test(trimmed)) {
      continue;
    }
    kept.push(trimmed);
  }
  return { policy, body: kept.join("\n").replace(/—/g, "-") };
}

function shiftPromptTimestamps(text: string, offsetSeconds: number): { shifted: string; hasBeats: boolean } {
  let hasBeats = false;
  const shifted = text.replace(TIMED_LINE_RE, (_full, m1, s1, m2, s2) => {
    hasBeats = true;
    const start = Number(m1) * 60 + Number(s1) + offsetSeconds;
    const end = Number(m2) * 60 + Number(s2) + offsetSeconds;
    return `(${formatClock(start)}-${formatClock(end)})`;
  });
  return { shifted, hasBeats };
}

export function retimeAndMergeFlowPrompts(first: Scene, second: Scene): string {
  const d1 = Math.max(1, Math.round(first.durationSeconds || 4));
  const d2 = Math.max(1, Math.round(second.durationSeconds || 4));
  const partA = stripBoilerplateForMerge(first.flowPrompt || "");
  const partB = stripBoilerplateForMerge(second.flowPrompt || "");
  const policy = partA.policy || partB.policy || "NO TEXT IN THE IMAGE.";

  const beatA = shiftPromptTimestamps(partA.body, 0);
  const beatB = shiftPromptTimestamps(partB.body, d1);

  const segmentA = beatA.hasBeats
    ? beatA.shifted
    : `(00:00-${formatClock(d1)}) ${partA.body || first.action || first.visualDescription || first.title}`.trim();
  const segmentB = beatB.hasBeats
    ? beatB.shifted
    : `(${formatClock(d1)}-${formatClock(d1 + d2)}) ${partB.body || second.action || second.visualDescription || second.title}`.trim();

  const opening = (first.openingFrame || first.visualDescription || first.title).trim();
  const final = (second.finalFrame || second.visualDescription || first.finalFrame || second.title).trim();
  const frameFooter = [
    opening ? `Opening frame: ${opening.replace(/—/g, "-")}` : "",
    final ? `Final frame: ${final.replace(/—/g, "-")}` : "",
  ].filter(Boolean).join("\n");

  return [policy, segmentA, segmentB, frameFooter].filter(Boolean).join("\n");
}

export function mergeScenePair(first: Scene, second: Scene): Scene {
  const combinedDuration = Math.min(600, Math.max(1, (first.durationSeconds || 0) + (second.durationSeconds || 0)));
  const mergedAssets = Array.from(new Set([...(first.referenceAssets || []), ...(second.referenceAssets || [])]));
  const mergedAssetIds = first.assetIds || second.assetIds
    ? Array.from(new Set([...(first.assetIds || []), ...(second.assetIds || [])]))
    : undefined;
  const mergedShots = first.shots?.length || second.shots?.length
    ? [...(first.shots || []), ...(second.shots || [])].map((shot, idx) => ({ ...shot, shotNumber: idx + 1 }))
    : undefined;

  return {
    ...first,
    durationSeconds: combinedDuration,
    title: first.title.trim() || second.title.trim(),
    objective: mergeDistinctStrings([first.objective, second.objective], " / ") || first.objective,
    visualDescription: mergeDistinctStrings([first.visualDescription, second.visualDescription], " "),
    shotSize: first.shotSize.trim() || second.shotSize.trim(),
    cameraMovement: mergeDistinctStrings([first.cameraMovement, second.cameraMovement], "; "),
    lighting: first.lighting.trim() || second.lighting.trim(),
    mood: mergeDistinctStrings([first.mood, second.mood], ", "),
    action: mergeDistinctStrings([first.action, second.action], " "),
    flowPrompt: retimeAndMergeFlowPrompts(first, second),
    voiceover: mergeDistinctStrings([first.voiceover, second.voiceover], "\n"),
    onscreenText: "",
    sfx: mergeDistinctStrings([first.sfx, second.sfx], "; "),
    backgroundMusic: "",
    audioNotes: mergeDistinctStrings([first.audioNotes, second.audioNotes], "; "),
    openingFrame: first.openingFrame.trim() || second.openingFrame.trim(),
    finalFrame: second.finalFrame.trim() || first.finalFrame.trim(),
    handoff: second.handoff,
    transition: second.transition.trim() || first.transition.trim() || "Cut",
    negativePrompt: mergeDistinctStrings([first.negativePrompt, second.negativePrompt], ", "),
    referenceAssets: mergedAssets,
    ...(mergedAssetIds ? { assetIds: mergedAssetIds } : {}),
    ...(mergedShots ? { shots: mergedShots } : {}),
    preparationMode: first.preparationMode === "image-to-video" || second.preparationMode === "image-to-video"
      ? "image-to-video"
      : first.preparationMode || second.preparationMode,
    backgroundAngle: first.backgroundAngle || second.backgroundAngle,
    fullImagePrompt: undefined,
    fullVideoPrompt: undefined,
    fullPromptSource: undefined,
  };
}

export function analyzeStoryboardSceneMerges(
  board: Storyboard | null | undefined,
  options: SceneMergeOptions = {},
): SceneMergeAnalysis {
  if (!board || board.scenes.length < 2) {
    const count = board?.scenes.length ?? 0;
    return { groups: [], mergeCount: 0, originalCount: count, streamlinedCount: count };
  }

  const groups: SceneMergeGroup[] = [];
  let cursor = board.scenes[0];
  let sourceNumbers = [cursor.sceneNumber];
  let sourceIds = [cursor.id];
  let lastEval: { backgroundLabel: string; framingLabel: string; narrativeBeatSummary: string } | null = null;
  let mergedSceneNumber = 1;

  for (let i = 1; i < board.scenes.length; i++) {
    const next = board.scenes[i];
    const check = evaluateConsecutiveSceneMerge(cursor, next, board, options);
    if (check.mergeable) {
      cursor = mergeScenePair(cursor, next);
      sourceNumbers.push(next.sceneNumber);
      sourceIds.push(next.id);
      lastEval = check;
    } else {
      if (sourceIds.length > 1 && lastEval) {
        groups.push({
          mergedSceneNumber,
          sourceSceneNumbers: sourceNumbers,
          sourceSceneIds: sourceIds,
          backgroundLabel: lastEval.backgroundLabel,
          framingLabel: lastEval.framingLabel,
          narrativeBeatSummary: lastEval.narrativeBeatSummary,
          combinedDurationSeconds: cursor.durationSeconds,
        });
      }
      mergedSceneNumber++;
      cursor = next;
      sourceNumbers = [next.sceneNumber];
      sourceIds = [next.id];
      lastEval = null;
    }
  }
  if (sourceIds.length > 1 && lastEval) {
    groups.push({
      mergedSceneNumber,
      sourceSceneNumbers: sourceNumbers,
      sourceSceneIds: sourceIds,
      backgroundLabel: lastEval.backgroundLabel,
      framingLabel: lastEval.framingLabel,
      narrativeBeatSummary: lastEval.narrativeBeatSummary,
      combinedDurationSeconds: cursor.durationSeconds,
    });
  }

  const mergeCount = groups.reduce((sum, group) => sum + (group.sourceSceneIds.length - 1), 0);
  return {
    groups,
    mergeCount,
    originalCount: board.scenes.length,
    streamlinedCount: board.scenes.length - mergeCount,
  };
}

export function streamlineStoryboardScenes(
  board: Storyboard,
  options: SceneMergeOptions = {},
): StreamlinedBoardResult {
  const analysis = analyzeStoryboardSceneMerges(board, options);
  if (analysis.mergeCount === 0) {
    return { storyboard: board, analysis };
  }

  const mergedBuckets: Array<{ scene: Scene; mergedFromIds: string[]; oldNumbers: number[] }> = [];
  let current = board.scenes[0];
  let currentIds = [current.id];
  let currentNumbers = [current.sceneNumber];

  for (let i = 1; i < board.scenes.length; i++) {
    const next = board.scenes[i];
    const check = evaluateConsecutiveSceneMerge(current, next, board, options);
    if (check.mergeable) {
      current = mergeScenePair(current, next);
      currentIds.push(next.id);
      currentNumbers.push(next.sceneNumber);
    } else {
      mergedBuckets.push({ scene: current, mergedFromIds: currentIds, oldNumbers: currentNumbers });
      current = next;
      currentIds = [next.id];
      currentNumbers = [next.sceneNumber];
    }
  }
  mergedBuckets.push({ scene: current, mergedFromIds: currentIds, oldNumbers: currentNumbers });

  const idToSurvivingId = new Map<string, string>();
  const oldNumberToNewNumber = new Map<number, number>();
  const renumberedScenes: Scene[] = mergedBuckets.map((bucket, index) => {
    const newNumber = index + 1;
    for (const oldId of bucket.mergedFromIds) idToSurvivingId.set(oldId, bucket.scene.id);
    for (const oldNum of bucket.oldNumbers) oldNumberToNewNumber.set(oldNum, newNumber);
    const isLast = index === mergedBuckets.length - 1;
    return {
      ...bucket.scene,
      sceneNumber: newNumber,
      handoff: isLast ? "CUT" : bucket.scene.handoff,
    };
  });

  const validEnglish = options.form ? translatedBoard(board, options.form) : null;
  let nextEnglishJson: string | undefined;
  let nextEnglishSource: string | undefined;

  if (validEnglish && options.form) {
    const enById = new Map(validEnglish.scenes.map((scene) => [scene.id, scene]));
    const canMirrorEnglish = mergedBuckets.every((bucket) => bucket.mergedFromIds.every((id) => enById.has(id)));
    if (canMirrorEnglish) {
      const mergedEnglishScenes: Scene[] = mergedBuckets.map((bucket, index) => {
        const parts = bucket.mergedFromIds.map((id) => enById.get(id)!);
        let merged = parts[0];
        for (let i = 1; i < parts.length; i++) {
          merged = mergeScenePair(merged, parts[i]);
        }
        const isLast = index === mergedBuckets.length - 1;
        return {
          ...merged,
          sceneNumber: index + 1,
          handoff: isLast ? "CUT" : merged.handoff,
        };
      });
      const mergedEnglishBoard: Storyboard = {
        ...validEnglish,
        englishJson: undefined,
        englishSource: undefined,
        referencePlan: validEnglish.referencePlan?.map((ref) => ({
          ...ref,
          sceneIds: Array.from(new Set(ref.sceneIds.map((sceneId) => idToSurvivingId.get(sceneId) ?? sceneId))),
        })),
        bRolls: validEnglish.bRolls?.map((clip) => ({
          ...clip,
          targetSceneNumber: clip.targetSceneNumber !== null
            ? (oldNumberToNewNumber.get(clip.targetSceneNumber) ?? clip.targetSceneNumber)
            : null,
        })),
        scenes: mergedEnglishScenes,
      };
      for (const item of mergedEnglishBoard.scenes) {
        if (!item.flowPrompt.trim()) {
          item.flowPrompt = sceneVideoPrompt(item, mergedEnglishBoard, options.form);
        }
      }
      nextEnglishJson = JSON.stringify(mergedEnglishBoard);
    }
  }

  // Ensure sceneVideoPrompt remains valid if a merged scene uses fullVideoPrompt === undefined.
  const nextBoard: Storyboard = {
    ...board,
    englishJson: nextEnglishJson,
    englishSource: undefined,
    referencePlan: board.referencePlan?.map((ref) => ({
      ...ref,
      sceneIds: Array.from(new Set(ref.sceneIds.map((sceneId) => idToSurvivingId.get(sceneId) ?? sceneId))),
    })),
    bRolls: board.bRolls?.map((clip) => ({
      ...clip,
      targetSceneNumber: clip.targetSceneNumber !== null
        ? (oldNumberToNewNumber.get(clip.targetSceneNumber) ?? clip.targetSceneNumber)
        : null,
    })),
    scenes: renumberedScenes,
  };

  // Sanity: keep existing prompt-package contract untouched when inspecting merged scenes.
  for (const item of nextBoard.scenes) {
    if (!item.flowPrompt.trim()) {
      item.flowPrompt = sceneVideoPrompt(item, nextBoard, options.form);
    }
  }

  if (nextEnglishJson && options.form) {
    nextEnglishSource = draftSource(nextBoard, options.form);
    nextBoard.englishSource = nextEnglishSource;
  }

  return { storyboard: nextBoard, analysis };
}
