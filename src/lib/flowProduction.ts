import type { FlowModel, Storyboard, VideoForm } from "../types";

// Follows the stricter credit/feature matrix (e.g., 8s for Veo 3.1 Quality) so
// both brief-level warnings and shot-level checks stay aligned; users are always
// reminded to confirm options in the active Flow UI.
export const FLOW_SUPPORTED_DURATIONS: Record<FlowModel, readonly number[]> = {
  "Veo 3.1 Fast": [4, 6, 8],
  "Veo 3.1 Lite": [4, 6, 8],
  "Veo 3.1 Quality": [8],
  "Gemini Omni Flash 1.1": [4, 6, 8, 10],
};

export function flowCompatibilityIssues(
  form: Pick<VideoForm, "aspectRatio" | "flowModel" | "generationMode" | "clipDuration">,
): string[] {
  const issues: string[] = [];
  if (form.aspectRatio === "1:1") {
    issues.push("Current Flow video output options list portrait and landscape ratios, not square. Switch to 9:16 or 16:9, or verify the active Flow UI.");
  }
  const supportedDurations = FLOW_SUPPORTED_DURATIONS[form.flowModel];
  if (!supportedDurations.includes(form.clipDuration)) {
    issues.push(form.flowModel + " is listed with " + supportedDurations.join(", ") + " second clips in the current Flow guide. Pick a supported length or verify the active Flow UI.");
  }
  if (form.generationMode === "References to Video" && form.flowModel === "Veo 3.1 Quality") {
    issues.push("References to Video is not listed as supported for Veo 3.1 Quality. Choose Veo 3.1 Fast/Lite or Gemini Omni Flash, then verify the active Flow UI.");
  }
  if (form.generationMode === "References to Video" && form.flowModel !== "Gemini Omni Flash 1.1" && form.clipDuration !== 8) {
    issues.push("Veo 3.1 reference/ingredients mode is listed as 8 seconds only. Select 8 seconds or use Gemini Omni Flash.");
  }
  if (form.generationMode === "Video Edit" && form.flowModel !== "Gemini Omni Flash 1.1") {
    issues.push("Video Edit is currently listed for Gemini Omni Flash. Verify support or change the selected model.");
  }
  if (form.generationMode === "Extend" && form.flowModel !== "Veo 3.1 Lite") {
    issues.push("Extend is limited in the current model guide. Veo 3.1 Lite is the safest choice to try; confirm in Flow before generation.");
  }
  return issues;
}

export function flowCompatibilityWarning(
  form: Pick<VideoForm, "aspectRatio" | "flowModel" | "generationMode" | "clipDuration">,
): string | null {
  return flowCompatibilityIssues(form)[0] ?? null;
}

/**
 * Build a reference-image contact sheet prompt from an approved storyboard.
 * This follows the production principle that the image model must be told to
 * generate the storyboard image immediately and must not invent extra beats.
 */
export function buildContactSheetPrompt(form: Pick<VideoForm, "topic" | "platform" | "aspectRatio" | "visualStyle">, storyboard: Storyboard): string {
  const scenes = storyboard.scenes;
  const count = scenes.length;
  if (count === 0) return "No storyboard scenes are available yet. Generate a storyboard before creating a contact-sheet prompt.";

  // Prefer readable panel arrangements for short video storyboards.
  const grid = count === 1 ? { rows: 1, columns: 1 }
    : count === 2 ? { rows: 1, columns: 2 }
    : count === 3 ? { rows: 1, columns: 3 }
    : count === 4 ? { rows: 2, columns: 2 }
    : count <= 6 ? { rows: 2, columns: 3 }
    : count <= 8 ? { rows: 2, columns: 4 }
    : { columns: Math.ceil(Math.sqrt(count)), rows: Math.ceil(count / Math.ceil(Math.sqrt(count))) };
  const { rows, columns } = grid;
  const emptyCells = rows * columns - count;
  const panels = scenes.map((scene, index) => [
    "PANEL " + (index + 1),
    "Scene purpose: " + scene.objective,
    "Visual action: " + scene.visualDescription,
    "Framing and camera: " + scene.shotSize + "; " + scene.cameraMovement,
    "Lighting and mood: " + scene.lighting + "; " + scene.mood,
    "Main action: " + scene.action,
    "Reference assets: " + (scene.referenceAssets.join(", ") || "Use only the defined visual bible and the supplied reference images.")
  ].join("\n")).join("\n\n");

  return [
    "GENERATE THE STORYBOARD IMAGE NOW.",
    "Create exactly " + count + " distinct storyboard panels in one clean contact sheet, arranged in a " + rows + " row by " + columns + " column grid. Do not respond with a written plan.",
    emptyCells > 0 ? "The grid has " + emptyCells + " unused cell(s). Leave those cell(s) completely blank with only the neutral background and no panel border, subject, object, label, or extra action." : "Every grid cell must contain exactly one of the authored panels.",
    "",
    "PROJECT",
    storyboard.projectTitle || form.topic,
    "Story logline: " + storyboard.logline,
    "Target platform and frame shape: " + form.platform + ", " + form.aspectRatio,
    "Visual style: " + form.visualStyle,
    "",
    "VISUAL BIBLE",
    storyboard.visualBible,
    "",
    "CONTINUITY RULES",
    ...(storyboard.continuityRules.length ? storyboard.continuityRules.map((rule) => "- " + rule) : ["- Preserve the same recurring character appearance, wardrobe, props, environment, and lighting logic across panels."]),
    "",
    "PANEL CONTENT, IN EXACT ORDER",
    panels,
    "",
    "LAYOUT AND STORY RULES",
    "- Output exactly " + count + " panels. Use clear, even gutters and a consistent panel size. Read panels from left to right and top to bottom.",
    "- Do not invent additional panels to fill the layout. Any unused grid cell must remain completely empty.",
    "- Every panel must depict only the action and story state specified for its corresponding scene. Do not add unrequested scenes, characters, props, actions, or filler beats.",
    "- Preserve recurring subjects using consistent face, age, hair, wardrobe, body proportions, prop design, and environment. If a reference image is supplied, treat it as the visual source of truth.",
    "- Give each panel a clear focal point and distinct readable composition. Keep panels visually separate; do not merge them into one continuous panoramic scene.",
    "- No visible text, captions, subtitles, watermarks, panel numbers, labels, logos, interface text, or decorative lettering inside the image. Add exact text later in editing.",
    "- Do not include timestamps, camera instructions, or production notes as visible graphic elements.",
    "- Keep hands, fingers, keyboards, screens, and physical interactions plausible. Do not invent website UI; use authentic screenshots for accurate product interfaces.",
    "",
    "NEGATIVE GUIDANCE",
    storyboard.globalNegativePrompt || "Avoid inconsistent faces or wardrobe, duplicate people, malformed hands, extra fingers, broken keyboards, illegible text, fake website interfaces, fused panels, missing gutters, watermarks, flicker-like artifacts, and unrequested story events.",
    "",
    "This contact sheet is a visual reference for planning separately generated clips. It is not the finished video."
  ].join("\n");
}
