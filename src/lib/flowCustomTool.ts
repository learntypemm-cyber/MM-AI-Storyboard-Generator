import type { VideoForm } from "../types";

export interface FlowToolReference {
  code: string;
  id: string;
  kind: "character" | "background" | "prop";
  title: string;
  aspectRatio: "16:9";
  imagePrompt: string;
  usedInScenes: number[];
}

export interface FlowToolShot {
  shotNumber: number;
  title: string;
  durationSeconds: number;
  openingImagePrompt: string;
  videoPrompt: string;
  voiceover: string;
  sfx: string;
  backgroundMusic: string;
}

export interface FlowToolScene {
  sceneNumber: number;
  id: string;
  title: string;
  durationSeconds: number;
  aspectRatio: VideoForm["aspectRatio"];
  flowModel: VideoForm["flowModel"];
  preparationMode: "image-to-video" | "text-to-video";
  referenceCodes: string[];
  backgroundAngle: "A" | "B" | "C" | "D";
  handoffToNext: "CUT" | "CONTINUATION";
  startFromPreviousSceneNumber: number | null;
  openingImagePrompt: string;
  videoPrompt: string;
  voiceover: string;
  caption: string;
  sfx: string;
  backgroundMusic: string;
  transition: string;
  shots?: FlowToolShot[];
}

export interface FlowToolBRoll {
  code: string;
  bRollNumber: number;
  targetSceneNumber: number | null;
  category: string;
  title: string;
  purpose: string;
  durationSeconds: number;
  aspectRatio: VideoForm["aspectRatio"];
  flowModel: VideoForm["flowModel"];
  preparationMode: "image-to-video" | "text-to-video";
  referenceCodes: string[];
  openingImagePrompt: string;
  videoPrompt: string;
  sfx: string;
  negativePrompt: string;
}

export interface FlowToolBundle {
  schema: "myanmar-storyboard-flow-bundle/v1";
  projectTitle: string;
  logline: string;
  aspectRatio: VideoForm["aspectRatio"];
  flowModel: VideoForm["flowModel"];
  visualStyle: VideoForm["visualStyle"];
  visualSubStyle?: string;
  customVisualStyle?: string;
  visualBible: string;
  continuityRules: string[];
  globalNegativePrompt: string;
  references: FlowToolReference[];
  scenes: FlowToolScene[];
  bRolls?: FlowToolBRoll[];
}

