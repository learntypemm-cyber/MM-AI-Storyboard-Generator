import type { Scene, Storyboard, VideoForm } from "../types";
import { adjacentScenes } from "./sceneContinuity";

export type AuditItem = { label: string; ok: boolean; detail: string };

const backwardReference = /\b(as before|same as before|previous scene|previously|from the previous|continuing from|as established|like earlier|returns to|the same character|the same location|same person as earlier|same setup as before|continue from the last clip)\b/i;
// Structured beat ranges such as (00:00-00:04) are required production timing directions,
// not visible on-screen text, so strip them before checking for stray timestamps or labels.
const structuredBeatRange = /\(?\b\d{2}:\d{2}\s*[-–]\s*\d{2}:\d{2}\)?/g;
const textBleed = /(?:\b(?:scene\s*\d+|shot\s*\d+|\d{2}:\d{2}|\d{3,4}\s*K)\b|(?<![A-Za-z0-9_])#(?:[0-9a-f]{3}|[0-9a-f]{6})\b)/i;
const referenceCandidates = /@[A-Za-z][A-Za-z0-9_-]*/g;

function hasOnlyCanonicalHandles(prompt: string): boolean {
  const candidates = prompt.match(referenceCandidates) ?? [];
  return candidates.every((handle) => /^@[A-Z][A-Za-z0-9]*$/.test(handle.trim()));
}

export function auditScene(scene: Scene): AuditItem[] {
  const prompt = scene.flowPrompt || "";
  const promptWithoutBeatRanges = prompt.replace(structuredBeatRange, "");
  const firstSemanticLine = prompt.split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? "";
  return [
    {
      label: "Text policy is first",
      ok: /^(NO TEXT IN THE IMAGE\.|NO VISIBLE TEXT\.|INTENTIONAL TEXT IN THE IMAGE:)/i.test(firstSemanticLine),
      detail: "The first prompt line must declare a no-text policy or exact intentional text."
    },
    {
      label: "Self-contained prompt",
      ok: !backwardReference.test(prompt),
      detail: "Avoid references that require the model to remember another generation."
    },
    {
      label: "Opening and final frame",
      ok: Boolean(scene.openingFrame.trim() && scene.finalFrame.trim()) && /opening frame|first frame/i.test(prompt) && /final frame|last frame/i.test(prompt),
      detail: "Include complete opening and final-frame descriptions."
    },
    {
      label: "Text-bleed check",
      ok: !textBleed.test(promptWithoutBeatRanges),
      detail: "Remove stray timestamps, color codes, and labels that might appear in-frame."
    },
    {
      label: "Reference handles",
      ok: hasOnlyCanonicalHandles(prompt),
      detail: "Any @reference must use one canonical PascalCase name without spaces or hyphens."
    },
    {
      label: "Punctuation compatibility",
      ok: !prompt.includes("—"),
      detail: "Avoid em dashes in production prompts for predictable cross-tool parsing."
    },
    {
      label: "Audio direction",
      ok: Boolean(scene.audioNotes.trim()),
      detail: "Specify voice, ambience, music, or intentional silence."
    },
    {
      label: "Duration",
      ok: scene.durationSeconds > 0 && Number.isFinite(scene.durationSeconds),
      detail: "Every clip needs a positive duration."
    }
  ];
}

/** Detect missing planned references and conflicting scene state before Flow export.
 * This is a deterministic safety net, not a substitute for visual review.
 */
export function auditSceneContinuity(scene: Scene, board: Storyboard): AuditItem[] {
  const planned = board.referencePlan || [];
  const linked = planned.filter(ref => ref.sceneIds.includes(scene.id));
  const combined = [scene.openingFrame, scene.visualDescription, scene.action, scene.flowPrompt].join(" ").toLowerCase();
  const characterRefs = planned.filter(ref => ref.kind === "character");
  const missing = characterRefs.filter(ref => {
    const name = ref.title.trim().toLowerCase();
    const mentioned = name.length > 0 && combined.includes(name);
    return mentioned && !linked.some(entry => entry.id === ref.id);
  });
  const hasBackground = linked.some(ref => ref.kind === "background");
  const backgroundRefs = planned.filter(ref => ref.kind === "background");
  const mentionedBackground = backgroundRefs.filter(ref => ref.title.trim() && combined.includes(ref.title.trim().toLowerCase()));
  const missingBackground = mentionedBackground.filter(ref => !linked.some(entry => entry.id === ref.id));
  const beforeAction = /before (?:the )?(?:fireworks|balloon|action|launch) (?:begin|start)/i.test(scene.openingFrame);
  const underway = /(?:fireworks (?:explode|burst)|balloon (?:ascends|rises))/i.test(scene.visualDescription);
  const { previous, next } = adjacentScenes(scene, board);
  const continuationMissingFrames = previous?.handoff === "CONTINUATION"
    && (!previous.finalFrame.trim() || !scene.openingFrame.trim());
  const trailingContinuation = !next && scene.handoff === "CONTINUATION";

  const prevLinked = previous ? planned.filter(ref => ref.sceneIds.includes(previous.id)) : [];
  const prevBgs = prevLinked.filter(ref => ref.kind === "background");
  const currBgs = linked.filter(ref => ref.kind === "background");
  const disjointContinuationBackground = previous?.handoff === "CONTINUATION"
    && prevBgs.length > 0 && currBgs.length > 0
    && !prevBgs.some(bg => currBgs.some(other => other.id === bg.id));

  const prevChars = prevLinked.filter(ref => ref.kind === "character");
  const currChars = linked.filter(ref => ref.kind === "character");
  const disjointContinuationCharacters = previous?.handoff === "CONTINUATION"
    && prevChars.length > 0 && currChars.length > 0
    && !prevChars.some(ch => currChars.some(other => other.id === ch.id));

  const lightingPolarity = (value?: string): "day" | "night" | null => {
    const text = (value || "").toLowerCase();
    if (!text.trim()) return null;
    const isNight = /\b(night|midnight|moonlight|nocturnal)\b|ညဘက်|ညအချိန်|လရောင်/.test(text);
    const isDay = /\b(day|daylight|morning|noon|afternoon|sunlight|sunny)\b|နေ့ခင်း|မနက်|နေရောင်/.test(text);
    if (isNight && !isDay) return "night";
    if (isDay && !isNight) return "day";
    return null;
  };
  const prevPolarity = previous ? lightingPolarity(previous.lighting) : null;
  const currPolarity = lightingPolarity(scene.lighting);
  const lightingJumpOnContinuation = previous?.handoff === "CONTINUATION"
    && Boolean(prevPolarity && currPolarity && prevPolarity !== currPolarity);

  const handoffOk = !continuationMissingFrames
    && !trailingContinuation
    && !disjointContinuationBackground
    && !disjointContinuationCharacters
    && !lightingJumpOnContinuation;

  const handoffDetail = trailingContinuation
    ? "The final scene is marked CONTINUATION even though no next scene follows; switch it to CUT."
    : continuationMissingFrames
      ? "Scene " + previous!.sceneNumber + " hands off as CONTINUATION, so both its final frame and Scene " + scene.sceneNumber + "'s opening frame must be filled."
      : disjointContinuationBackground
        ? "Scene " + previous!.sceneNumber + " hands off as CONTINUATION but links a different background (" + prevBgs.map(r => r.title).join(", ") + " -> " + currBgs.map(r => r.title).join(", ") + "); switch to CUT or share the same location."
        : lightingJumpOnContinuation
          ? "Scene " + previous!.sceneNumber + " hands off as CONTINUATION with a Day/Night lighting jump (" + previous!.lighting + " -> " + scene.lighting + "); align lighting or switch to CUT."
          : disjointContinuationCharacters
            ? "Scene " + previous!.sceneNumber + " hands off as CONTINUATION but shares no linked characters with Scene " + scene.sceneNumber + "; verify continuity or switch to CUT."
            : previous?.handoff === "CONTINUATION"
              ? "Scene " + scene.sceneNumber + " receives a continuous handoff from Scene " + previous.sceneNumber + "."
              : "Scene handoff settings are consistent with neighboring scenes.";
  return [
    {label:"Character reference coverage",ok:missing.length===0,detail:missing.length ? "Missing character reference: "+missing.map(r=>r.title).join(", ") : "All named planned characters are linked."},
    {label:"Location reference coverage",ok:missingBackground.length===0,detail:missingBackground.length ? "Missing background reference: "+missingBackground.map(r=>r.title).join(", ") : hasBackground ? "A background is linked." : "No known planned background referenced."},
    {label:"Opening-state consistency",ok:!(beforeAction&&underway),detail:beforeAction&&underway ? "Opening frame says before action but visual description depicts action underway." : "No known opening-state conflict detected."},
    {label:"Scene-to-scene handoff",ok:handoffOk,detail:handoffDetail}
  ];
}

export function auditStoryboard(storyboard: Storyboard | null, form: VideoForm): AuditItem[] {
  if (!storyboard || !storyboard.scenes.length) return [];
  const audits = storyboard.scenes.map(auditScene);
  const continuityAudits = storyboard.scenes.map(scene => auditSceneContinuity(scene, storyboard));
  const total = storyboard.scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0);
  const negative = storyboard.globalNegativePrompt.toLowerCase();

  return [
    {
      label: "Reference and opening-state continuity",
      ok: continuityAudits.every(items => items.every(item => item.ok)),
      detail: continuityAudits.filter(items => items.every(item => item.ok)).length + " of " + continuityAudits.length + " scenes pass deterministic continuity checks."
    },
    {
      label: "Scene prompts",
      ok: audits.every((items) => items.every((item) => item.ok)),
      detail: audits.filter((items) => items.every((item) => item.ok)).length + " of " + audits.length + " scenes pass every automated check."
    },
    {
      label: "Runtime plan",
      ok: Math.abs(total - form.targetDuration) <= Math.max(form.clipDuration, 4),
      detail: "Planned clips total " + total + "s against a " + form.targetDuration + "s target. Adjust scenes if needed."
    },
    {
      label: "Reference accuracy",
      ok: /invent|fabricat|fake|unreadable|watermark/i.test(negative),
      detail: "Use authentic reference images for recurring characters and products. For website UI, use real screenshots; do not invent interface details."
    }
  ];
}