export function flowCustomToolBuilderPrompt(): string {
  return [
    "Build a reusable step-by-step production mini-app called \"Storyboard Runner\" that imports a JSON storyboard bundle and guides me to generate every asset one by one into my active Flow project library.",
    "",
    "1. INPUT & PARSING",
    "- Show a JSON file upload dropzone (.json) AND a pasteable JSON textarea with a \"Load Storyboard\" button.",
    "- Parse the schema \"myanmar-storyboard-flow-bundle/v1\" containing: projectTitle, aspectRatio, flowModel, visualBible, references[] (code, kind, title, aspectRatio, imagePrompt, usedInScenes), scenes[] (sceneNumber, title, durationSeconds, aspectRatio, preparationMode, referenceCodes, backgroundAngle, handoffToNext, startFromPreviousSceneNumber, openingImagePrompt, videoPrompt, voiceover, caption, sfx, backgroundMusic, optional shots[]), and optional bRolls[] (code, bRollNumber, targetSceneNumber, category, title, purpose, durationSeconds, aspectRatio, preparationMode, referenceCodes, openingImagePrompt, videoPrompt, sfx, negativePrompt).",
    "- Validate JSON clearly and display a clean top progress tracker across stages: Stage 1 References (done/total), Stage 2 Opening Frames (done/total), Stage 3 Scene Videos (done/total), and Stage 4 B-Roll Cutaways (done/total, shown whenever bRolls[] is present).",
    "- Include a left checklist sidebar listing every Reference (C01, B01, etc.), every Scene (Scene 01..N), and every B-Roll Cutaway (BR01..N when present) with status icons (Pending, Generating, Approved) so I can jump to any item and redo it without losing approved outputs.",
    "",
    "2. STEP-BY-STEP EXECUTION (ONE ITEM AT A TIME — NEVER BATCH-RUN BLINDLY)",
    "- Stage 1 — References (one by one):",
    "  * Display the active reference code (e.g. C01), kind (character/background/prop), title, usedInScenes, and an editable prompt box prefilled with imagePrompt.",
    "  * Provide a \"Generate Reference Image\" button (always 16:9) AND a \"Pick / Upload Existing Image\" option so I can reuse an image already in my library.",
    "  * Preview the generated image with \"Regenerate\" and \"Approve & Next\" buttons. Store approved reference images keyed by their reference code (e.g. C01, B01) and save them to the Flow project library.",
    "",
    "- Stage 2 — Scene Opening Frames (one by one):",
    "  * Automatically attach all approved Stage 1 reference images matching scene.referenceCodes and show their thumbnails so I can verify character/location consistency.",
    "  * If scene.startFromPreviousSceneNumber is set (CONTINUATION scene), default to a toggle \"Reuse Previous Scene Final Frame\" (so I do not waste an unnecessary image generation), while still letting me optionally generate a fallback opening frame.",
    "  * Otherwise show the editable openingImagePrompt, backgroundAngle badge (A/B/C/D), and a \"Generate Opening Frame\" button using scene.aspectRatio + the attached reference images.",
    "  * Preview the result with \"Regenerate\" and \"Approve & Next\" buttons and save approved frames to the project library.",
    "",
    "- Stage 3 — Scene Videos (one by one):",
    "  * For each scene, automatically bind its approved Opening Frame as the Start Frame (or for CONTINUATION scenes, extract/use the final frame of the previously approved scene video when available).",
    "  * Show the editable videoPrompt, target durationSeconds, aspectRatio, and a compact production notes box displaying voiceover (preserve Burmese dialogue text verbatim) and sfx (strictly no on-screen text and no background music/score).",
    "  * If scene.preparationMode is \"image-to-video\", run image-to-video with the bound Start Frame; if \"text-to-video\", run text-to-video. If optional shots[] exist on a scene, allow stepping through each shot in order.",
    "  * Provide \"Generate Video Clip\", inline video playback, \"Regenerate\", and \"Approve & Next Scene\" buttons. Save every generated clip to the Flow project library labeled with the project title and Scene number.",
    "",
    "- Stage 4 — B-Roll Cutaways (one by one, shown when bRolls[] is non-empty):",
    "  * Display the B-roll code (e.g. BR01), category badge (insert/atmosphere/action/transition/reaction), targetSceneNumber (which main scene it inserts over), purpose, and auto-attached Stage 1 references matching referenceCodes.",
    "  * Allow optional \"Generate Opening Frame\" using openingImagePrompt before video, or direct text-to-video / image-to-video using the editable videoPrompt and target durationSeconds.",
    "  * Save approved B-roll clips labeled with the project title, BR code, and target Scene number for clean editing cutaways.",
    "",
    "3. BILINGUAL UI (MYANMAR & ENGLISH)",
    "- Include a clean top-right UI language toggle (`EN | မြန်မာ`) inside Storyboard Runner so the operator can switch all labels, stage titles, instructions, and status badges between English and Burmese (Myanmar) at any time.",
    "- Regardless of UI language, keep imagePrompt, openingImagePrompt, and videoPrompt in English for generation, always preserve Burmese voiceover text verbatim (spoken audio only — never burned-in subtitles), and strictly enforce zero subtitles, zero captions, zero on-screen text, and zero background music, musical scores, or instrumental tracks in every generated image and video clip.",
    "",
    "4. UX & RELIABILITY",
    "- Never auto-spend credits on all scenes at once; always wait for my click on \"Generate\" or \"Approve & Next\" for each step.",
    "- Keep all prompts editable right before generation, preserve progress in local state if I switch between stages, and provide a final summary screen showing all approved Reference images, Opening Frames, Video Clips, and B-Roll Cutaways in exact order.",
  ].join("\n");
}
