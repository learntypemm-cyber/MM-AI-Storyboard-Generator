import { materializeFullPrompts, scenePromptSource } from "./lib/fullPrompts";
import ScreenplayStudio from "./components/ScreenplayStudio";
import { screenplayChoicesSchema, screenplayRepairSchema, screenplayRequest, screenplayCompletionRequest, screenplayRepairRequest, screenplayCompletenessIssues, requiredScreenplaySceneCount, normalizeExistingScreenplay, screenplaySceneCount, pipelineCurrent, scriptSource, inventorySource, inventoryApproved } from "./lib/screenplayWorkflow";
import { formatUserFacingError } from "./lib/errorFormat";
import {
  hasSavedProjectsOverflow,
  loadProjectsFromIdb,
  mergeSavedProjectLists,
  persistCurrentProjectToLocalStorage,
  persistSavedProjectsToLocalStorage,
  saveProjectsToIdb,
} from "./lib/projectLibraryStorage";
import BurmeseDraftEditor from "./components/BurmeseDraftEditor";
import BRollPanel from "./components/BRollPanel";
import FlowProgressBar from "./components/FlowProgressBar";
import SaveStyleLockBar from "./components/SaveStyleLockBar";
import ShotBreakdownStudio from "./components/ShotBreakdownStudio";
import VisualStyleStudio from "./components/VisualStyleStudio";
import { applyGeneratedBRollsToBoard, bRollRequest } from "./lib/bRoll";
import { resetFlowChecklist, toggleReferenceFlowDone, toggleSceneFlowDone } from "./lib/flowChecklist";
import { copyToClipboard } from "./lib/clipboard";
import FloatingToast from "./components/FloatingToast";
import { applyBriefTemplate, QUICK_BRIEF_TEMPLATES, type QuickBriefTemplateId } from "./lib/briefTemplates";
import { collectPretranslatedReferences, draftSource, translatedBoard, translationPayload, translationPrompt, validateTranslation } from "./lib/draftTranslation";
import { sceneDetailRequirements } from "./lib/promptGuidance";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  AlertCircle, ArrowLeft, Check, CheckCircle2, ChevronDown, ChevronRight, MoreHorizontal,
  Clapperboard, Copy, Download, Film, FolderOpen,
  LayoutDashboard, Loader2, Plus, RefreshCw, RotateCcw, Save, Settings,
  Sparkles, Trash2, Upload, X, Zap, Clock3, ArrowUp, ArrowDown, Lock, Unlock, History,
} from "lucide-react";
import type { GeminiModelCheck, GeminiModelOption } from "./lib/gemini";
import {
  DEFAULT_GEMINI_MODEL, OPENROUTER_MODEL_PRESETS, PROMPT_MODEL_PRESETS, RADIUM_MODEL_PRESETS, fetchGeminiStatus, generateJson,
  isAbortError, isOpenRouterModelId, isPaidOnlyGeminiModel, isRadiumModelId, listGeminiModels, pickRecommendedGeminiModel,
  probeGeminiModel, resolveStoredGeminiModel, testGeminiModel,
} from "./lib/gemini";
import { assetAsReference, assetHandle, promptWithReferences, readAssets, removeAssets, sceneReferences, writeAssets } from "./lib/assetStore";
import { prepareAutomaticAssets, referenceImagePrompt, referencePromptPack } from "./lib/automaticAssets";
import { sceneBackground, referenceCode, sceneReferenceList, scenePreparationMode, sceneImagePrompt, sceneVideoPrompt, completePromptTextForExport, flowCustomToolBuilderPrompt, flowToolBundleJson, promptPackageZip } from "./lib/promptPackage";
import { deleteReferences, loadReferences, saveReferences } from "./lib/projectMedia";
import { prepareReferenceImage } from "./lib/imageUpload";
import { checkpoint, deleteScene, patchScene, popUndoVersion, reorderScene, sceneRepairPatch } from "./lib/boardEditing";
import { createArchive, readArchive, presetSchema, savedStyleSchema } from "./lib/projectArchive";
import { flowCompatibilityWarning } from "./lib/flowProduction";
import { adjacentScenes, linkAdjacentScenes, sceneNeighborSummary, sharesBackgroundReference } from "./lib/sceneContinuity";
import { analyzeStoryboardSceneMerges, maxFlowClipDuration, streamlineStoryboardScenes } from "./lib/sceneMerge";
import { downloadText, fileSlug, storyboardMarkdown } from "./lib/export";
import { readStoredUiLanguage, saveUiLanguage, UI_COPY, type UiLanguage } from "./lib/i18n";
import { describeBusyTask, formatElapsedTime } from "./lib/busyStatus";
import { applySavedStylePreset, buildSavedStylePreset, normalizeVisualSubStyle, resolveVisualStyleSummary } from "./lib/visualStyles";
import type {
  BoardVersion, ImageAsset, ProductionPreset, FlowModel, GenerationMode, Language, Platform, ReferenceImage, SavedProject,
  SavedStylePreset, Scene, Storyboard, ScreenplayWorkflow, VideoForm, VisualStyle,
} from "./types";

const STORAGE = {
  model: "mm-storyboard-gemini-model",
  saved: "mm-storyboard-saved-projects", current: "mm-storyboard-current",
  savedStyles: "mm-storyboard-saved-styles",
};
const DEFAULT_GOAL_EN = "Turn the topic into a clear, engaging short video";
const DEFAULT_GOAL_MY = "အကြောင်းအရာကို ရှင်းလင်းဆွဲဆောင်မှုရှိသော ဗီဒီယိုတိုတစ်ပုဒ်အဖြစ် ဖန်တီးရန်";
const DEFAULT_AUDIENCE_EN = "Myanmar-speaking viewers";
const DEFAULT_AUDIENCE_MY = "မြန်မာစကားပြော ကြည့်ရှုသူ ပရိသတ်";

const DEFAULT_FORM: VideoForm = {
  topic: "",
  goal: DEFAULT_GOAL_EN,
  platform: "Facebook Reels", targetDuration: 30, language: "Burmese",
  audience: DEFAULT_AUDIENCE_EN, visualStyle: "3D animation",
  visualSubStyle: undefined,
  customVisualStyle: undefined,
  lockedVisualBible: undefined,
  aspectRatio: "9:16", flowModel: "Veo 3.1 Fast", generationMode: "Text to Video",
  clipDuration: 8,
  audioPolicy: "Natural Burmese voiceover and realistic ambient sound effects (SFX) only. Strictly NO background music, NO musical score, NO instrumental track.",
  textPolicy: "Strictly NO subtitles, NO captions, NO on-screen text, and NO watermarks anywhere in the video.",
  referenceNotes: "",
  referenceImages: [],
};
const LEGACY_DEFAULT_AUDIO_POLICY = "Natural Burmese voiceover, subtle upbeat background music, scene-appropriate sound effects";
const FLOW_MODELS: FlowModel[] = ["Veo 3.1 Fast", "Veo 3.1 Lite", "Veo 3.1 Quality", "Gemini Omni Flash 1.1"];
const MODES: GenerationMode[] = ["Text to Video", "First Frame", "First and Last Frame", "References to Video", "Video Edit", "Extend"];
const STYLES: VisualStyle[] = ["Realistic tutorial", "Cinematic live action", "3D animation", "2D motion graphics", "Presenter-led", "Fast-paced social video"];
const PLATFORMS: Platform[] = ["TikTok", "Facebook Reels", "Facebook Video", "YouTube Shorts", "YouTube"];
const defaultAspectRatioForPlatform = (platform: Platform): VideoForm["aspectRatio"] =>
  platform === "YouTube" || platform === "Facebook Video" ? "16:9" : "9:16";
const normalizeAspectRatio = (value: unknown, platform?: Platform): VideoForm["aspectRatio"] => {
  if (value === "9:16" || value === "16:9") return value;
  if (value === "1:1") return "9:16";
  return platform ? defaultAspectRatioForPlatform(platform) : "9:16";
};
const normalizeLoadedForm = (
  raw: Partial<Omit<VideoForm, "aspectRatio">> & { aspectRatio?: unknown } | undefined,
  referenceImages: ReferenceImage[] = [],
): VideoForm => {
  const merged = { ...DEFAULT_FORM, ...raw, referenceImages };
  const upgradedAudioPolicy = merged.audioPolicy.trim() === LEGACY_DEFAULT_AUDIO_POLICY
    ? DEFAULT_FORM.audioPolicy
    : merged.audioPolicy;
  return {
    ...merged,
    visualSubStyle: normalizeVisualSubStyle(merged.visualStyle, merged.visualSubStyle),
    customVisualStyle: (merged.customVisualStyle || "").trim() ? merged.customVisualStyle : undefined,
    lockedVisualBible: (merged.lockedVisualBible || "").trim() ? merged.lockedVisualBible : undefined,
    audioPolicy: upgradedAudioPolicy,
    aspectRatio: normalizeAspectRatio(raw?.aspectRatio ?? merged.aspectRatio, merged.platform),
  };
};
const isFatalBatchApiError = (caught: unknown): boolean => {
  const message = caught instanceof Error ? caught.message : String(caught || "");
  return /\b(401|403|429|503)\b|api\s*key|unconfigured|unauthorized|forbidden|permission|quota|rate\s*limit|resource_exhausted|overloaded|high demand|failed to fetch|network\s*error|networkerror|timed?\s*out|abort/i.test(message);
};
const LANGUAGES: Language[] = ["Burmese", "English", "Burmese + English"];

const makeId = () => Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
const stripImages = (form: VideoForm): SavedProject["form"] => {
  const { referenceImages: _ignored, ...rest } = form;
  return rest;
};
function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) as T : fallback;
  } catch { return fallback; }
}

function buildSceneRepairPrompt(form: VideoForm, scene: Scene, storyboard: Storyboard, screenplay?: ScreenplayWorkflow): string {
  const neighbors = sceneNeighborSummary(scene, storyboard);
  const selectedScript = screenplay?.choices.find((choice) => choice.id === screenplay.selectedId);
  const inventoryScene = screenplay?.inventory?.scenes.find((item) => item.id === scene.id);
  return [
    'Return valid JSON only with one object under the key "scene". Improve the scene prompt to be self-contained, visually precise, practical for Google Flow, and consistent with the project and its neighboring scenes.',
    "Topic: " + form.topic,
    "Project title: " + (storyboard.projectTitle || form.topic),
    "Logline: " + storyboard.logline,
    "Visual bible: " + storyboard.visualBible,
    "Continuity rules: " + storyboard.continuityRules.join(" | "),
    selectedScript ? "Approved screenplay title: " + selectedScript.title : "",
    inventoryScene ? "Approved inventory scene: " + JSON.stringify(inventoryScene) : "",
    "Target language: " + form.language, "Aspect ratio: " + form.aspectRatio,
    "Flow model/mode/clip length: " + form.flowModel + " / " + form.generationMode + " / " + form.clipDuration + "s",
    "Reference notes: " + form.referenceNotes,
    "Neighboring scenes (for exact visual & editorial continuity — never reference them vaguely, repeat concrete visual facts): " + JSON.stringify(neighbors),
    "Current scene JSON: " + JSON.stringify(scene),
    resolveVisualStyleSummary(form).combinedPromptRule,
    "Audio policy: " + form.audioPolicy + ". Text policy: " + form.textPolicy,
    sceneDetailRequirements,
    'Retain the same scene number and core story purpose, but fix ambiguity and generic actions. Create an English standalone flowPrompt starting exactly with "NO TEXT IN THE IMAGE." and explicitly composing for ' + form.aspectRatio + ' framing (' + form.platform + '). Include full opening and final frames that bridge cleanly from neighbors.previousScene.finalFrame (matching it explicitly when previousScene.handoff is CONTINUATION) and into neighbors.nextScene.openingFrame. Never refer to other scenes vaguely, NEVER include captions, subtitles, or on-screen text anywhere, NEVER include background music, musical scores, or instrumental tracks anywhere, never invent website UI, and always set onscreenText to "" and backgroundMusic to "". Voiceover stays in ' + form.language + ' (spoken audio only).',
    "Keep flowPrompt time-coded from 00:00 to durationSeconds with camera framing, active camera movement (never passive 'Static locked-off'), named action and named background / rotated A-D angle per beat. Give this scene a unique beat-specific title rather than repeating a location heading. Include backgroundAngle (rotate across A/B/C/D when sharing location across CUTs), realistic ambient sfx (no music/scores), and an outgoing handoff to the next scene (use CUT if nextScene is null). Judge as a director whether this scene needs 1 continuous moving shot or 2 contrasting shots/angles: for clips 5s or longer with dialogue, reaction, or prop details, strongly prefer a clean cut to a second angle (e.g. medium/wide -> reaction close-up or detail insert), and reserve 1 unbroken shot for active continuous camera motion. Describe framing and any cut naturally without writing literal 'Shot 1', 'Shot 2' or 'Scene 1' labels. Labels and timestamps must not appear in the rendered video.",
    'Return the full Scene fields: sceneNumber,title,durationSeconds,objective,visualDescription,shotSize,cameraMovement,lighting,mood,action,flowPrompt,voiceover,onscreenText,audioNotes,transition,referenceAssets,negativePrompt,openingFrame,finalFrame,handoff,backgroundAngle,sfx,backgroundMusic (keep onscreenText "" and backgroundMusic ""). Shape: {"scene":{...}}.'
  ].filter(Boolean).join("\n");
}

function collectReferencedAssetIds(
  records: Array<{ storyboard: Storyboard | null; screenplay?: ScreenplayWorkflow; history?: BoardVersion[] }>,
): Set<string> {
  const ids = new Set<string>();
  const addBoard = (board: Storyboard | null | undefined) => {
    if (!board) return;
    for (const scene of board.scenes) {
      for (const id of scene.assetIds || []) ids.add(id);
    }
    for (const ref of board.referencePlan || []) ids.add(ref.id);
  };
  for (const record of records) {
    addBoard(record.storyboard);
    for (const ref of record.screenplay?.inventory?.references || []) ids.add(ref.id);
    for (const version of record.history || []) addBoard(version.storyboard);
  }
  return ids;
}

function promptCompletenessIssues(scene: Scene): string[] {
  const prompt = (scene.flowPrompt || "").trim();
  const words = prompt.split(/\s+/).filter(Boolean).length;
  const ranges = prompt.match(/\b\d{2}:\d{2}\s*[-–]\s*\d{2}:\d{2}\b/g) || [];
  const firstLine = prompt.split(/\r?\n/).map((line) => line.trim()).find(Boolean) || "";
  const issues: string[] = [];
  if (words < 80) issues.push("Flow prompt is too short");
  if (!/^(NO TEXT IN THE IMAGE\.|NO VISIBLE TEXT\.|INTENTIONAL TEXT IN THE IMAGE:\s*\S)/i.test(firstLine)) issues.push("Missing first-line text policy");
  if (!/opening frame|first frame/i.test(prompt)) issues.push("Missing opening-frame direction");
  if (!/final frame|last frame/i.test(prompt)) issues.push("Missing final-frame direction");
  if (ranges.length < 2 || !/00:00\s*[-–]/.test(prompt)) issues.push("Missing chronological time-coded action beats");
  const endTime = String(Math.floor(scene.durationSeconds / 60)).padStart(2, "0") + ":" + String(Math.floor(scene.durationSeconds % 60)).padStart(2, "0");
  if (!prompt.includes(endTime)) issues.push("Time-coded action does not reach the clip end");
  const required: Array<[string, string | undefined]> = [
    ["title", scene.title], ["objective", scene.objective], ["visual description", scene.visualDescription],
    ["shot size", scene.shotSize], ["camera movement", scene.cameraMovement], ["lighting", scene.lighting],
    ["mood", scene.mood], ["action", scene.action], ["audio direction", scene.audioNotes],
    ["opening frame", scene.openingFrame], ["final frame", scene.finalFrame], ["negative prompt", scene.negativePrompt],
    ["sound effects direction", scene.sfx],
  ];
  for (const [label, value] of required) if (!value?.trim()) issues.push("Missing " + label);
  return issues;
}

/** Fix trivial missing policy/frame headings locally before burning a second API retry call. */
function normalizeRegeneratedScene(candidate: Scene): Scene {
  let prompt = (candidate.flowPrompt || "").trim();
  if (!prompt) return candidate;
  const firstLine = prompt.split(/\r?\n/).map((line) => line.trim()).find(Boolean) || "";
  if (!/^(NO TEXT IN THE IMAGE\.|NO VISIBLE TEXT\.|INTENTIONAL TEXT IN THE IMAGE:\s*\S)/i.test(firstLine)) {
    prompt = "NO TEXT IN THE IMAGE.\n" + prompt;
  }
  if (!/opening frame|first frame/i.test(prompt) && candidate.openingFrame.trim()) {
    prompt = prompt + "\nOpening frame: " + candidate.openingFrame.trim();
  }
  if (!/final frame|last frame/i.test(prompt) && candidate.finalFrame.trim()) {
    prompt = prompt + "\nFinal frame: " + candidate.finalFrame.trim();
  }
  const cleanedOnscreenText = "";
  const cleanedBackgroundMusic = "";
  return prompt === candidate.flowPrompt
    && candidate.onscreenText === cleanedOnscreenText
    && (candidate.backgroundMusic ?? "") === cleanedBackgroundMusic
    ? candidate
    : { ...candidate, flowPrompt: prompt, onscreenText: cleanedOnscreenText, backgroundMusic: cleanedBackgroundMusic };
}

function buildBatchSceneRepairPrompt(
  form: VideoForm,
  batch: Scene[],
  storyboard: Storyboard,
  screenplay?: ScreenplayWorkflow,
): string {
  const selectedScript = screenplay?.choices.find((choice) => choice.id === screenplay.selectedId);
  return [
    'Return valid JSON only with one key "scenes": {"scenes":[{id,sceneNumber,title,durationSeconds,objective,visualDescription,shotSize,cameraMovement,lighting,mood,action,flowPrompt,voiceover,onscreenText,audioNotes,transition,referenceAssets,negativePrompt,openingFrame,finalFrame,handoff,backgroundAngle,sfx,backgroundMusic}]}.',
    "Improve ALL listed scenes in ONE batch request to save API calls while chaining consecutive scenes cleanly from openingFrame to finalFrame.",
    "Preserve every scene's exact id and sceneNumber in the exact same order. Do not omit or merge scenes.",
    "Topic: " + form.topic,
    "Project title: " + (storyboard.projectTitle || form.topic),
    "Logline: " + storyboard.logline,
    "Visual bible: " + storyboard.visualBible,
    "Continuity rules: " + storyboard.continuityRules.join(" | "),
    selectedScript ? "Approved screenplay title: " + selectedScript.title : "",
    "Target language: " + form.language + " | Aspect ratio: " + form.aspectRatio,
    resolveVisualStyleSummary(form).combinedPromptRule,
    "Flow model/mode/clip length: " + form.flowModel + " / " + form.generationMode + " / " + form.clipDuration + "s",
    "Audio policy: " + form.audioPolicy + " | Text policy: " + form.textPolicy,
    "Reference notes: " + form.referenceNotes,
    sceneDetailRequirements,
    'For EVERY scene: return a standalone English flowPrompt (100-180 words) starting with "NO TEXT IN THE IMAGE.", explicitly stating ' + form.aspectRatio + ' framing (' + form.platform + '), contiguous time-coded beats from 00:00 to durationSeconds, active camera choreography (never default consecutive scenes to passive "Static"), explicit Opening frame and Final frame, realistic ambient sfx, rotated backgroundAngle (A/B/C/D across same-location CUTs so rooms never stay locked on A->A->A), unique beat-specific title, and handoff (CUT on the final scene of the project). NEVER include captions, subtitles, or on-screen text anywhere, NEVER include background music, musical scores, or instrumental tracks anywhere, and always set onscreenText to "" and backgroundMusic to "". For 5s+ beats with dialogue/reaction/detail, strongly prefer 2 contrasting shots/angles inside flowPrompt without writing literal "Shot 1"/"Shot 2" labels. Keep voiceover in ' + form.language + " (spoken audio only).",
    "SCENES TO IMPROVE (with neighbor context):",
    JSON.stringify(batch.map((item) => ({
      scene: item,
      neighbors: sceneNeighborSummary(item, storyboard),
      inventoryScene: screenplay?.inventory?.scenes.find((inv) => inv.id === item.id),
    }))),
  ].filter(Boolean).join("\n");
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="field"><span className="field-label">{label}</span>{children}{hint && <span className="field-hint">{hint}</span>}</label>;
}

function App() {
  const [projectId, setProjectId] = useState(() => readLocal<{ projectId?: string }>(STORAGE.current, {}).projectId || makeId());
  const [history, setHistory] = useState<BoardVersion[]>(() => readLocal<{ history?: BoardVersion[] }>(STORAGE.current, {}).history || []);
  const [assets, setAssets] = useState<ImageAsset[]>([]);
  const [selectedSceneIds, setSelectedSceneIds] = useState<string[]>([]);
  const [versionId, setVersionId] = useState("");
  const [presetName, setPresetName] = useState("");
  const [presets, setPresets] = useState<ProductionPreset[]>(() =>
    readLocal<ProductionPreset[]>("mm-storyboard-presets", []).flatMap((item) => {
      const parsed = presetSchema.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    }),
  );
  const [savedStyles, setSavedStyles] = useState<SavedStylePreset[]>(() =>
    readLocal<SavedStylePreset[]>(STORAGE.savedStyles, []).flatMap((item) => {
      const parsed = savedStyleSchema.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    }),
  );
  const [hydrated, setHydrated] = useState(false);
  const [mediaReady, setMediaReady] = useState(false);
  const stopAssets = useRef(false);
  const [assetProgress, setAssetProgress] = useState("");
  const lastEdit = useRef({ label: "", time: 0 });
  const [form, setForm] = useState<VideoForm>(() => {
    const initialUi = readStoredUiLanguage();
    return initialUi === "my"
      ? { ...DEFAULT_FORM, goal: DEFAULT_GOAL_MY, audience: DEFAULT_AUDIENCE_MY }
      : DEFAULT_FORM;
  });
  const [geminiModel, setGeminiModel] = useState(() => {
    try {
      const stored = localStorage.getItem(STORAGE.model);
      const resolved = resolveStoredGeminiModel(stored);
      if (stored && stored.trim() !== resolved) localStorage.setItem(STORAGE.model, resolved);
      return resolved;
    } catch { return DEFAULT_GEMINI_MODEL; }
  });
  const [modelDraft, setModelDraft] = useState(geminiModel);
  const [modelOptions, setModelOptions] = useState<GeminiModelOption[]>([]);
  const [modelListError, setModelListError] = useState("");
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelRefresh, setModelRefresh] = useState(0);
  const [modelChecks, setModelChecks] = useState<GeminiModelCheck[]>([]);
  const [checkingModels, setCheckingModels] = useState(false);
  const [modelCheckProgress, setModelCheckProgress] = useState(0);
  const [geminiStatus, setGeminiStatus] = useState<"checking" | "ready" | "unconfigured" | "unreachable">("checking");
  const [serverProviders, setServerProviders] = useState<{ gemini: boolean; radium: boolean; openrouter: boolean }>({ gemini: false, radium: false, openrouter: false });
  const [screenplay, setScreenplay] = useState<ScreenplayWorkflow | undefined>();
  const [existingScreenplayDraft, setExistingScreenplayDraft] = useState("");
  const [existingScreenplayTitle, setExistingScreenplayTitle] = useState("");
  const [storyboard, setStoryboard] = useState<Storyboard | null>(null);
  const [savedProjects, setSavedProjects] = useState<SavedProject[]>(() => readLocal(STORAGE.saved, []));
  const [libraryReady, setLibraryReady] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [testingGemini, setTestingGemini] = useState(false);
  const [geminiTestResult, setGeminiTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const modelCheckControllerRef = useRef<AbortController | null>(null);
  const modelTestControllerRef = useRef<AbortController | null>(null);
  const cancelModelChecks = useCallback(() => {
    modelCheckControllerRef.current?.abort();
    modelCheckControllerRef.current = null;
    setCheckingModels(false);
  }, []);
  const cancelModelTest = useCallback(() => {
    modelTestControllerRef.current?.abort();
    modelTestControllerRef.current = null;
    setTestingGemini(false);
  }, []);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [confirmDeleteProjectId, setConfirmDeleteProjectId] = useState<string | null>(null);
  const [pendingDeleteScene, setPendingDeleteScene] = useState<Scene | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [busySeconds, setBusySeconds] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [recoveryNote, setRecoveryNote] = useState<{ requestedModel: string; modelUsed: string; reason: "timeout" | "overload" } | null>(null);
  const [copied, setCopied] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [activeTemplateId, setActiveTemplateId] = useState<QuickBriefTemplateId | null>(null);
  const [uiLang, setUiLang] = useState<UiLanguage>(() => readStoredUiLanguage());
  const t = UI_COPY[uiLang];
  const changeUiLang = (next: UiLanguage) => {
    setUiLang(next);
    saveUiLanguage(next);
    setForm((current) => ({
      ...current,
      goal:
        next === "my" && current.goal === DEFAULT_GOAL_EN
          ? DEFAULT_GOAL_MY
          : next === "en" && current.goal === DEFAULT_GOAL_MY
            ? DEFAULT_GOAL_EN
            : current.goal,
      audience:
        next === "my" && current.audience === DEFAULT_AUDIENCE_EN
          ? DEFAULT_AUDIENCE_MY
          : next === "en" && current.audience === DEFAULT_AUDIENCE_MY
            ? DEFAULT_AUDIENCE_EN
            : current.audience,
    }));
  };
  const [step, setStep] = useState<"brief" | "screenplay" | "storyboard">("brief");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [inspectorSceneId, setInspectorSceneId] = useState<string | null>(null);
  const [storyboardView, setStoryboardView] = useState<"scenes" | "shots" | "broll">("scenes");
  const [activeBRollId, setActiveBRollId] = useState<string | null>(null);
  const refsDrawerRef = useRef<HTMLDetailsElement | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);
  const acquireAiSignal = useCallback((): AbortSignal => {
    aiAbortRef.current?.abort();
    const controller = new AbortController();
    aiAbortRef.current = controller;
    return controller.signal;
  }, []);
  const cancelAiWork = useCallback(() => {
    stopAssets.current = true;
    if (aiAbortRef.current) {
      aiAbortRef.current.abort();
      aiAbortRef.current = null;
    }
    setBusy(null);
    setAssetProgress("");
    setError("");
    setNotice(uiLang === "my" ? "AI လုပ်ဆောင်မှုကို ရပ်တန့်လိုက်ပါပြီ။" : "Cancelled AI generation.");
  }, [uiLang]);
  const inspectorScene = storyboard?.scenes.find((scene) => scene.id === inspectorSceneId) || storyboard?.scenes[0] || null;
  const inspectorIndex = storyboard && inspectorScene ? storyboard.scenes.findIndex(scene => scene.id === inspectorScene.id) : -1;
  const navigateStudio = (next: "brief" | "screenplay" | "storyboard") => { setStep(next); setMobileNavOpen(false); };

  useEffect(() => {
    if (!busy) {
      setBusySeconds(0);
      return;
    }
    setBusySeconds(0);
    const id = window.setInterval(() => {
      setBusySeconds((seconds) => seconds + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [busy]);

  useEffect(() => {
    if (!libraryOpen) setConfirmDeleteProjectId(null);
  }, [libraryOpen]);

  useEffect(() => {
    if (!settingsOpen && !libraryOpen && !mobileNavOpen && !pendingDeleteScene) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (pendingDeleteScene) setPendingDeleteScene(null);
      else if (settingsOpen) setSettingsOpen(false);
      else if (libraryOpen) setLibraryOpen(false);
      else if (mobileNavOpen) setMobileNavOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [settingsOpen, libraryOpen, mobileNavOpen, pendingDeleteScene]);

  const busySummary = useMemo(
    () =>
      describeBusyTask(busy, {
        uiLang,
        model: geminiModel.trim() || DEFAULT_GEMINI_MODEL,
        assetProgress,
        elapsedSeconds: busySeconds,
        promptMode: form.promptMode,
      }),
    [busy, uiLang, geminiModel, assetProgress, busySeconds, form.promptMode],
  );

  useEffect(() => {
    const handleFallback = (event: Event) => {
      const nextModel = (event as CustomEvent<string>).detail?.trim();
      if (!nextModel) return;
      setGeminiModel(nextModel);
      try { localStorage.setItem(STORAGE.model, nextModel); } catch { /* ignore storage quota errors */ }
    };
    const handleRecovered = (event: Event) => {
      const detail = (event as CustomEvent<{ requestedModel?: string; modelUsed?: string; reason?: "timeout" | "overload" }>).detail;
      if (!detail?.modelUsed) return;
      setRecoveryNote({
        requestedModel: detail.requestedModel || "",
        modelUsed: detail.modelUsed,
        reason: detail.reason === "overload" ? "overload" : "timeout",
      });
    };
    window.addEventListener("gemini-model-fallback", handleFallback);
    window.addEventListener("gemini-model-recovered", handleRecovered);
    return () => {
      window.removeEventListener("gemini-model-fallback", handleFallback);
      window.removeEventListener("gemini-model-recovered", handleRecovered);
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void fetchGeminiStatus(controller.signal)
      .then((status) => {
        if (controller.signal.aborted) return;
        setGeminiStatus(status.configured ? "ready" : "unconfigured");
        const hasGemini = status.geminiConfigured ?? status.configured;
        const hasRadium = Boolean(status.radiumConfigured);
        const hasOpenRouter = Boolean(status.openrouterConfigured);
        setServerProviders({
          gemini: hasGemini,
          radium: hasRadium,
          openrouter: hasOpenRouter,
        });
        if (status.configured && status.defaultModel) {
          setGeminiModel((current) => {
            const currentMatchesAvailable =
              (isRadiumModelId(current) && hasRadium)
              || (isOpenRouterModelId(current) && hasOpenRouter)
              || (!isRadiumModelId(current) && !isOpenRouterModelId(current) && hasGemini);
            return currentMatchesAvailable ? current : status.defaultModel;
          });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setGeminiStatus("unreachable");
      });
    return () => controller.abort();
  }, [settingsOpen, modelRefresh]);
  useEffect(() => {
    if (!settingsOpen) return;
    setModelDraft(geminiModel);
  }, [settingsOpen, geminiModel]);
  useEffect(() => {
    cancelModelChecks();
    cancelModelTest();
    if (!settingsOpen) return;
    const controller = new AbortController();
    setModelOptions([]); setModelListError(""); setLoadingModels(true);
    void listGeminiModels(controller.signal).then((options) => {
      if (controller.signal.aborted) return;
      setModelOptions(options);
      const recommended = pickRecommendedGeminiModel(options)?.id || options[0].id;
      setModelDraft((current) => options.some((item) => item.id === current) ? current : recommended);
    }).catch((caught) => {
      if (!controller.signal.aborted) setModelListError(caught instanceof Error ? caught.message : "Could not load models.");
    }).finally(() => { if (!controller.signal.aborted) setLoadingModels(false); });
    return () => {
      controller.abort();
      cancelModelChecks();
      cancelModelTest();
    };
  }, [settingsOpen, modelRefresh, cancelModelChecks, cancelModelTest]);
  const validModelSelection = Boolean(modelOptions.some((item) => item.id === modelDraft) && !loadingModels);
  const briefModelPresets = useMemo(() => {
    const presets = [];
    if (serverProviders.gemini) presets.push(...PROMPT_MODEL_PRESETS);
    if (serverProviders.radium) presets.push(...RADIUM_MODEL_PRESETS);
    if (serverProviders.openrouter) presets.push(...OPENROUTER_MODEL_PRESETS);
    if (!presets.length) presets.push(...PROMPT_MODEL_PRESETS);
    if (!serverProviders.radium && isRadiumModelId(geminiModel)) {
      presets.unshift(...RADIUM_MODEL_PRESETS);
    }
    if (!serverProviders.openrouter && isOpenRouterModelId(geminiModel)) {
      presets.unshift(...OPENROUTER_MODEL_PRESETS);
    }
    return presets;
  }, [serverProviders, geminiModel]);
  const quickPromptModels = useMemo(
    () => [...PROMPT_MODEL_PRESETS, ...RADIUM_MODEL_PRESETS, ...OPENROUTER_MODEL_PRESETS].filter((preset) =>
      modelOptions.some((item) => item.id === preset.id),
    ),
    [modelOptions],
  );
  const selectQuickBriefModel = (nextModel: string) => {
    const clean = nextModel.trim();
    if (!clean) return;
    setGeminiModel(clean);
    setModelDraft(clean);
    setRecoveryNote(null);
    try {
      localStorage.setItem(STORAGE.model, clean);
    } catch {
      setError(
        uiLang === "my"
          ? "ဘရောက်ဇာ Storage ပြည့်နေ၍ မော်ဒယ်ရွေးချယ်မှုကို ဒီအကြိမ်အတွက်သာ မှတ်ထားနိုင်ပါမယ်။ ZIP backup အရင်သိမ်းထားပါ။"
          : "Browser storage is full — model selection applies to this session only. Export a ZIP backup.",
      );
    }
  };
  const switchToFastModel = (targetModel: string, label: string) => {
    selectQuickBriefModel(targetModel);
    setError("");
    setNotice(
      uiLang === "my"
        ? `${label} သို့ ပြောင်းလဲသိမ်းဆည်းပြီးပါပြီ။ ထပ်မံစမ်းသပ်နိုင်ပါပြီ။`
        : `Switched to ${label}. Ready to retry.`,
    );
  };
  const isModelRecoveryError = Boolean(error && /timed?\s*out|high demand|overloaded|quota|rate limit|incomplete JSON|output token limit|output limit|Settings/i.test(error));

  const refreshAssets = () => { void readAssets().then(setAssets).catch((caught) => setError(caught instanceof Error ? caught.message : "Could not load assets.")); };
  useEffect(() => { refreshAssets(); window.addEventListener("assets-changed", refreshAssets); return () => window.removeEventListener("assets-changed", refreshAssets); }, []);
  useEffect(() => {
    try { localStorage.setItem("mm-storyboard-presets", JSON.stringify(presets)); }
    catch {
      setError(uiLang === "my"
        ? "Preset များကို Storage တွင် မသိမ်းနိုင်ပါ (Storage ပြည့်နေနိုင်ပါသည်)။ မပိတ်မီ ZIP backup ထုတ်ထားပါ။"
        : "Could not save presets (browser storage may be full). Export a ZIP backup before closing.");
    }
  }, [presets, uiLang]);
  useEffect(() => {
    try { localStorage.setItem(STORAGE.savedStyles, JSON.stringify(savedStyles)); }
    catch {
      setError(uiLang === "my"
        ? "သိမ်းထားသော စတိုင်များကို Storage တွင် မသိမ်းနိုင်ပါ (Storage ပြည့်နေနိုင်ပါသည်)။"
        : "Could not save custom styles (browser storage may be full).");
    }
  }, [savedStyles, uiLang]);
  const projectAssets = assets.filter((asset) => asset.projectId === projectId);
  const compatibility = flowCompatibilityWarning(form);
  const boardCurrent = Boolean(storyboard && pipelineCurrent(screenplay, form, storyboard));
  const maxMergedSeconds = maxFlowClipDuration(form);
  const mergeAnalysis = useMemo(
    () => analyzeStoryboardSceneMerges(storyboard, { maxCombinedDurationSeconds: maxMergedSeconds }),
    [storyboard, maxMergedSeconds],
  );

  useEffect(() => {
    if (!libraryReady) return;
    try {
      persistSavedProjectsToLocalStorage(savedProjects, STORAGE.saved);
      void saveProjectsToIdb(savedProjects);
    } catch (caught) {
      setError(formatUserFacingError(
        caught,
        uiLang,
        uiLang === "my"
          ? "ဘရောက်ဇာ Storage ပြည့်နေပါပြီ။ Project များမပျောက်စေရန် ZIP backup ထုတ်သိမ်းထားပါ။"
          : "Browser storage is full. Export a ZIP backup to keep your work.",
      ));
    }
  }, [savedProjects, uiLang, libraryReady]);

  useEffect(() => {
    const current = readLocal<{ form?: SavedProject["form"]; storyboard?: Storyboard | null; screenplay?: ScreenplayWorkflow } | null>(STORAGE.current, null);
    if (current?.form) {
      const restoredForm = normalizeLoadedForm(current.form, []);
      const restoredBoard = current.storyboard ?? null;
      const restoredScreenplay = current.screenplay;
      setForm(restoredForm);
      setStoryboard(restoredBoard); setScreenplay(restoredScreenplay);
      if (restoredBoard && pipelineCurrent(restoredScreenplay, restoredForm, restoredBoard)) setStep("storyboard");
      else if (restoredScreenplay) setStep("screenplay");
    }
    let active = true;
    const library = hasSavedProjectsOverflow() ? loadProjectsFromIdb() : Promise.resolve([]);
    const media = loadReferences(projectId).then((references) => {
      if (!active) return;
      setForm((current) => ({ ...current, referenceImages: references }));
      setMediaReady(true);
    }).catch(() => { if (active) setError("Could not restore project reference images."); });
    void Promise.all([library, media]).then(([projects]) => {
      if (!active) return;
      if (projects.length) setSavedProjects((current) => mergeSavedProjectLists(current, projects));
      setLibraryReady(true);
      setHydrated(true);
    }).catch(() => { if (active) setError("Could not restore the project library. Reload to try again."); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (step === "storyboard" && !boardCurrent) {
      setStep(screenplay ? "screenplay" : "brief");
    } else if (step === "screenplay" && !screenplay) {
      setStep("brief");
    }
  }, [step, boardCurrent, screenplay]);

  useEffect(() => {
    if (!hydrated) return;
    const current = { projectId, history, form: stripImages(form), concepts: [], selectedConceptId: "", storyboard, screenplay };
    try {
      persistCurrentProjectToLocalStorage(current, STORAGE.current);
    } catch {
      setError(uiLang === "my"
        ? "အလိုအလျောက်သိမ်းဆည်းမှု (Autosave) Storage ပြည့်နေပါပြီ။ မပိတ်မီ ZIP backup ထုတ်သိမ်းထားပါ။"
        : "Autosave storage is full. Export a ZIP backup before closing.");
    }
  }, [form, storyboard, screenplay, projectId, history, hydrated, uiLang]);

  useEffect(() => {
    if (!hydrated || !mediaReady) return;
    void saveReferences(projectId, form.referenceImages).catch(() => setError("Could not save reference images. Export a ZIP backup."));
  }, [projectId, form.referenceImages, hydrated, mediaReady]);

  const updateForm = <K extends keyof VideoForm,>(key: K, value: VideoForm[K]) => {
    if (!hydrated || busy) return;
    if (key === "topic") setActiveTemplateId(null);
    setForm((current) => ({ ...current, [key]: value }));
    setError("");
  };
  const selectMainVisualStyle = (nextStyle: VisualStyle) => {
    if (!hydrated || busy) return;
    setForm((current) => ({
      ...current,
      visualStyle: nextStyle,
      visualSubStyle: normalizeVisualSubStyle(nextStyle, current.visualSubStyle),
    }));
    setError("");
  };
  const saveStylePreset = (name: string, lockedVisualBibleOverride?: string): boolean => {
    const cleanName = name.trim().slice(0, 80);
    if (!cleanName) {
      setError(uiLang === "my" ? "စတိုင်နာမည် ထည့်ပါ။" : "Enter a style name first.");
      return false;
    }
    const preset = buildSavedStylePreset({
      id: makeId(),
      name: cleanName,
      form,
      lockedVisualBible: lockedVisualBibleOverride ?? form.lockedVisualBible,
    });
    setSavedStyles((items) => [preset, ...items.filter((item) => item.name.toLowerCase() !== cleanName.toLowerCase())].slice(0, 100));
    setError("");
    setNotice(
      preset.lockedVisualBible
        ? (uiLang === "my"
            ? `"${cleanName}" ကို Style DNA Lock နှင့်အတူ My Saved Styles ထဲ သိမ်းပြီးပါပြီ။`
            : `Saved "${cleanName}" with Style DNA Lock to My Saved Styles.`)
        : (uiLang === "my"
            ? `"${cleanName}" ကို My Saved Styles ထဲ သိမ်းပြီးပါပြီ။`
            : `Saved "${cleanName}" to My Saved Styles.`),
    );
    return true;
  };
  const applySavedStyle = (preset: SavedStylePreset) => {
    if (!hydrated || busy) return;
    setForm((current) => applySavedStylePreset(current, preset));
    setError("");
    setNotice(
      uiLang === "my"
        ? `"${preset.name}" စတိုင်ကို သတ်မှတ်ပြီးပါပြီ။ Topic အသစ်ထည့်ပြီး ဆက်ဖန်တီးနိုင်ပါသည်။`
        : `Applied style "${preset.name}". Topic and reference notes remain yours.`,
    );
  };
  const deleteSavedStyle = (id: string) => {
    if (!hydrated || busy) return;
    setSavedStyles((items) => items.filter((item) => item.id !== id));
  };

  const generateScreenplays = async () => {
    if (busy || !hydrated) return;
    if (!form.topic.trim()) { setError(uiLang === "my" ? "ခေါင်းစဉ် အရင်ထည့်ပါ။" : "Please enter a video topic first."); return; }
    const signal = acquireAiSignal();
    setBusy("screenplays"); setError(""); setNotice("");
    try {
      const raw = await generateJson<unknown>(geminiModel, screenplayRequest(form), form.referenceImages, signal);
      if (signal.aborted) return;
      let choices = screenplayChoicesSchema.parse(raw).choices;
      if (choices.length < 3) {
        const missingCount = 3 - choices.length;
        setNotice(uiLang === "my"
          ? `ဇာတ်ညွှန်း ${choices.length} မျိုးရထားပါပြီ — ကျန် ${missingCount} မျိုးကို ဆက်ဖြည့်နေပါတယ်…`
          : `Received ${choices.length} screenplay option(s) — generating ${missingCount} more to complete 3…`);
        try {
          const completionRaw = await generateJson<unknown>(
            geminiModel,
            screenplayCompletionRequest(form, choices, missingCount),
            form.referenceImages,
            signal,
          );
          if (signal.aborted) return;
          const extraChoices = screenplayChoicesSchema.parse(completionRaw).choices;
          const seenScripts = new Set(choices.map((c) => c.screenplay.trim()));
          for (const extra of extraChoices) {
            if (choices.length >= 3) break;
            const trimmed = extra.screenplay.trim();
            if (!seenScripts.has(trimmed)) {
              choices.push(extra);
              seenScripts.add(trimmed);
            }
          }
          choices = choices.slice(0, 3);
        } catch (completionError) {
          if (isAbortError(completionError) || signal.aborted) throw completionError;
          // Graceful fallback: keep the 1–2 valid screenplay choice(s) already returned instead of failing.
        }
      }
      const invalidIndexes = choices.map((choice, index) => screenplayCompletenessIssues(choice.screenplay, form).length ? index : -1).filter(index => index >= 0);
      if (invalidIndexes.length) {
        setNotice(uiLang === "my" ? "ဇာတ်ညွှန်းအရှည်နဲ့ scene အရေအတွက်ကို ပြန်ညှိနေပါတယ်…" : "Adjusting screenplay length and scene count…");
        const repairRaw = await generateJson<unknown>(
          geminiModel,
          screenplayRepairRequest(form, choices, invalidIndexes),
          form.referenceImages,
          signal,
        );
        if (signal.aborted) return;
        const repairs = screenplayRepairSchema.parse(repairRaw).repairs;
        const repairedByIndex = new Map<number, (typeof repairs)[number]>();
        for (const repair of repairs) {
          if (repairedByIndex.has(repair.index)) throw new Error("Gemini returned duplicate screenplay repairs. Please retry.");
          repairedByIndex.set(repair.index, repair);
        }
        for (const index of invalidIndexes) {
          if (!repairedByIndex.has(index)) throw new Error("Gemini did not return every incomplete screenplay repair. Please retry.");
        }
        choices = choices.map((choice, index) => {
          const repair = repairedByIndex.get(index);
          if (!repair) return choice;
          return { title: choice.title, screenplay: repair.screenplay };
        });
      }
      if (signal.aborted) return;
      const remainingIssues = choices.map((choice, index) => ({ index, title: choice.title, issues: screenplayCompletenessIssues(choice.screenplay, form) })).filter(item => item.issues.length);
      if (remainingIssues.length) {
        const expected = requiredScreenplaySceneCount(form);
        throw new Error("Gemini still returned incomplete scripts after an automatic repair. For " + form.targetDuration + "s at " + form.clipDuration + "s per clip, each screenplay needs exactly " + expected + " numbered scenes. No incomplete screenplay was saved. Please try again or select a model that can generate longer text.");
      }
      await preserveCurrentProject({ bestEffort: true });
      remember("Before new screenplay choices");
      setScreenplay({ choices: choices.map(c => ({ ...c, id: makeId(), versions: [] })), selectedId: "" });
      setStep("screenplay");
      const countTextMy = choices.length === 3 ? "၃" : String(choices.length);
      setNotice(
        form.promptMode === "english"
          ? (uiLang === "my"
            ? `English prompt အတွက် ဇာတ်ညွှန်း ${countTextMy} မျိုးရပါပြီ။ တစ်မျိုးရွေးပြီး အတည်ပြုပါ။`
            : `Generated ${choices.length} screenplay option${choices.length === 1 ? "" : "s"} for direct English prompts. Pick one to review and approve.`)
          : (uiLang === "my"
            ? `ဇာတ်ညွှန်း ${countTextMy} မျိုးရပါပြီ။ တစ်မျိုးရွေးပြီး ဖတ်၊ ပြင်၊ အတည်ပြုပါ။ နောက်အဆင့်ကို အလိုအလျောက် မသွားပါ။`
            : `Generated ${choices.length} screenplay option${choices.length === 1 ? "" : "s"}. Pick one to read, edit, and approve before advancing.`),
      );
    } catch (caught) {
      if (!isAbortError(caught) && !signal.aborted) {
        setError(formatUserFacingError(
          caught,
          uiLang,
          uiLang === "my" ? "ဇာတ်ညွှန်း မထုတ်နိုင်ပါ။ ထပ်မံကြိုးစားကြည့်ပါ။" : "Could not write screenplays.",
        ));
      }
    } finally {
      if (aiAbortRef.current?.signal === signal) aiAbortRef.current = null;
      setBusy(null);
    }
  };
  const startFromExistingScreenplay = async () => {
    if (busy || !hydrated) return;
    const normalized = normalizeExistingScreenplay(existingScreenplayDraft.trim());
    if (!normalized) { setError(uiLang === "my" ? "ရှိပြီးသား screenplay စာသားကို အရင်ထည့်ပါ။" : "Paste your existing screenplay text first."); return; }
    if (normalized.length > 100000) { setError(uiLang === "my" ? "Screenplay က စာလုံး 100,000 ထက်ကျော်နေပါတယ်။ ဖိုင်/စာသားကို အပိုင်းလိုက်တိုအောင် ပြင်ပါ။" : "Screenplay exceeds 100,000 characters. Please shorten or split the script."); return; }
    const sceneCount = screenplaySceneCount(normalized);
    if (!sceneCount) { setError(uiLang === "my" ? "Scene heading မတွေ့ပါ။ အခန်းတစ်ခုစီကို INT. / EXT. နဲ့စပါ၊ သို့မဟုတ် ၁။ / 1. နံပါတ်ထည့်ပါ။" : "No scene headings found. Start each scene with INT. / EXT. or numbered headings like 1."); return; }
    try {
      await preserveCurrentProject();
      const id = makeId();
      const title = existingScreenplayTitle.trim().slice(0, 120) || form.topic.trim() || (uiLang === "my" ? "ကိုယ်ပိုင်ဇာတ်ညွှန်း" : "Custom Screenplay");
      const choice = { id, title, screenplay: normalized, versions: [], sourceType: "existing" as const };
      if (!form.topic.trim()) setForm((current) => ({ ...current, topic: title }));
      setScreenplay({ choices: [choice], selectedId: id });
      setStoryboard(null); setStep("screenplay");
      setNotice(uiLang === "my"
        ? "ရှိပြီးသား screenplay ကို အသုံးပြုလိုက်ပါပြီ။ မူရင်းဇာတ်ညွှန်းကို ပြန်ရေးမထားပါ။ " + sceneCount + " scenes ကို တိုက်ရိုက် inventory ထုတ်နိုင်ပါပြီ။"
        : "Loaded your existing screenplay without rewriting it. Extract references & scenes for " + sceneCount + " scene(s) next.");
      setError("");
    } catch (caught) {
      setError((uiLang === "my" ? "Screenplay အသစ်မဖွင့်နိုင်ပါ။ လက်ရှိ project ကို မပျက်စေရန် မပြောင်းထားပါ။ " : "Could not open screenplay; your current project is preserved. ") + (caught instanceof Error ? caught.message : "Please retry."));
    }
  };

  const makeBurmeseDraft = async () => {
    if (!storyboard || busy) return;
    const signal = acquireAiSignal();
    setBusy("translation"); setError("");
    try {
      const raw = await generateJson<unknown>(geminiModel, "Translate all descriptive fields of this storyboard and reference prompts into Burmese for editing. Return the entire same JSON structure. Preserve IDs, scene order, timing, technical enum values, exact dialogue/voiceover and reference links. Keep onscreenText and backgroundMusic as empty strings \"\" and never add captions, subtitles, background music, musical scores, or instrumental tunes. Do not add or remove content.\n" + JSON.stringify(translationPayload(storyboard)), [], signal);
      if (signal.aborted) return;
      const draft = validateTranslation(raw, storyboard);
      remember("Before Burmese draft conversion");
      setStoryboard({ ...draft, promptLanguage: "my" });
    } catch (caught) {
      if (!isAbortError(caught) && !signal.aborted) {
        setError(formatUserFacingError(caught, uiLang, "Could not create Burmese draft."));
      }
    } finally {
      if (aiAbortRef.current?.signal === signal) aiAbortRef.current = null;
      setBusy(null);
    }
  };
  const translateDraft = async () => {
    if (!storyboard || busy || !hydrated) return;
    const signal = acquireAiSignal();
    setBusy("translation"); setError("");
    try {
      const draft = materializeFullPrompts(storyboard, form);
      const pretranslatedRefs = collectPretranslatedReferences(draft, screenplay, form);
      const reusedCount = Object.keys(pretranslatedRefs).length;
      const raw = await generateJson<unknown>(geminiModel, translationPrompt(draft, pretranslatedRefs), [], signal);
      if (signal.aborted) return;
      const english = validateTranslation(raw, draft, pretranslatedRefs);
      setStoryboard({ ...draft, englishJson: JSON.stringify(english), englishSource: draftSource(draft, form) });
      setNotice(
        uiLang === "my"
          ? (reusedCount > 0
            ? "English prompt ပြောင်းပြီးပါပြီ (Step 2 မှာ ပြောင်းထားပြီးသား Reference " + reusedCount + " ခုကို API ထပ်မခေါ်ဘဲ ပြန်သုံးထားပါတယ်)။ Copy / ZIP download လုပ်နိုင်ပါပြီ။"
            : "English prompt ပြောင်းပြီးပါပြီ။ Copy / ZIP download လုပ်နိုင်ပါပြီ။")
          : (reusedCount > 0
            ? "Translated to English prompts (" + reusedCount + " pre-translated reference(s) reused with zero extra API calls). Ready to Copy or Download ZIP."
            : "Translated to English prompts. Ready to Copy or Download ZIP."),
      );
    } catch (caught) {
      if (!isAbortError(caught) && !signal.aborted) {
        setError(formatUserFacingError(caught, uiLang, "Translation failed. Your Burmese draft is preserved."));
      }
    } finally {
      if (aiAbortRef.current?.signal === signal) aiAbortRef.current = null;
      setBusy(null);
    }
  };
  const createReferences = async (board: Storyboard) => {
    const signal = acquireAiSignal();
    stopAssets.current = false; setBusy("assets"); setError("");
    try {
      const result = await prepareAutomaticAssets(board, form, projectId, geminiModel, setStoryboard, setAssetProgress, () => stopAssets.current, true, signal);
      if (signal.aborted) return;
      refreshAssets();
      if (result.failed.length) setError(result.failed.join("\n"));
      setNotice(board.promptLanguage === "my"
        ? (uiLang === "my" ? "မြန်မာမူကြမ်းရပါပြီ။ စစ်ပြီးပြင်ပါ။ စိတ်ကြိုက်ဖြစ်မှ English ပြောင်းပါ။" : "Burmese draft ready. Review and edit, then translate to English when finalized.")
        : "Prompt package ready: create the reference images first, then follow the scene image and video instructions in Flow.");
    } catch (caught) {
      if (!isAbortError(caught) && !signal.aborted) {
        setError(formatUserFacingError(caught, uiLang, "Could not prepare references."));
      }
    } finally {
      if (aiAbortRef.current?.signal === signal) aiAbortRef.current = null;
      setBusy(null);
      setAssetProgress("");
    }
  };
  const retryReferences = async () => {
    if (!storyboard || busy || !hydrated) return;
    remember("Before preparing reference prompts");
    await createReferences(storyboard);
  };
  const generateBRolls = async () => {
    if (!storyboard || busy || !hydrated) return;
    const activeModel = geminiModel.trim() || DEFAULT_GEMINI_MODEL;
    const signal = acquireAiSignal();
    remember("Before generating B-Roll prompts");
    setBusy("broll");
    setError("");
    try {
      const raw = await generateJson(
        activeModel,
        bRollRequest(storyboard, form),
        form.referenceImages.slice(0, 4),
        signal,
      );
      if (signal.aborted) return;
      const locked = (storyboard.bRolls || []).filter((clip) => clip.locked);
      const updated = applyGeneratedBRollsToBoard(raw, storyboard, form, locked);
      setStoryboard(updated);
      const generatedCount = Math.max(0, (updated.bRolls?.length || 0) - locked.length);
      const firstNew = updated.bRolls?.[locked.length] ?? updated.bRolls?.[0];
      if (firstNew) setActiveBRollId(firstNew.id);
      setNotice(
        uiLang === "my"
          ? `B-Roll prompt ${generatedCount} ခု ထုတ်ပေးပြီးပါပြီ (Copy နှင့် ZIP export ထဲတွင်လည်း အလိုအလျောက် ပါဝင်ပါမည်)။`
          : `Generated ${generatedCount} B-Roll prompt(s) (automatically included in Copy & ZIP exports).`,
      );
    } catch (caught) {
      if (!isAbortError(caught) && !signal.aborted) {
        setError(formatUserFacingError(caught, uiLang, "Could not generate B-Roll prompts."));
      }
    } finally {
      if (aiAbortRef.current?.signal === signal) aiAbortRef.current = null;
      setBusy(null);
    }
  };
  const downloadFlowScenes = async () => {
    if (!storyboard || busy) return;
    setBusy("flow-download");
    try {
      const blob = await promptPackageZip(storyboard, form, projectAssets);
      const url = URL.createObjectURL(blob); const link = document.createElement("a");
      link.href = url; link.download = fileSlug(storyboard.projectTitle) + "-flow-scenes.zip"; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice(
        uiLang === "my"
          ? "Flow ZIP အပြည့်အစုံ (references, scenes, shots, b-roll နှင့် flow-tool-bundle.json) ကို Download လုပ်ပြီးပါပြီ။"
          : "Downloaded Complete Flow ZIP (references, scenes, shots, b-roll & flow-tool-bundle.json).",
      );
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Download failed."); }
    finally { setBusy(null); }
  };

  const remember = (label: string, coalesce = false) => {
    if (!storyboard) return;
    if (coalesce && lastEdit.current.label === label && Date.now() - lastEdit.current.time < 15000) return;
    setHistory((items) => {
      const next = checkpoint(items, { ...storyboard, scenes: storyboard.scenes.map((scene) => ({ ...scene, assetIds: scene.assetIds ?? sceneReferences(scene, projectAssets).map((asset) => asset.id) })) }, label);
      next[0].form = structuredClone(stripImages(form));
      if (screenplay) {
        const clonedWorkflow = structuredClone(screenplay);
        clonedWorkflow.choices = clonedWorkflow.choices.map((choice) => ({
          ...choice,
          polishCandidate: undefined,
          polishFor: undefined,
          versions: [],
        }));
        next[0].screenplay = clonedWorkflow;
      }
      return next;
    });
    lastEdit.current = { label, time: Date.now() };
  };
  const updateScene = (id: string, patch: Partial<Scene>) => {
    if (busy || !hydrated || storyboard?.scenes.find((scene) => scene.id === id)?.locked) return;
    remember("Before editing scene " + (storyboard?.scenes.find((scene) => scene.id === id)?.sceneNumber || ""), true);
    const original = storyboard?.scenes.find((scene) => scene.id === id);
    const nextPatch: Partial<Scene> = { ...patch };
    if (nextPatch.locked && original) nextPatch.assetIds = sceneReferences(original, projectAssets).map((asset) => asset.id);
    const metadataOnlyKeys = new Set(["locked", "flowDone", "reviewStatus", "reviewNotes", "assetIds", "fullImagePrompt", "fullVideoPrompt", "fullPromptSource"]);
    if (Object.keys(patch).some((key) => !metadataOnlyKeys.has(key))) {
      nextPatch.fullImagePrompt = undefined;
      nextPatch.fullVideoPrompt = undefined;
      nextPatch.fullPromptSource = undefined;
    }
    setStoryboard((current) => current ? patchScene(current, id, nextPatch) : current);
  };
  const handleToggleSceneFlowDone = (sceneId: string) => {
    if (busy || !hydrated) return;
    setStoryboard((current) => (current ? toggleSceneFlowDone(current, sceneId) : current));
  };
  const handleToggleRefFlowDone = (refId: string) => {
    if (busy || !hydrated) return;
    setStoryboard((current) => (current ? toggleReferenceFlowDone(current, refId) : current));
  };
  const handleResetFlowChecklist = () => {
    if (busy || !hydrated) return;
    setStoryboard((current) => (current ? resetFlowChecklist(current) : current));
    setNotice(uiLang === "my" ? "Flow မှတ်တမ်း အမှတ်အသားအားလုံးကို ဖြုတ်လိုက်ပါပြီ။" : "Cleared all Flow checklist checkmarks.");
  };
  const copyAndNextScene = async (scene: Scene) => {
    if (!storyboard) return;
    const text = promptWithReferences({ ...scene, flowPrompt: sceneVideoPrompt(scene, storyboard, form) }, projectAssets);
    const currentIndex = storyboard.scenes.findIndex((item) => item.id === scene.id);
    const nextScene = currentIndex >= 0 ? storyboard.scenes[currentIndex + 1] : undefined;
    const padded = String(scene.sceneNumber).padStart(2, "0");
    const toastMessage = uiLang === "my"
      ? `Scene ${padded} Video Prompt Copy ယူပြီးပါပြီ ✓`
      : `Copied Scene ${padded} Video Prompt ✓`;
    const copiedOk = await copyToClipboard(text, toastMessage);
    if (!copiedOk) {
      setError(uiLang === "my" ? "Clipboard မရပါ။ Prompt box မှ တိုက်ရိုက် Copy လုပ်ပါ။" : "Clipboard access is unavailable here. Copy directly from the prompt box.");
      return;
    }
    setCopied("Scene " + scene.sceneNumber + " prompt");
    window.setTimeout(() => setCopied(""), 2000);
    if (nextScene) {
      setInspectorSceneId(nextScene.id);
      setNotice(
        uiLang === "my"
          ? `Scene ${scene.sceneNumber} prompt Copy ယူပြီး Scene ${nextScene.sceneNumber} သို့ ရွှေ့ပြီးပါပြီ။`
          : `Copied Scene ${scene.sceneNumber} prompt and moved to Scene ${nextScene.sceneNumber}.`,
      );
    } else {
      setNotice(
        uiLang === "my"
          ? `နောက်ဆုံး Scene ${scene.sceneNumber} prompt ကို Copy ယူပြီးပါပြီ။`
          : `Copied final Scene ${scene.sceneNumber} prompt.`,
      );
    }
  };
  const updateBurmeseDraft = (next: Storyboard) => {
    if (busy || !hydrated || !storyboard) return;
    const changedScenes = next.scenes.filter((nextScene, index) => {
      const prevScene = storyboard.scenes[index];
      return !prevScene || prevScene.id !== nextScene.id || JSON.stringify(prevScene) !== JSON.stringify(nextScene);
    });
    if (changedScenes.length === 1) {
      const nextScene = changedScenes[0];
      const prevScene = storyboard.scenes.find((item) => item.id === nextScene.id);
      if (prevScene && prevScene.locked !== nextScene.locked) {
        remember(prevScene.locked ? "Before unlocking scene " + prevScene.sceneNumber : "Before locking scene " + prevScene.sceneNumber);
      } else {
        remember("Before editing Burmese draft scene " + nextScene.sceneNumber, true);
      }
    } else if (changedScenes.length > 1) {
      remember("Before updating Burmese draft scenes");
    } else if (JSON.stringify(storyboard.referencePlan ?? []) !== JSON.stringify(next.referencePlan ?? [])) {
      remember("Before editing Burmese draft references", true);
    } else if (JSON.stringify(storyboard.bRolls ?? []) !== JSON.stringify(next.bRolls ?? [])) {
      remember("Before editing B-Roll", true);
    } else {
      remember("Before editing Burmese draft", true);
    }
    setStoryboard(next);
  };
  const regenerateScenes = async (ids: string[]) => {
    if (!storyboard || busy || !hydrated) return;
    const queue = storyboard.scenes.filter((scene) => ids.includes(scene.id) && !scene.locked);
    if (!queue.length) { setNotice("Select an unlocked scene first."); return; }
    const signal = acquireAiSignal();
    remember("Before regenerating " + queue.length + " scene(s)");
    setBusy(queue.length === 1 ? queue[0].id : "scene-batch"); setError(""); let failed = 0;
    let workingBoard = storyboard;
    const activeModel = geminiModel.trim() || DEFAULT_GEMINI_MODEL;

    const applySceneUpdate = (sceneId: string, candidate: Scene) => {
      const regeneratedPatch: Partial<Scene> = {
        ...candidate,
        reviewStatus: "draft",
        fullImagePrompt: undefined,
        fullVideoPrompt: undefined,
        fullPromptSource: undefined,
      };
      workingBoard = patchScene(workingBoard, sceneId, regeneratedPatch);
      setStoryboard((current) => current ? patchScene(current, sceneId, regeneratedPatch) : current);
    };

    const regenerateSingle = async (queuedScene: Scene): Promise<"ok" | "failed" | "fatal" | "aborted"> => {
      if (signal.aborted) return "aborted";
      const scene = workingBoard.scenes.find((item) => item.id === queuedScene.id) ?? queuedScene;
      try {
        const linked = sceneReferences(scene, projectAssets);
        const refs = [...linked.map(assetAsReference), ...form.referenceImages];
        if (refs.length > 4) throw new Error("Choose at most four references for this scene.");
        let candidate = scene;
        let remaining: string[] = [];
        for (let attempt = 0; attempt < 2; attempt++) {
          if (signal.aborted) return "aborted";
          const prompt = buildSceneRepairPrompt(form, candidate, workingBoard, screenplay) +
            "\nCompleteness requirements: Return a standalone English Flow prompt with 100-180 words, the required first-line text policy, at least two chronological time ranges beginning at 00:00 and reaching the full clip duration, clear opening and final frames, complete camera/action/background instructions, audio direction and realistic SFX only (strictly NO background music, NO musical score, NO instrumental track, and NO on-screen text/subtitles). Set onscreenText and backgroundMusic to \"\". Fill all other scene fields. Do not return a partial object." +
            "\nIssues identified after the previous attempt: " + (remaining.length ? remaining.join(", ") : "None identified yet; follow every requirement carefully.") +
            "\nReference registry: " + linked.map((asset) => assetHandle(asset) + " = " + asset.title).join("; ");
          const result = await generateJson<{ scene: Partial<Scene> }>(activeModel, prompt, refs, signal);
          if (signal.aborted) return "aborted";
          if (!result.scene || typeof result.scene.flowPrompt !== "string" || !result.scene.flowPrompt.trim()) {
            throw new Error("No updated scene prompt returned.");
          }
          candidate = normalizeRegeneratedScene({
            ...candidate, ...sceneRepairPatch(result.scene),
            id: scene.id, sceneNumber: scene.sceneNumber,
          });
          remaining = promptCompletenessIssues(candidate);
          if (!remaining.length) break;
        }
        if (remaining.length) {
          throw new Error("Prompt remains incomplete after two attempts: " + remaining.join(", "));
        }
        applySceneUpdate(scene.id, candidate);
        return "ok";
      } catch (caught) {
        if (isAbortError(caught) || signal.aborted) return "aborted";
        failed++;
        setError("Scene " + scene.sceneNumber + ": " + (caught instanceof Error ? caught.message : "Generation failed."));
        return isFatalBatchApiError(caught) ? "fatal" : "failed";
      }
    };

    // Batch 3+ unlocked scenes into chunks of up to 6 scenes per API call to save Gemini quota.
    if (queue.length >= 3) {
      const BATCH_SIZE = 6;
      let abortedByFatalError = false;
      for (let start = 0; start < queue.length; start += BATCH_SIZE) {
        if (signal.aborted) break;
        const chunk = queue.slice(start, start + BATCH_SIZE).map(
          (queuedScene) => workingBoard.scenes.find((item) => item.id === queuedScene.id) ?? queuedScene,
        );
        const fallbackScenes: Scene[] = [];
        try {
          const result = await generateJson<{ scenes?: Array<Partial<Scene> & { id?: string; sceneNumber?: number }> }>(
            activeModel,
            buildBatchSceneRepairPrompt(form, chunk, workingBoard, screenplay),
            form.referenceImages.slice(0, 4),
            signal,
          );
          if (signal.aborted) break;
          const returned = Array.isArray(result?.scenes) ? result.scenes : [];
          for (const scene of chunk) {
            const matched = returned.find((item) => item?.id === scene.id || item?.sceneNumber === scene.sceneNumber);
            if (!matched || typeof matched.flowPrompt !== "string" || !matched.flowPrompt.trim()) {
              fallbackScenes.push(scene);
              continue;
            }
            const candidate = normalizeRegeneratedScene({
              ...scene, ...sceneRepairPatch(matched),
              id: scene.id, sceneNumber: scene.sceneNumber,
            });
            if (promptCompletenessIssues(candidate).length) {
              fallbackScenes.push(scene);
            } else {
              applySceneUpdate(scene.id, candidate);
            }
          }
        } catch (caught) {
          if (isAbortError(caught) || signal.aborted) break;
          if (isFatalBatchApiError(caught)) {
            setError(caught instanceof Error ? caught.message : "Generation failed.");
            failed += queue.length - start;
            abortedByFatalError = true;
            break;
          }
          fallbackScenes.push(...chunk);
        }
        for (let idx = 0; idx < fallbackScenes.length; idx++) {
          const outcome = await regenerateSingle(fallbackScenes[idx]);
          if (outcome === "aborted") {
            abortedByFatalError = true;
            break;
          }
          if (outcome === "fatal") {
            const remainingInFallback = fallbackScenes.length - idx - 1;
            const remainingLaterChunks = Math.max(0, queue.length - (start + chunk.length));
            failed += remainingInFallback + remainingLaterChunks;
            abortedByFatalError = true;
            break;
          }
        }
        if (abortedByFatalError) break;
      }
    } else {
      for (let idx = 0; idx < queue.length; idx++) {
        const outcome = await regenerateSingle(queue[idx]);
        if (outcome === "aborted") break;
        if (outcome === "fatal") {
          failed += queue.length - idx - 1;
          break;
        }
      }
    }

    if (aiAbortRef.current?.signal === signal) aiAbortRef.current = null;
    setBusy(null);
    if (!signal.aborted) {
      setNotice((queue.length - failed) + " scene(s) updated; " + failed + " failed. Locked scenes were preserved.");
    }
  };
  const toggleLock = (scene: Scene) => {
    if (busy || !hydrated) return;
    remember(scene.locked ? "Before unlocking scene" : "Before locking scene");
    setStoryboard((current) => current ? { ...current, scenes: current.scenes.map((item) => item.id === scene.id ? { ...item, locked: !item.locked, reviewStatus: item.locked && item.reviewStatus === "approved" ? "review" : item.reviewStatus, assetIds: item.assetIds ?? sceneReferences(item, projectAssets).map((asset) => asset.id) } : item) } : current);
  };
  const moveScene = (scene: Scene, direction: number) => {
    if (!storyboard || busy || !hydrated) return;
    remember("Before moving scene " + scene.sceneNumber);
    setStoryboard(reorderScene(storyboard, scene.id, direction));
  };
  const addScene = () => {
    if (!storyboard || busy || !hydrated) return;
    remember("Before adding a scene");
    const scene: Scene = { id: makeId(), sceneNumber: storyboard.scenes.length + 1, title: "New scene", durationSeconds: form.clipDuration, objective: "", visualDescription: "", shotSize: "", cameraMovement: "", lighting: "", mood: "", action: "", flowPrompt: "", voiceover: "", onscreenText: "", audioNotes: form.audioPolicy, transition: "Cut", referenceAssets: [], negativePrompt: storyboard.globalNegativePrompt, openingFrame: "", finalFrame: "", handoff: "CUT" };
    setStoryboard({ ...storyboard, scenes: [...storyboard.scenes, scene] });
  };
  const removeScene = (scene: Scene) => {
    if (!storyboard || storyboard.scenes.length <= 1 || scene.locked || busy) return;
    setPendingDeleteScene(scene);
  };
  const confirmRemoveScene = () => {
    if (!pendingDeleteScene || !storyboard || storyboard.scenes.length <= 1 || pendingDeleteScene.locked || busy) {
      setPendingDeleteScene(null);
      return;
    }
    const target = pendingDeleteScene;
    remember("Before deleting scene " + target.sceneNumber);
    setSelectedSceneIds((ids) => ids.filter((id) => id !== target.id));
    const updated = deleteScene(storyboard, target.id);
    setStoryboard(updated);
    setInspectorSceneId((current) =>
      current === target.id || !updated.scenes.some((item) => item.id === current)
        ? (updated.scenes[0]?.id ?? null)
        : current,
    );
    setPendingDeleteScene(null);
    setNotice(
      uiLang === "my"
        ? `Scene ${target.sceneNumber} ကို ဖျက်လိုက်ပါပြီ — မှားဖျက်မိပါက "နောက်ပြန်ဆုတ် (Undo)" နှိပ်ပြီး ချက်ချင်းပြန်ယူနိုင်ပါသည်။`
        : `Deleted Scene ${target.sceneNumber}. Use Undo anytime to restore it.`,
    );
  };
  const linkStoryboardScenes = (fromScene: Scene, toScene: Scene) => {
    if (!storyboard || busy || !hydrated) return;
    const updated = linkAdjacentScenes(storyboard, fromScene.id, toScene.id);
    if (updated === storyboard) return;
    remember("Before linking scene " + fromScene.sceneNumber + " to scene " + toScene.sceneNumber);
    setStoryboard(updated);
    setNotice("Scene " + fromScene.sceneNumber + " final frame linked to Scene " + toScene.sceneNumber + " opening frame & 00:00 beat.");
  };
  const streamlineScenes = () => {
    if (!storyboard || busy || !hydrated) return;
    const { storyboard: nextBoard, analysis } = streamlineStoryboardScenes(storyboard, {
      maxCombinedDurationSeconds: maxMergedSeconds,
      form,
    });
    if (analysis.mergeCount === 0) {
      setNotice(uiLang === "my" ? "ပေါင်းစည်းရန် ဆင်တူသော ဆက်တိုက် Scene များ မရှိတော့ပါ။" : "No redundant consecutive scenes need merging.");
      return;
    }
    remember("Before merging consecutive similar scenes");
    setStoryboard(nextBoard);
    setInspectorSceneId((current) => nextBoard.scenes.some((item) => item.id === current) ? current : nextBoard.scenes[0]?.id || null);
    setSelectedSceneIds([]);
    setNotice(uiLang === "my"
      ? `ဆင်တူသော ဆက်တိုက် Scene ${analysis.mergeCount} ခုကို ပေါင်းစည်းပြီး ${analysis.originalCount} → ${analysis.streamlinedCount} scenes အဖြစ် ကျစ်လျစ်စေပြီးပါပြီ။`
      : `Merged ${analysis.mergeCount} consecutive scene(s) sharing background, framing, and beat (${analysis.originalCount} → ${analysis.streamlinedCount} scenes).`);
  };
  const applyRestoredVersionState = (version: BoardVersion) => {
    const restoredForm = version.form
      ? normalizeLoadedForm({ ...stripImages(form), ...version.form }, form.referenceImages)
      : form;
    const restoredBoard = structuredClone(version.storyboard);
    let restoredScreenplay = version.screenplay
      ? structuredClone(version.screenplay)
      : screenplay
        ? structuredClone(screenplay)
        : undefined;
    if (restoredScreenplay && !pipelineCurrent(restoredScreenplay, restoredForm, restoredBoard)) {
      if (inventoryApproved(restoredScreenplay, restoredForm)) {
        restoredBoard.pipelineSource = inventorySource(restoredScreenplay, restoredForm);
      } else if (restoredScreenplay.inventory) {
        const nextScriptSource = scriptSource(restoredScreenplay, restoredForm);
        restoredScreenplay = {
          ...restoredScreenplay,
          approvedScript: nextScriptSource,
          inventory: { ...restoredScreenplay.inventory, source: nextScriptSource },
        };
        const nextInventorySource = inventorySource(restoredScreenplay, restoredForm);
        restoredScreenplay.approvedInventory = nextInventorySource;
        restoredBoard.pipelineSource = nextInventorySource;
      }
    }
    if (restoredScreenplay !== screenplay) setScreenplay(restoredScreenplay);
    setStoryboard(restoredBoard);
    setSelectedSceneIds([]);
    setVersionId("");
    setInspectorSceneId((current) =>
      restoredBoard.scenes.some((item) => item.id === current) ? current : (restoredBoard.scenes[0]?.id ?? null),
    );
    setActiveBRollId((current) =>
      restoredBoard.bRolls?.some((item) => item.id === current) ? current : (restoredBoard.bRolls?.[0]?.id ?? null),
    );
    setStep("storyboard");
    if (version.form) setForm(restoredForm);
  };
  const undoLastAction = () => {
    if (busy || !hydrated) return;
    const { version, remaining } = popUndoVersion(history);
    if (!version) return;
    lastEdit.current = { label: "", time: 0 };
    setHistory(remaining);
    applyRestoredVersionState(version);
    setError("");
    setNotice(
      uiLang === "my"
        ? `နောက်ပြန်ဆုတ်ပြီးပါပြီ (${version.label})။`
        : `Undid change (${version.label}).`,
    );
  };
  const restoreVersion = () => {
    const version = history.find((item) => item.id === versionId);
    if (!version || busy) return;
    if (storyboard?.scenes.some((scene) => scene.locked)) { setError("Unlock scenes before restoring an earlier storyboard."); return; }
    remember("Before restoring version");
    applyRestoredVersionState(version);
    setNotice("Version restored. The replaced storyboard is saved in history.");
  };
  const snapshotProject = (): SavedProject => ({ id: projectId, title: storyboard?.projectTitle || form.topic, savedAt: new Date().toISOString(), form: stripImages(form), concepts: [], selectedConceptId: "", storyboard, screenplay, history });
  const savePreset = () => {
    if (!presetName.trim()) { setError("Enter a preset name first."); return; }
    const { topic: _topic, referenceImages: _refs, ...settings } = form;
    setPresets((items) => [{ id: makeId(), name: presetName.trim().slice(0, 100), settings }, ...items.filter((item) => item.name !== presetName.trim())].slice(0, 50)); setPresetName(""); setNotice("Preset saved. Topic and images are kept separate.");
  };
  const exportZip = async () => {
    if (busy || !hydrated) return;
    if (!mediaReady) { setError("Reference images could not be loaded. Reopen this project before creating a complete backup."); return; }
    setBusy("backup"); setError("");
    try {
      const allAssets = await readAssets();
      const linkedIds = new Set([storyboard, ...history.map((item) => item.storyboard)].flatMap((board) => board?.scenes.flatMap((scene) => scene.assetIds || []) || []));
      const blob = await createArchive({ format: "mm-storyboard", version: 1, project: snapshotProject(), references: form.referenceImages, assets: allAssets.filter((asset) => asset.projectId === projectId || linkedIds.has(asset.id)), presets, savedStyles });
      const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = fileSlug(form.topic) + "-backup.zip"; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice("ZIP backup downloaded with images, versions and presets.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Backup failed."); } finally { setBusy(null); }
  };
  const importZip = async (file?: File) => {
    if (!file || busy || !hydrated) return; setBusy("restore"); setError("");
    try {
      const archive = await readArchive(file);
      const newId = makeId();
      const assetIds = new Map<string, string>();
      const remapId = (existingId: string): string => {
        const mapped = assetIds.get(existingId);
        if (mapped) return mapped;
        const freshId = makeId();
        assetIds.set(existingId, freshId);
        return freshId;
      };
      for (const asset of archive.assets) remapId(asset.id);
      const importedForm = normalizeLoadedForm(archive.project.form, []);
      const remapWorkflow = (wf: ScreenplayWorkflow | undefined, wfForm: VideoForm): ScreenplayWorkflow | undefined => {
        if (!wf) return undefined;
        const cloned = structuredClone(wf);
        if (cloned.inventory) {
          cloned.inventory.references = cloned.inventory.references.map((ref) => ({ ...ref, id: remapId(ref.id) }));
          cloned.inventory.scenes = cloned.inventory.scenes.map((scene) => ({ ...scene, referenceIds: scene.referenceIds.map(remapId) }));
          if (inventoryApproved(wf, wfForm)) cloned.approvedInventory = inventorySource(cloned, wfForm);
        }
        return cloned;
      };
      const previousWorkflow = archive.project.screenplay;
      const importedWorkflow = remapWorkflow(previousWorkflow, importedForm);
      const remapBoard = (board: Storyboard, boardForm: VideoForm = importedForm): Storyboard => {
        const remapped: Storyboard = {
          ...board,
          referencePlan: board.referencePlan?.map((item) => ({ ...item, id: remapId(item.id) })),
          scenes: board.scenes.map((scene) => ({ ...scene, assetIds: scene.assetIds?.map(remapId) })),
          ...(board.bRolls ? { bRolls: board.bRolls.map((clip) => ({ ...clip, referenceIds: clip.referenceIds.map(remapId) })) } : {}),
        };
        return {
          ...remapped,
          scenes: remapped.scenes.map((scene, index) => {
            const original = board.scenes[index];
            const promptWasCurrent = original.fullPromptSource !== undefined
              && original.fullPromptSource === scenePromptSource(original, board, boardForm);
            return promptWasCurrent
              ? { ...scene, fullPromptSource: scenePromptSource(scene, remapped, boardForm) }
              : scene;
          }),
        };
      };
      const priorEnglish = archive.project.storyboard ? translatedBoard(archive.project.storyboard, importedForm) : null;
      const remappedStoryboard = archive.project.storyboard ? remapBoard(archive.project.storyboard) : null;
      if (remappedStoryboard && importedWorkflow && pipelineCurrent(previousWorkflow, importedForm, archive.project.storyboard)) {
        remappedStoryboard.pipelineSource = inventorySource(importedWorkflow, importedForm);
      }
      if (remappedStoryboard) {
        if (priorEnglish) {
          remappedStoryboard.englishJson = JSON.stringify(remapBoard(priorEnglish));
          remappedStoryboard.englishSource = draftSource(remappedStoryboard, importedForm);
        } else {
          remappedStoryboard.englishJson = undefined;
          remappedStoryboard.englishSource = undefined;
        }
      }
      const project = {
        ...archive.project,
        screenplay: importedWorkflow,
        id: newId,
        storyboard: remappedStoryboard,
        history: archive.project.history?.map((version) => {
          const versionForm = version.form ? normalizeLoadedForm(version.form, []) : importedForm;
          const remappedVersionWorkflow = remapWorkflow(version.screenplay, versionForm);
          const remappedVersionBoard = remapBoard(version.storyboard, versionForm);
          if (remappedVersionWorkflow && pipelineCurrent(version.screenplay, versionForm, version.storyboard)) {
            remappedVersionBoard.pipelineSource = inventorySource(remappedVersionWorkflow, versionForm);
          }
          return {
            ...version,
            ...(remappedVersionWorkflow ? { screenplay: remappedVersionWorkflow } : {}),
            storyboard: remappedVersionBoard,
          };
        }),
      };
      await writeAssets(archive.assets.map((asset) => ({ ...asset, handle: assetHandle(asset), id: remapId(asset.id), projectId: newId })));
      if (!await loadProject(project, archive.references)) return;
      setSavedProjects((items) => [project, ...items.filter((item) => item.id !== project.id)]);
      setPresets((items) => [...items, ...archive.presets.filter((preset) => !items.some((item) => item.name === preset.name)).map((preset) => ({ ...preset, id: makeId() }))].slice(0, 50));
      if (archive.savedStyles?.length) {
        setSavedStyles((items) => [
          ...items,
          ...archive.savedStyles!
            .filter((stylePreset) => !items.some((existing) => existing.name.toLowerCase() === stylePreset.name.toLowerCase()))
            .map((stylePreset) => ({ ...stylePreset, id: makeId() })),
        ].slice(0, 100));
      }
      setNotice("ZIP restored as a new project. Existing projects are preserved.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not restore backup."); } finally { setBusy(null); }
  };

  const copyText = async (value: string, label: string, toastMessage?: string) => {
    const resolvedToast =
      toastMessage ??
      (uiLang === "my" ? `${label} Copy ယူပြီးပါပြီ ✓` : `Copied ${label} ✓`);
    const copiedOk = await copyToClipboard(value, resolvedToast);
    if (copiedOk) {
      setCopied(label); setNotice(label + " copied to clipboard.");
      window.setTimeout(() => setCopied(""), 1800);
    } else {
      setError("Clipboard access was blocked. Select the text and copy it manually.");
    }
  };

  const saveProject = async () => {
    if (!form.topic.trim()) { setError("Add a topic before saving."); return; }
    if (!hydrated || !mediaReady) { setError("Reference images are not loaded yet. Please reopen this project before saving."); return; }
    try { await saveReferences(projectId, form.referenceImages); } catch { setError("Could not save reference images. Export a ZIP backup."); return; }
    const saved = snapshotProject();
    const next = [saved, ...savedProjects.filter((item) => item.id !== saved.id)];
    try {
      const persisted = persistSavedProjectsToLocalStorage(next, STORAGE.saved);
      const savedFull = await saveProjectsToIdb(next);
      if (!persisted.storedFullInLocal && !savedFull) throw new Error("Could not save the complete project. Export a ZIP backup.");
      setSavedProjects(next);
      setNotice(
        persisted.compacted
          ? (uiLang === "my"
            ? "Project ကို IndexedDB Storage ထဲ သိမ်းဆည်းပြီးပါပြီ (မလိုတော့သော project ဟောင်းများကို ဖျက်ပြီး နေရာချဲ့နိုင်ပါသည်)။"
            : "Project saved to browser IndexedDB library (older copies trimmed from quick cache due to storage size).")
          : "Project saved with reference images, scene locks and version history in this browser.",
      );
    } catch (caught) {
      await saveProjectsToIdb(next);
      setError(formatUserFacingError(caught, uiLang, "Browser storage is full. Export a ZIP backup."));
    }
  };

  const deleteSavedProject = async (project: SavedProject) => {
    const remaining = savedProjects.filter((item) => item.id !== project.id);
    setSavedProjects(remaining);
    if (project.id === projectId) {
      void saveProjectsToIdb(remaining);
      setNotice("Removed " + project.title + " from saved projects. Your currently open draft and its images remain intact.");
      return;
    }
    try {
      const protectedIds = collectReferencedAssetIds([
        { storyboard, screenplay, history },
        ...remaining,
      ]);
      const allAssets = await readAssets();
      const orphanAssetIds = allAssets
        .filter((asset) => asset.projectId === project.id && !protectedIds.has(asset.id))
        .map((asset) => asset.id);
      await Promise.all([
        deleteReferences(project.id),
        orphanAssetIds.length ? removeAssets(orphanAssetIds) : Promise.resolve(),
        saveProjectsToIdb(remaining),
      ]);
      setNotice("Deleted " + project.title + " and cleaned up its unused browser images.");
    } catch (caught) {
      setError("Removed " + project.title + " from the list, but could not clean up all stored images. " + (caught instanceof Error ? caught.message : ""));
    }
  };

  // Persist before switching so the single current-project slot never destroys a draft.
  const preserveCurrentProject = async (options?: { bestEffort?: boolean }) => {
    if (!form.topic.trim() && !screenplay && !storyboard && !history.length && !form.referenceImages.length) return;
    if (!mediaReady) {
      if (options?.bestEffort) return;
      throw new Error("Reference images are not loaded. Reopen this project before switching.");
    }
    try {
      await saveReferences(projectId, form.referenceImages);
      const saved = snapshotProject();
      const next = [saved, ...savedProjects.filter((item) => item.id !== saved.id)];
      const savedFull = await saveProjectsToIdb(next);
      // Write compacted mirror to localStorage; if quota overflows, older/heavy entries stay safely in IndexedDB.
      const persisted = persistSavedProjectsToLocalStorage(next, STORAGE.saved);
      if (!persisted.storedFullInLocal && !savedFull) throw new Error("Could not preserve the complete project. Export a ZIP backup.");
      setSavedProjects(next);
    } catch (caught) {
      if (options?.bestEffort) return;
      throw caught;
    }
  };

  const loadProject = async (project: SavedProject, references?: ReferenceImage[]) => {
    if ((busy && busy !== "restore") || !hydrated) return false;
    if (project.id === projectId && references === undefined) { setLibraryOpen(false); return true; }
    setHydrated(false); setError("");
    try {
      await preserveCurrentProject();
      const images = references ?? await loadReferences(project.id);
      if (references !== undefined) await saveReferences(project.id, references);
      lastEdit.current = { label: "", time: 0 };
      const loadedForm = normalizeLoadedForm(project.form, images);
      setProjectId(project.id); setHistory(project.history || []); setSelectedSceneIds([]); setVersionId("");
      setInspectorSceneId(null); setStoryboardView("scenes"); setActiveBRollId(null);
      setForm(loadedForm); setMediaReady(true); setActiveTemplateId(null);
      setStoryboard(project.storyboard); setScreenplay(project.screenplay);
      setStep(project.storyboard && pipelineCurrent(project.screenplay, loadedForm, project.storyboard) ? "storyboard" : project.screenplay ? "screenplay" : "brief");
      setLibraryOpen(false); setNotice("Opened " + project.title + ". Your previous draft is saved in My projects.");
      return true;
    } catch (caught) {
      setError("Could not switch projects. Your current work is still open. " + formatUserFacingError(caught, uiLang, "Check browser storage."));
      return false;
    } finally { setHydrated(true); }
  };

  const newProject = async () => {
    if (busy || !hydrated) return;
    setHydrated(false); setError("");
    try {
      await preserveCurrentProject();
      setMediaReady(true); lastEdit.current = { label: "", time: 0 };
      setProjectId(makeId()); setHistory([]); setSelectedSceneIds([]); setVersionId("");
      setInspectorSceneId(null); setStoryboardView("scenes"); setActiveBRollId(null);
      setActiveTemplateId(null);
      setForm(uiLang === "my" ? { ...DEFAULT_FORM, goal: DEFAULT_GOAL_MY, audience: DEFAULT_AUDIENCE_MY } : DEFAULT_FORM);
      setScreenplay(undefined); setExistingScreenplayDraft(""); setExistingScreenplayTitle(""); setStoryboard(null);
      setStep("brief"); setNotice("Ready for a new topic. Your previous draft is saved in My projects."); setShowAdvanced(false);
    } catch (caught) {
      setError("Could not save your draft. Your current work is still open. " + formatUserFacingError(caught, uiLang, "Export a ZIP backup."));
    } finally { setHydrated(true); }
  };

  const boardForExport = (target: Storyboard = storyboard!): Storyboard => ({
    ...target,
    scenes: target.scenes.map((scene) => ({
      ...scene,
      flowPrompt: promptWithReferences({ ...scene, flowPrompt: sceneVideoPrompt(scene, target, form) }, projectAssets),
      referenceAssets: [...scene.referenceAssets, ...sceneReferences(scene, projectAssets).map((asset) => assetHandle(asset) + " = " + asset.title)],
    })),
  });
  const exportMarkdown = () => {
    if (!storyboard) { setError("Generate a storyboard before exporting."); return; }
    const english = translatedBoard(storyboard, form);
    const content = english
      ? [
        "<!-- MYANMAR DRAFT -->\n\n" + storyboardMarkdown(form, undefined, boardForExport(storyboard)),
        "<!-- ENGLISH TRANSLATION -->\n\n" + storyboardMarkdown(form, undefined, boardForExport(english)),
      ].join("\n\n---\n\n")
      : storyboardMarkdown(form, undefined, boardForExport(storyboard));
    downloadText(fileSlug(storyboard.projectTitle) + ".md", content, "text/markdown;charset=utf-8");
    setNotice(english ? "Bilingual Markdown storyboard downloaded (Myanmar + English)." : "Markdown storyboard downloaded.");
  };
  const exportPromptPack = () => {
    if (!boardCurrent || !storyboard) { setError(uiLang === "my" ? "Export မလုပ်မီ လက်ရှိဇာတ်ညွှန်းအတွက် Storyboard ကို ထုတ်ပေးပါ။" : "Generate a current storyboard before exporting."); return; }
    const pack = completePromptTextForExport(storyboard, form);
    downloadText(fileSlug(storyboard.projectTitle || form.topic) + "-google-flow-prompts.txt", pack, "text/plain;charset=utf-8");
    setNotice(translatedBoard(storyboard, form) ? "Bilingual Google Flow prompt pack downloaded (Myanmar + English)." : "Google Flow prompt pack downloaded.");
  };

  const exportJson = () => {
    if (!storyboard) { setError("Generate a storyboard before exporting."); return; }
    const english = translatedBoard(storyboard, form);
    const payload = {
      form: stripImages(form),
      storyboard: boardForExport(storyboard),
      ...(english ? { translatedStoryboard: boardForExport(english) } : {}),
    };
    downloadText(fileSlug(storyboard.projectTitle) + ".json", JSON.stringify(payload, null, 2), "application/json;charset=utf-8");
    setNotice(english ? "Bilingual Storyboard JSON downloaded (Myanmar + English)." : "Storyboard JSON downloaded.");
  };

  const onImageUpload = async (files: FileList | null) => {
    if (!files?.length || !hydrated) return;
    setError("");
    const available = Math.max(0, 4 - form.referenceImages.length);
    if (available === 0) {
      setError("Up to four reference images can be attached per generation. Remove an image to add another.");
      return;
    }
    const candidates = Array.from(files).slice(0, available);
    const errors: string[] = [];
    const converted = await Promise.all(
      candidates.map((file) =>
        prepareReferenceImage(file).catch((caught) => {
          errors.push(caught instanceof Error ? caught.message : "Couldn't read " + file.name + ".");
          return null;
        }),
      ),
    );
    const valid = converted.filter((item): item is ReferenceImage => item !== null);
    if (errors.length) setError(errors[0]);
    if (!valid.length) return;
    setMediaReady(true);
    setForm((current) => ({ ...current, referenceImages: [...current.referenceImages, ...valid].slice(0, 4) }));
  };

  const testGeminiSettings = async () => {
    if (!validModelSelection) return;
    cancelModelTest();
    const controller = new AbortController();
    modelTestControllerRef.current = controller;
    setTestingGemini(true);
    setGeminiTestResult(null);
    try {
      const result = await testGeminiModel(modelDraft, controller.signal);
      if (controller.signal.aborted) return;
      setModelDraft(result.modelId);
      setGeminiTestResult({ ok: true, message: "Connected: " + result.displayName + " (" + result.modelId + ") supports text generation." });
    } catch (caught) {
      if (controller.signal.aborted || (caught instanceof DOMException && caught.name === "AbortError")) return;
      setGeminiTestResult({ ok: false, message: caught instanceof Error ? caught.message : "Could not test Gemini. Please try another model." });
    } finally {
      if (modelTestControllerRef.current === controller) {
        modelTestControllerRef.current = null;
        setTestingGemini(false);
      }
    }
  };

  const checkGeminiModelAvailability = async () => {
    if (!modelOptions.length || loadingModels || checkingModels) return;
    cancelModelChecks();
    const controller = new AbortController();
    modelCheckControllerRef.current = controller;
    setCheckingModels(true);
    setModelChecks([]);
    setModelCheckProgress(0);
    setGeminiTestResult(null);

    // Prioritize the selected model first, then up to 3 top recommended active models (max 4 probes total)
    // and stop as soon as a working model is confirmed to conserve Gemini API quota.
    const prioritized: GeminiModelOption[] = [];
    const seen = new Set<string>();
    const addCandidate = (option?: GeminiModelOption) => {
      if (!option || seen.has(option.id)) return;
      seen.add(option.id);
      prioritized.push(option);
    };
    addCandidate(modelOptions.find((item) => item.id === modelDraft));
    const pool = modelOptions.filter((item) => !seen.has(item.id));
    while (pool.length && prioritized.length < 4) {
      const next = pickRecommendedGeminiModel(pool);
      if (!next) break;
      addCandidate(next);
      const index = pool.findIndex((item) => item.id === next.id);
      if (index >= 0) pool.splice(index, 1);
    }

    const results: GeminiModelCheck[] = [];
    try {
      for (const option of prioritized) {
        if (controller.signal.aborted) return;
        const probe = await probeGeminiModel(option.id, controller.signal);
        if (controller.signal.aborted) return;
        const result = { ...probe, modelId: option.id, displayName: option.displayName };
        results.push(result);
        setModelChecks([...results]);
        setModelCheckProgress(results.length);
        if (result.status === "key-error") {
          setGeminiTestResult({ ok: false, message: result.message });
          return;
        }
        if (result.status === "ready") {
          break;
        }
      }

      if (controller.signal.aborted) return;
      const ready = results.find((item) => item.status === "ready");
      if (ready && ready.modelId === modelDraft) {
        setGeminiTestResult({ ok: true, message: "Your selected model passed the live test (stopped early to save API quota)." });
      } else if (ready) {
        setModelDraft(ready.modelId);
        setGeminiTestResult({ ok: true, message: "Best working model selected: " + ready.displayName + " (stopped early to save API quota). Press Save settings to apply it." });
      } else {
        setGeminiTestResult({ ok: false, message: "No tested model passed the live check (" + results.length + " checked). Check quota and model access, then try again later." });
      }
    } catch (caught) {
      if (controller.signal.aborted || (caught instanceof DOMException && caught.name === "AbortError")) return;
      setGeminiTestResult({ ok: false, message: caught instanceof Error ? caught.message : "Could not check Gemini models." });
    } finally {
      if (modelCheckControllerRef.current === controller) {
        modelCheckControllerRef.current = null;
        setCheckingModels(false);
      }
    }
  };

  const saveModelSettings = () => {
    try {
      if (validModelSelection) {
        localStorage.setItem(STORAGE.model, modelDraft);
        setGeminiModel(modelDraft);
        setSettingsOpen(false); setGeminiTestResult(null);
        setNotice(
          uiLang === "my"
            ? `မော်ဒယ် ဆက်တင်ကို သိမ်းဆည်းပြီးပါပြီ (${modelDraft})။`
            : `Model settings saved (${modelDraft}).`,
        );
      } else if (loadingModels) {
        void listGeminiModels().then((options) => {
          if (options.some((item) => item.id === geminiModel)) return;
          const recommended = pickRecommendedGeminiModel(options)?.id;
          if (!recommended) return;
          setGeminiModel(recommended);
          try { localStorage.setItem(STORAGE.model, recommended); } catch { /* ignore storage quota errors */ }
        }).catch(() => { /* offline or discovery failed; runtime fallback still handles retries */ });
        setSettingsOpen(false); setGeminiTestResult(null);
        setNotice(
          uiLang === "my"
            ? `မော်ဒယ်စာရင်း ဆွဲတင်နေဆဲဖြစ်၍ လက်ရှိမော်ဒယ် (${geminiModel}) ကို ဆက်သုံးထားပါသည်။`
            : `Kept current model (${geminiModel}) while the model list finishes loading.`,
        );
      } else {
        setSettingsOpen(false); setGeminiTestResult(null);
        setNotice(
          uiLang === "my"
            ? `မော်ဒယ်စာရင်း မရရှိသေး၍ လက်ရှိမော်ဒယ် (${geminiModel}) ကို ဆက်သုံးထားပါသည်။`
            : `Model list unavailable — kept current model (${geminiModel}).`,
        );
      }
    } catch {
      setGeminiTestResult({
        ok: false,
        message: uiLang === "my"
          ? "Model setting could not be saved — ဘရောက်ဇာ Storage ပြည့်နေခြင်း သို့မဟုတ် ပိတ်ထားခြင်းဖြစ်နိုင်ပါသည်။ ထပ်မံစမ်းသပ်ပါ။"
          : "Model setting could not be saved in this browser. Please retry.",
      });
    }
  };

  return (
    <div className="cinema-app studio-dark">
      <header className="cinema-header">
        <div className="cinema-header-start">
          <button className="cinema-mobile-toggle" type="button" onClick={() => setMobileNavOpen((value) => !value)} aria-label={mobileNavOpen ? "Close navigation" : "Open navigation"}><LayoutDashboard size={18}/></button>
          <span className="cinema-brand"><strong>MM Storyboard</strong></span>
          <span className="cinema-header-sep" aria-hidden="true">/</span>
          <span className="cinema-current-project" title={storyboard?.projectTitle || form.topic || t.header.untitled}>{storyboard?.projectTitle || form.topic || t.header.untitled}</span>
        </div>
        <div className="cinema-header-end">
          <div className="cinema-lang-switch" role="group" aria-label={t.header.langToggleAria}>
            <button type="button" className={uiLang === "en" ? "active" : ""} aria-pressed={uiLang === "en"} onClick={() => changeUiLang("en")}>{t.header.langEn}</button>
            <button type="button" className={uiLang === "my" ? "active" : ""} aria-pressed={uiLang === "my"} onClick={() => changeUiLang("my")}>{t.header.langMy}</button>
          </div>
          {busySummary && (
            <div className="cinema-working-badge" role="status" aria-live="polite" title={busySummary.title}>
              <Loader2 size={13} className="spinning" />
              <span>{busySummary.badgeText}</span>
            </div>
          )}
          <button
            className={geminiStatus === "ready" ? "cinema-ai online" : geminiStatus === "checking" ? "cinema-ai" : "cinema-ai offline"}
            onClick={() => setSettingsOpen(true)}
            title={t.header.geminiTitle}
          >
            {geminiStatus === "ready" ? t.header.geminiReady : geminiStatus === "checking" ? t.header.geminiChecking : geminiStatus === "unconfigured" ? t.header.geminiKeyNeeded : t.header.geminiOffline}
          </button>
          <button className="cinema-icon-action" type="button" onClick={() => setLibraryOpen(true)} title={t.header.libraryTitle} aria-label={t.header.openLibrary}><FolderOpen size={16}/></button>
          <button className="cinema-save" disabled={Boolean(busy) || !hydrated || !mediaReady} onClick={() => void saveProject()}><Save size={15}/> {t.header.saveProject}</button>
          <details className="topbar-more cinema-more">
            <summary className="cinema-icon-action" aria-label={t.header.moreOptions} title={t.header.moreOptions}><MoreHorizontal size={18}/></summary>
            <div className="topbar-more-menu">
              <button className="quiet-button" disabled={Boolean(busy) || !hydrated} onClick={() => void exportZip()}><Download size={15}/> {t.header.backupZip}</button>
              <label className="quiet-button archive-upload"><Upload size={15}/> {t.header.importZip}<input type="file" accept=".zip" disabled={Boolean(busy) || !hydrated} onChange={(event) => {void importZip(event.target.files?.[0]);event.currentTarget.value = "";}}/></label>
              <button className="settings-button" onClick={() => setSettingsOpen(true)}><Settings size={15}/> {t.header.settings}</button>
            </div>
          </details>
        </div>
      </header>
      <div className="cinema-subbar">
        <div className="cinema-subbar-inner">
          <nav className={mobileNavOpen ? "cinema-nav-tabs mobile-open" : "cinema-nav-tabs"} aria-label={t.subbar.navAria}>
            {([
              ["brief", "01", t.subbar.stepBrief],
              ["screenplay", "02", t.subbar.stepScreenplay],
              ["storyboard", "03", t.subbar.stepStoryboard],
            ] as const).map(([id, number, label]) => {
              const active = step === id;
              const available = id === "brief" || (id === "screenplay" && Boolean(screenplay)) ||
                (id === "storyboard" && boardCurrent);
              return <button type="button" key={id} className={active ? "cinema-nav-tab active" : "cinema-nav-tab"} aria-current={active ? "step" : undefined}
                disabled={!available} onClick={() => navigateStudio(id)}><span className="cinema-nav-number">{number}</span><span>{label}</span></button>;
            })}
          </nav>
          <div className="cinema-subbar-meta" aria-label="Project summary">
            <span>{storyboard?.scenes.length || 0} {t.subbar.scenesUnit}</span>
            <span aria-hidden="true">·</span>
            <span>{storyboard?.scenes.reduce((n, scene) => n + scene.durationSeconds, 0) || form.targetDuration}s</span>
            <span aria-hidden="true">·</span>
            <span>{form.aspectRatio}</span>
          </div>
          <div className="cinema-nav-actions">
            <button type="button" disabled={!boardCurrent || Boolean(busy)} title={t.subbar.exportTitle} onClick={() => void downloadFlowScenes()}>{t.subbar.exportBtn}</button>
            <button type="button" title={t.subbar.newProjectTitle} disabled={Boolean(busy) || !hydrated} onClick={newProject}><Plus size={14}/> {t.subbar.newProject}</button>
          </div>
        </div>
      </div>
      <main className="cinema-main">
        <div className="cinema-content">
          <div className="cinema-workspace">
          {busySummary && (
            <div className="alert working-alert" role="status" aria-live="polite" data-busy-key={busy || ""}>
              <div className="working-alert-row">
                <Loader2 size={17} className="spinning working-alert-spinner" />
                <div className="working-alert-copy">
                  <strong>{busySummary.title}</strong>
                  <span>{busySummary.detail}</span>
                </div>
                <span className="working-alert-timer" aria-label={uiLang === "my" ? "ကြာချိန်" : "Elapsed time"}>
                  {formatElapsedTime(busySeconds)}
                </span>
                {busySummary.isAiTask && (
                  <button
                    type="button"
                    className="working-cancel-btn"
                    onClick={cancelAiWork}
                    aria-label={uiLang === "my" ? "AI လုပ်ဆောင်မှု ရပ်မယ် (Cancel)" : "Cancel AI generation"}
                  >
                    <X size={14} />
                    <span>{uiLang === "my" ? "ရပ်မယ် (Cancel)" : "Cancel"}</span>
                  </button>
                )}
              </div>
              <div className="working-progress-track" aria-hidden="true">
                <div className="working-progress-bar" />
              </div>
            </div>
          )}
          {error && (
            <div className="alert error-alert" role="alert">
              <div className="error-alert-main">
                <AlertCircle size={16} />
                <div className="error-alert-copy">
                  <span>{error}</span>
                  {isModelRecoveryError && (
                    <div className="error-alert-actions">
                      {geminiModel !== "gemini-3.5-flash" && (
                        <button type="button" className="secondary-button" onClick={() => switchToFastModel("gemini-3.5-flash", "Gemini 3.5 Flash")}>
                          {uiLang === "my" ? "Gemini 3.5 Flash (မြန်ဆန်) သို့ ပြောင်းမယ်" : "Switch to Gemini 3.5 Flash"}
                        </button>
                      )}
                      {geminiModel !== "gemini-3.5-flash-lite" && (
                        <button type="button" className="secondary-button" onClick={() => switchToFastModel("gemini-3.5-flash-lite", "Gemini 3.5 Flash Lite")}>
                          {uiLang === "my" ? "3.5 Flash Lite (အမြန်ဆုံး) သုံးမယ်" : "Use 3.5 Flash Lite"}
                        </button>
                      )}
                      <button type="button" className="quiet-button" onClick={() => setSettingsOpen(true)}>
                        {uiLang === "my" ? "မော်ဒယ် ဆက်တင်ဖွင့်မယ်" : "Open Settings"}
                      </button>
                    </div>
                  )}
                </div>
                <button className="alert-dismiss" onClick={() => setError("")} aria-label="Dismiss"><X size={15} /></button>
              </div>
            </div>
          )}
          {recoveryNote && (
            <div className="alert success-alert" role="status">
              <div className="error-alert-main">
                <CheckCircle2 size={16} />
                <div className="error-alert-copy">
                  <span>
                    {uiLang === "my"
                      ? `${recoveryNote.requestedModel || "လက်ရှိမော်ဒယ်"} ${recoveryNote.reason === "timeout" ? "အဖြေကြာနေ၍" : "busy ဖြစ်နေ၍"} ${recoveryNote.modelUsed} ဖြင့် အလိုအလျောက် ပြီးမြောက်အောင် ထုတ်ပေးလိုက်ပါသည်။`
                      : `${recoveryNote.requestedModel || "Selected model"} ${recoveryNote.reason === "timeout" ? "timed out" : "was overloaded"}, so the request completed automatically using ${recoveryNote.modelUsed}.`}
                  </span>
                  {geminiModel !== recoveryNote.modelUsed && (
                    <div className="error-alert-actions">
                      <button type="button" className="secondary-button" onClick={() => switchToFastModel(recoveryNote.modelUsed, recoveryNote.modelUsed)}>
                        {uiLang === "my" ? `${recoveryNote.modelUsed} ကို ပုံသေထားမယ်` : `Keep using ${recoveryNote.modelUsed}`}
                      </button>
                    </div>
                  )}
                </div>
                <button className="alert-dismiss" onClick={() => setRecoveryNote(null)} aria-label="Dismiss fallback notice"><X size={15} /></button>
              </div>
            </div>
          )}
          {notice && <div className="alert success-alert" role="status"><CheckCircle2 size={16} /><span>{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss"><X size={15} /></button></div>}

          {step === "brief" && <section className="panel brief-panel">
            <div className="section-heading">
              <div><h2>{t.brief.heading}</h2><p>{form.promptMode === "english" ? t.brief.subheadingEnglish : t.brief.subheading}</p></div>
            </div>
            <div className="form-content">
              <div className="quick-template-strip" aria-label={uiLang === "my" ? "အမြန်စမ်းသုံးနိုင်မည့် Topic နမူနာများ" : "Quick topic templates"}>
                <div className="quick-template-head">
                  <span className="quick-template-label"><Sparkles size={13} /> {uiLang === "my" ? "အမြန်စမ်းသုံးနိုင်မည့် နမူနာခလုတ်များ (၁ ချက်နှိပ်ရုံ)" : "Quick templates (1-click fill)"}</span>
                </div>
                <div className="quick-template-grid">
                  {QUICK_BRIEF_TEMPLATES.map((template) => {
                    const label = uiLang === "my" ? template.labelMy : template.labelEn;
                    const summary = uiLang === "my" ? template.summaryMy : template.summaryEn;
                    const isChosen = activeTemplateId === template.id;
                    return (
                      <button
                        type="button"
                        key={template.id}
                        className={isChosen ? "quick-template-card chosen" : "quick-template-card"}
                        aria-pressed={isChosen}
                        disabled={Boolean(busy) || !hydrated}
                        onClick={() => {
                          if (!hydrated || busy) return;
                          setActiveTemplateId(template.id);
                          setForm((current) => applyBriefTemplate(current, template.id, uiLang));
                          setError("");
                          setNotice(
                            uiLang === "my"
                              ? `"${template.labelMy}" နမူနာကို Brief ထဲ အပြည့်ဖြည့်ပြီးပါပြီ။ လိုအပ်သလို ပြင်ဆင်ပြီး ဆက်သွားနိုင်ပါတယ်။`
                              : `Applied "${template.labelEn}" template to your brief.`,
                          );
                        }}
                      >
                        <div className="quick-template-top">
                          <strong>{label}</strong>
                          <span className="quick-template-badge">{template.badge}</span>
                        </div>
                        <small>{summary}</small>
                      </button>
                    );
                  })}
                </div>
              </div>
              <Field label={t.brief.topicLabel} hint={t.brief.topicHint}>
                <textarea className="input topic-input" value={form.topic} onChange={(event) => updateForm("topic", event.target.value)} placeholder={t.brief.topicPlaceholder} rows={3} />
              </Field>
              <div className="form-grid three-columns">
                <Field label={t.brief.platformLabel}>
                  <select
                    className="input select-input"
                    disabled={Boolean(busy) || !hydrated}
                    value={form.platform}
                    onChange={(event) => {
                      if (!hydrated || busy) return;
                      const nextPlatform = event.target.value as Platform;
                      setForm((current) => ({ ...current, platform: nextPlatform, aspectRatio: defaultAspectRatioForPlatform(nextPlatform) }));
                      setError("");
                    }}
                  >
                    {PLATFORMS.map((item) => <option key={item}>{item}</option>)}
                  </select>
                </Field>
                <Field label={t.brief.aspectRatioLabel}>
                  <select className="input select-input" value={form.aspectRatio} onChange={(event) => updateForm("aspectRatio", event.target.value as VideoForm["aspectRatio"])}>
                    <option value="9:16">{t.brief.aspectOptions["9:16"]}</option>
                    <option value="16:9">{t.brief.aspectOptions["16:9"]}</option>
                  </select>
                </Field>
                <Field label={t.brief.runtimeLabel}><select className="input select-input" value={form.targetDuration} onChange={(event) => updateForm("targetDuration", Number(event.target.value))}>{Array.from(new Set([15, 30, 45, 60, 90, 120, form.targetDuration])).sort((a, b) => a - b).map((item) => <option key={item} value={item}>{item} {t.brief.secondsUnit}</option>)}</select></Field>
              </div>

              <div className="subsection-label"><span>{t.brief.promptModeLabel}</span><span className="subsection-line" /></div>
              <div className="form-grid two-columns" role="group" aria-label={t.brief.promptModeLabel}>
                {([
                  ["bilingual", t.brief.promptModeBilingualTitle, t.brief.promptModeBilingualHint],
                  ["english", t.brief.promptModeEnglishTitle, t.brief.promptModeEnglishHint],
                ] as const).map(([mode, title, hint]) => {
                  const chosen = (form.promptMode ?? "bilingual") === mode;
                  return <button type="button" key={mode} className={chosen ? "style-option chosen" : "style-option"} aria-pressed={chosen} onClick={() => updateForm("promptMode", mode === "english" ? "english" : undefined)}>
                    <span className="style-option-title">{title}</span>
                    <small className="style-option-hint">{hint}</small>
                    {chosen && <span className="selected-check"><Check size={11} /></span>}
                  </button>;
                })}
              </div>

              <div className="subsection-label"><span>{t.brief.visualStyleLabel}</span><span className="subsection-line" /></div>
              <VisualStyleStudio
                form={form}
                savedStyles={savedStyles}
                uiLang={uiLang}
                disabled={Boolean(busy) || !hydrated}
                styleNames={t.brief.styleNames}
                styleHints={t.brief.styleHints}
                mainStyles={STYLES}
                onSelectMainStyle={selectMainVisualStyle}
                onSelectSubStyle={(subStyleId) => updateForm("visualSubStyle", subStyleId)}
                onChangeCustomStyle={(value) => updateForm("customVisualStyle", value)}
                onClearStyleLock={() => updateForm("lockedVisualBible", "")}
                onSaveStyle={(name) => saveStylePreset(name)}
                onApplySavedStyle={applySavedStyle}
                onDeleteSavedStyle={deleteSavedStyle}
              />

              <button className="advanced-toggle" aria-expanded={showAdvanced} onClick={() => setShowAdvanced((current) => !current)}><Settings size={14} /> {t.brief.productionSettings} <span>{t.brief.productionSettingsHint}</span>{showAdvanced ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</button>
              {showAdvanced && <div className="advanced-content">
              <Field label={t.brief.goalLabel}><input className="input" value={form.goal} onChange={(event) => updateForm("goal", event.target.value)} placeholder={t.brief.goalPlaceholder} /></Field>
              <div className="form-grid two-columns">
                <Field label={t.brief.outputLangLabel} hint={t.brief.outputLangHint}><select className="input select-input" value={form.language} onChange={(event) => updateForm("language", event.target.value as Language)}>{LANGUAGES.map((item) => <option key={item} value={item}>{t.brief.outputLangOptions[item] ?? item}</option>)}</select></Field>
                <Field label={t.brief.audienceLabel}><input className="input" value={form.audience} onChange={(event) => updateForm("audience", event.target.value)} placeholder={t.brief.audiencePlaceholder} /></Field>
              </div>
              <div className="preset-bar">
                <label className="field preset-bar-select"><span className="field-label">{t.brief.presetLabel}</span><select className="input" defaultValue="" disabled={Boolean(busy) || !hydrated} onChange={(event) => { const preset = presets.find((item) => item.id === event.target.value); if (preset) { setForm((current) => normalizeLoadedForm({ ...stripImages(current), ...preset.settings }, current.referenceImages)); setNotice("Applied " + preset.name); } event.currentTarget.value = ""; }}><option value="">{t.brief.applyPresetPlaceholder}</option>{presets.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
                <div className="preset-bar-save"><input className="input" aria-label={t.brief.presetNameAria} placeholder={t.brief.presetNamePlaceholder} maxLength={100} value={presetName} onChange={(event) => setPresetName(event.target.value)} /><button className="secondary-button" disabled={Boolean(busy) || !hydrated} onClick={savePreset}>{t.brief.savePreset}</button></div>
                {presets.length > 0 && <select className="input preset-bar-delete" aria-label={t.brief.deletePresetAria} disabled={Boolean(busy) || !hydrated} defaultValue="" onChange={(event) => { if (!hydrated || busy) return; setPresets((items) => items.filter((item) => item.id !== event.target.value)); event.currentTarget.value = ""; }}><option value="">{t.brief.deletePresetPlaceholder}</option>{presets.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select>}
              </div>

                <div className="form-grid three-columns">
                  <Field label={t.brief.flowModelLabel}><select className="input select-input" value={form.flowModel} onChange={(event) => updateForm("flowModel", event.target.value as FlowModel)}>{FLOW_MODELS.map((item) => <option key={item}>{item}</option>)}</select></Field>
                  <Field label={t.brief.generationModeLabel}><select className="input select-input" value={form.generationMode} onChange={(event) => updateForm("generationMode", event.target.value as GenerationMode)}>{MODES.map((item) => <option key={item}>{item}</option>)}</select></Field>
                  <Field label={t.brief.clipLengthLabel}><select className="input select-input" value={form.clipDuration} onChange={(event) => updateForm("clipDuration", Number(event.target.value))}>{Array.from(new Set([4, 6, 8, 10, form.clipDuration])).sort((a, b) => a - b).map((item) => <option key={item} value={item}>{item} {t.brief.secondsUnit}</option>)}</select></Field>
                  <Field label={t.brief.audioPolicyLabel}><input className="input" value={form.audioPolicy} onChange={(event) => updateForm("audioPolicy", event.target.value)} /></Field>
                  <Field label={t.brief.textPolicyLabel}><input className="input" value={form.textPolicy} onChange={(event) => updateForm("textPolicy", event.target.value)} /></Field>
                </div>
            {compatibility && <div className="compatibility-note"><AlertCircle size={16} /><span>{compatibility}</span></div>}
                <Field label={t.brief.refNotesLabel} hint={t.brief.refNotesHint}><textarea className="input" value={form.referenceNotes} onChange={(event) => updateForm("referenceNotes", event.target.value)} rows={3} /></Field>
                <div className="upload-box">
                  <div className="upload-copy"><div className="upload-icon"><Upload size={16} /></div><div><strong>{t.brief.refImagesTitle} <span>{t.brief.optionalTag}</span></strong><p>{t.brief.refImagesDesc}</p></div></div>
                  <label className="upload-button"><Upload size={15} /> {t.brief.addImages}<input type="file" accept="image/*" multiple onChange={(event) => { void onImageUpload(event.target.files); event.currentTarget.value = ""; }} /></label>
                  {form.referenceImages.length > 0 && <div className="reference-list">{form.referenceImages.map((image, index) => <div className="reference-chip" key={image.name + "-" + index}><img src={image.previewUrl} alt={image.name} /><span>{image.name}</span><button onClick={() => updateForm("referenceImages", form.referenceImages.filter((_, i) => i !== index))} aria-label={"Remove " + image.name}><X size={13} /></button></div>)}</div>}
                </div>
              </div>}
              <div className="brief-footer">
                <div className="footer-info footer-model-picker">
                  <label className="inline-model-label">
                    <span>{t.brief.modelFooterPrefix}</span>
                    <select
                      className="input inline-model-select"
                      aria-label={uiLang === "my" ? "အမြန်ရွေး Prompt မော်ဒယ်" : "Quick prompt model"}
                      value={geminiModel}
                      disabled={Boolean(busy)}
                      onChange={(event) => selectQuickBriefModel(event.target.value)}
                    >
                      {!briefModelPresets.some((item) => item.id === geminiModel) && (
                        <option value={geminiModel}>{geminiModel}</option>
                      )}
                      {briefModelPresets.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.displayName} ({uiLang === "my" ? item.badgeMy : item.badgeEn})
                        </option>
                      ))}
                    </select>
                  </label>
                  <button className="inline-link" type="button" onClick={() => setSettingsOpen(true)}>{t.brief.changeModel}</button>
                </div>
                <button className="primary-button generate-button" onClick={() => void generateScreenplays()} disabled={Boolean(busy) || !hydrated}>{busy === "screenplays" && <Loader2 size={15} className="spinning" />}{busy === "screenplays" ? t.brief.generatingScreenplays : (form.promptMode === "english" ? t.brief.generateScreenplaysEnglish : t.brief.generateScreenplays)}</button>
              </div>
            </div>
          </section>}

          {step === "brief" && <details className="panel existing-screenplay-panel">
            <summary className="section-heading existing-screenplay-summary">
              <div><h2>{t.brief.existingHeading}</h2><p>{t.brief.existingSubheading}</p></div>
              <ChevronDown size={16} className="existing-screenplay-chevron" />
            </summary>
            <div className="form-content">
              <Field label={t.brief.existingTitleLabel}><input className="input" maxLength={120} value={existingScreenplayTitle} onChange={(event) => setExistingScreenplayTitle(event.target.value)} placeholder={t.brief.existingTitlePlaceholder} /></Field>
              <Field label={t.brief.existingDraftLabel} hint={t.brief.existingDraftHint}>
                <textarea className="input topic-input" aria-label={t.brief.existingDraftLabel} rows={12} maxLength={100000} value={existingScreenplayDraft} onChange={(event) => setExistingScreenplayDraft(event.target.value)} placeholder={t.brief.existingDraftPlaceholder} />
              </Field>
              <div className="workflow-toolbar">
                <label className="upload-button"><Upload size={15} /> {t.brief.uploadScriptFile}<input type="file" accept=".txt,.md,.fountain,text/plain,text/markdown" disabled={Boolean(busy) || !hydrated} onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.currentTarget.value = "";
                  if (!file) return;
                  if (file.size > 500000) { setError("Screenplay ဖိုင်က 500 KB ထက်ကြီးနေပါတယ်။ ပိုတိုသော TXT / MD ဖိုင်ကို သုံးပါ။"); return; }
                  void file.text().then((content) => {
                    if (content.length > 100000) throw new Error("Screenplay စာသားက 100,000 characters ထက်ကျော်နေပါတယ်။");
                    setExistingScreenplayDraft(normalizeExistingScreenplay(content));
                    setExistingScreenplayTitle((current) => current.trim() ? current : file.name.replace(/\.[^.]+$/, ""));
                    setError(""); setNotice("Screenplay file loaded. Review detected scenes and continue.");
                  }).catch((caught) => setError(caught instanceof Error ? caught.message : "Could not read screenplay file."));
                }} /></label>
                <span className="field-hint">{screenplaySceneCount(normalizeExistingScreenplay(existingScreenplayDraft))} {t.brief.detectedScenes}</span>
                <button className="primary-button" disabled={Boolean(busy) || !hydrated || !existingScreenplayDraft.trim()} onClick={() => void startFromExistingScreenplay()}><ChevronRight size={16} />{t.brief.continueExisting}</button>
              </div>
            </div>
          </details>}

          {screenplay && step === "screenplay" && <ScreenplayStudio key={projectId} value={screenplay} form={form} board={storyboard} busy={Boolean(busy) || !hydrated} busyTask={busy} model={geminiModel} uiLang={uiLang} acquireSignal={acquireAiSignal} onChange={setScreenplay} onBoard={(next) => { remember("Before approved scene generation"); setStoryboard(next); setInspectorSceneId(null); setStoryboardView("scenes"); setActiveBRollId(null); setStep("storyboard"); const inventoryCount = screenplay.inventory?.scenes.length ?? 0; if (inventoryCount > next.scenes.length) { const mergedCount = inventoryCount - next.scenes.length; setNotice(uiLang === "my" ? `နောက်ခံ၊ ရိုက်ကွက်နှင့် ဇာတ်လမ်း beat တူနေသော ဆက်တိုက် Scene ${mergedCount} ခုကို အလိုအလျောက် ပေါင်းစည်းပေးပြီးပါပြီ (${inventoryCount} → ${next.scenes.length} scenes)။` : `Automatically merged ${mergedCount} consecutive scene(s) sharing background, framing, and narrative beat (${inventoryCount} → ${next.scenes.length} scenes).`); } }} onBusy={setBusy} onError={setError} />}
          {!storyboard && history.length > 0 && <div className="workflow-toolbar"><label className="field"><span className="field-label">{t.storyboard.prevVersionsLabel}</span><select className="input" value={versionId} onChange={(event) => setVersionId(event.target.value)}><option value="">{t.storyboard.chooseVersionOption}</option>{history.map((version) => <option key={version.id} value={version.id}>{version.label} · {new Date(version.createdAt).toLocaleString()}</option>)}</select></label><button className="secondary-button" disabled={!versionId || Boolean(busy)} onClick={restoreVersion}>{t.storyboard.restoreVersionBtn}</button></div>}
          {pipelineCurrent(screenplay, form, storyboard) && storyboard?.promptLanguage === "my" && step === "storyboard" && <>
            <BurmeseDraftEditor key={projectId} referencesLocked={Boolean(screenplay)} board={storyboard} form={form} assets={projectAssets} model={geminiModel} busy={Boolean(busy) || !hydrated} busyTask={busy} uiLang={uiLang} canUndo={history.length > 0} undoLabel={history[0]?.label} acquireSignal={acquireAiSignal} onUndo={undoLastAction} onChange={updateBurmeseDraft} onBusy={setBusy} onError={setError} onDownloadZip={() => void downloadFlowScenes()} onTranslate={() => void translateDraft()} onSave={() => void saveProject()} onRetryReferences={() => void retryReferences()} onGenerateBRolls={() => void generateBRolls()} onSaveStyleWithLock={(name, lockedBible) => saveStylePreset(name, lockedBible)} />
            <details className="workspace-advanced">
              <summary>{t.storyboard.versionHistoryLabel} ({history.length})</summary>
              <div className="workflow-toolbar">
                <button className="secondary-button" disabled={Boolean(busy) || !hydrated} onClick={() => { remember("Saved version"); setNotice(uiLang === "my" ? "Version မှတ်တမ်းသိမ်းပြီးပါပြီ။" : "Version saved in history."); }}><History size={15} /> {t.storyboard.saveVersionBtn}</button>
                <select className="input" aria-label={uiLang === "my" ? t.storyboard.versionHistoryLabel : "Storyboard version"} value={versionId} onChange={(event) => setVersionId(event.target.value)}><option value="">{t.storyboard.chooseEarlierOption}</option>{history.map((version) => <option value={version.id} key={version.id}>{new Date(version.createdAt).toLocaleString()} · {version.label}</option>)}</select>
                <button className="secondary-button" disabled={!versionId || Boolean(busy)} onClick={restoreVersion}>{t.storyboard.restoreVersionBtn}</button>
              </div>
            </details>
          </>}
          {pipelineCurrent(screenplay, form, storyboard) && storyboard && storyboard.promptLanguage !== "my" && step === "storyboard" && <section className="storyboard-section">
            <div className="section-heading results-heading">
              <div><h2>{storyboard.projectTitle || t.storyboard.heading}</h2><p>{storyboard.scenes.length} {t.subbar.scenesUnit} · {storyboard.scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0)}s · {form.aspectRatio}</p></div>
              <div className="storyboard-actions">
                <button
                  type="button"
                  className="secondary-button undo-toolbar-btn"
                  disabled={Boolean(busy) || !hydrated || !history.length}
                  onClick={undoLastAction}
                  title={history[0]?.label ? `${uiLang === "my" ? "နောက်ပြန်ဆုတ်:" : "Undo:"} ${history[0].label}` : (uiLang === "my" ? "နောက်ဆုံးပြင်ဆင်မှုကို ၁ ချက်တည်းဖြင့် နောက်ပြန်ဆုတ်မယ်" : "Undo last change")}
                >
                  <RotateCcw size={14} /> {uiLang === "my" ? "နောက်ပြန်ဆုတ်" : "Undo"}
                </button>
                <button className="primary-button small-primary" onClick={() => void copyText(completePromptTextForExport(storyboard, form), "Complete prompt package", uiLang === "my" ? "Prompt Package အားလုံး Copy ယူပြီးပါပြီ ✓" : "Copied Complete Prompt Package ✓")}><Copy size={14} /> {copied === "Complete prompt package" ? t.storyboard.copied : t.draftEditor.copyEnglishBtn}</button>
                <button className="secondary-button" disabled={Boolean(busy)} onClick={() => void downloadFlowScenes()}><Download size={14} /> {t.draftEditor.downloadZipBtn}</button>
                <button className="quiet-button" disabled={Boolean(busy)} onClick={() => void makeBurmeseDraft()}>{busy === "translation" && <Loader2 size={14} className="spinning" />}{busy === "translation" ? t.draftEditor.translatingBtn : t.storyboard.switchToBurmese}</button>
              </div>
            </div>
            <div className="storyboard-style-lock-wrap">
              <SaveStyleLockBar
                defaultName={storyboard.projectTitle || form.topic}
                visualBibleToLock={storyboard.visualBible}
                uiLang={uiLang}
                disabled={Boolean(busy) || !hydrated}
                onSaveStyleWithLock={(name, lockedBible) => saveStylePreset(name, lockedBible)}
              />
            </div>
            {compatibility && <div className="compatibility-note"><AlertCircle size={16} /><span>{compatibility}</span></div>}
            {mergeAnalysis.mergeCount > 0 && (
              <div className="studio-inline-alert" role="status">
                <span>
                  {t.draftEditor.streamlineBannerPrefix}{" "}
                  {mergeAnalysis.groups.map((group) => `Scene ${group.sourceSceneNumbers.join("+")} (${group.framingLabel})`).join(", ")}.
                </span>{" "}
                <button type="button" className="secondary-button" disabled={Boolean(busy) || !hydrated} onClick={streamlineScenes}>
                  {t.draftEditor.streamlineBtn} ({mergeAnalysis.originalCount} → {mergeAnalysis.streamlinedCount})
                </button>
              </div>
            )}
            <FlowProgressBar
              board={storyboard}
              uiLang={uiLang}
              onReset={handleResetFlowChecklist}
              onSelectSection={(section) => {
                if (section === "broll") setStoryboardView("broll");
                else if (section === "scenes") setStoryboardView("scenes");
                else if (section === "references" && refsDrawerRef.current) {
                  refsDrawerRef.current.open = true;
                  refsDrawerRef.current.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
                }
              }}
            />
            <nav className="v2-tabs" aria-label="Storyboard workspace">
              <button
                type="button"
                className={storyboardView === "scenes" ? "active" : ""}
                onClick={() => setStoryboardView("scenes")}
              >
                {t.draftEditor.tabScenes} ({storyboard.scenes.length})
              </button>
              <button
                type="button"
                className={storyboardView === "shots" ? "active" : ""}
                onClick={() => setStoryboardView("shots")}
              >
                {t.draftEditor.tabShots}{(() => {
                  const totalShots = storyboard.scenes.reduce((sum, item) => sum + (item.shots?.length || 0), 0);
                  return totalShots ? ` (${totalShots})` : "";
                })()}
              </button>
              <button
                type="button"
                className={storyboardView === "broll" ? "active" : ""}
                onClick={() => setStoryboardView("broll")}
              >
                {t.bRoll.tabLabel}{storyboard.bRolls?.length ? ` (${storyboard.bRolls.length})` : ""}
              </button>
            </nav>
            {storyboardView === "shots" ? (
              <ShotBreakdownStudio
                board={storyboard}
                form={form}
                assets={projectAssets}
                model={geminiModel}
                busy={Boolean(busy) || !hydrated}
                busyTask={busy}
                uiLang={uiLang}
                acquireSignal={acquireAiSignal}
                onChange={(next) => {
                  remember("Before editing shot breakdown", true);
                  setStoryboard(next);
                }}
                onBusy={setBusy}
                onError={setError}
                onDownloadZip={() => void downloadFlowScenes()}
                onSave={() => void saveProject()}
              />
            ) : storyboardView === "broll" ? (
              <BRollPanel
                board={storyboard}
                form={form}
                busy={Boolean(busy) || !hydrated}
                uiLang={uiLang}
                initialActiveId={activeBRollId}
                onChange={(next) => {
                  remember("Before editing B-Roll", true);
                  setStoryboard(next);
                }}
                onGenerateBRolls={() => void generateBRolls()}
                onDownloadZip={() => void downloadFlowScenes()}
              />
            ) : (
              <>
                <div className="studio-sequence-strip" aria-label="Storyboard scene timeline">
                  {storyboard.scenes.map((scene) => (
                    <button
                      type="button"
                      key={scene.id}
                      aria-label={"Select storyboard scene " + scene.sceneNumber + (scene.flowDone ? " (done in Flow)" : "")}
                      className={"studio-sequence-item" + (inspectorScene?.id === scene.id ? " selected" : "") + (scene.flowDone ? " done" : "")}
                      onClick={() => setInspectorSceneId(scene.id)}
                    >
                      <span className="studio-sequence-item-num">
                        {String(scene.sceneNumber).padStart(2, "0")}
                        {scene.flowDone && <span className="studio-sequence-done-badge" aria-hidden="true"><Check size={11} /></span>}
                      </span>
                      <span className="studio-sequence-item-title">{scene.title}</span>
                      <span className="studio-sequence-item-dur">{scene.durationSeconds}s</span>
                    </button>
                  ))}
                </div>
                <div className="studio-storyboard-workspace v2-storyboard-workspace"><div className="scene-list">
                  {storyboard.scenes.filter((scene) => scene.id === (inspectorScene?.id || storyboard.scenes[0]?.id)).map((scene) => {
                    const { previous, next } = adjacentScenes(scene, storyboard);
                    const sameLocationAsPrevious = Boolean(previous && sharesBackgroundReference(previous, scene, storyboard));
                    const preview = projectAssets.find((asset) => asset.kind === "scene" && asset.sceneId === scene.id);
                    const linkedBRolls = (storyboard.bRolls || []).filter((clip) => clip.targetSceneNumber === scene.sceneNumber);
                    return <article id={"studio-scene-" + scene.id} className={inspectorScene?.id === scene.id ? "scene-card studio-scene-selected" : "scene-card"} key={scene.id}>
                      {preview && <div className="studio-scene-cover" onClick={() => setInspectorSceneId(scene.id)}>
                        <img src={"data:" + preview.mimeType + ";base64," + preview.data} alt={"Generated scene " + scene.sceneNumber} loading="lazy" />
                        <span className="studio-scene-cover-count">SCENE {String(scene.sceneNumber).padStart(2,"0")}</span>
                      </div>}
                      <div className="scene-card-head">
                        <div className={scene.flowDone ? "scene-number done" : "scene-number"}>{String(scene.sceneNumber).padStart(2, "0")}</div>
                        <div className="scene-title-area"><input className="scene-title-input" disabled={scene.locked || Boolean(busy) || !hydrated} value={scene.title} onChange={(event) => updateScene(scene.id, { title: event.target.value })} aria-label={t.storyboard.sceneTitleAria} /><div className="scene-tags"><span><Clock3 size={12} /> {scene.durationSeconds}{t.storyboard.clipUnitLabel}</span><span><Film size={12} /> {scene.shotSize || (uiLang === "my" ? "ရိုက်ကွက်" : "Shot plan")}</span></div></div>
                        <button
                          type="button"
                          className={scene.flowDone ? "flow-done-toggle done" : "flow-done-toggle"}
                          aria-pressed={Boolean(scene.flowDone)}
                          disabled={Boolean(busy) || !hydrated}
                          onClick={() => handleToggleSceneFlowDone(scene.id)}
                          title={uiLang === "my" ? "Flow မှာထုတ်ပြီးပြီ မှတ်ရန် / ဖြုတ်ရန်" : "Mark or unmark as generated in Flow"}
                        >
                          <Check size={14} />
                          <span>{scene.flowDone ? (uiLang === "my" ? "Flow မှာထုတ်ပြီးပြီ ✓" : "Done in Flow ✓") : (uiLang === "my" ? "Flow မှာထုတ်ပြီးပြီ" : "Mark done in Flow")}</span>
                        </button>
                        <button className="icon-button" onClick={() => void regenerateScenes([scene.id])} disabled={Boolean(busy) || scene.locked} title={uiLang === "my" ? "Scene ပြန်ထုတ်မယ်" : "Regenerate scene"}><RefreshCw className={busy === scene.id ? "spinning" : ""} size={16} /></button>
                      </div>
                      <div className="scene-prompts-direct">
                        <div className="scene-prompt-refs">
                          <div><strong>{t.storyboard.refsUsedLabel}</strong> <span>{sceneReferenceList(scene, storyboard)}</span></div>
                          {linkedBRolls.length > 0 && (
                            <button
                              type="button"
                              className="inline-link scene-broll-jump"
                              onClick={() => {
                                setActiveBRollId(linkedBRolls[0].id);
                                setStoryboardView("broll");
                              }}
                            >
                              {uiLang === "my"
                                ? `B-Roll ${linkedBRolls.length} ခုကြည့်မယ် →`
                                : `${linkedBRolls.length} B-Roll prompt${linkedBRolls.length > 1 ? "s" : ""} →`}
                            </button>
                          )}
                        </div>
                        <div className="scene-prompt-block">
                          <div className="scene-prompt-block-head">
                            <span className="field-label">{t.storyboard.sceneImagePromptLabel} {scene.sceneNumber}</span>
                            <button type="button" className="secondary-button" onClick={() => void copyText(sceneImagePrompt(scene, storyboard, form), "Scene " + scene.sceneNumber + " image prompt", uiLang === "my" ? `Scene ${String(scene.sceneNumber).padStart(2, "0")} Image Prompt Copy ယူပြီးပါပြီ ✓` : `Copied Scene ${String(scene.sceneNumber).padStart(2, "0")} Image Prompt ✓`)}><Copy size={13} /> {copied === "Scene " + scene.sceneNumber + " image prompt" ? t.storyboard.copied : t.storyboard.copySceneImgBtn}</button>
                          </div>
                          <textarea className="input" aria-label={"Scene image prompt " + scene.sceneNumber} readOnly rows={4} value={sceneImagePrompt(scene, storyboard, form)} />
                        </div>
                        <div className="scene-prompt-block">
                          <div className="scene-prompt-block-head">
                            <span className="field-label">{t.storyboard.flowVideoPromptLabel}</span>
                            <button type="button" className="primary-button small-primary" onClick={() => void copyText(promptWithReferences({ ...scene, flowPrompt: sceneVideoPrompt(scene, storyboard!, form) }, projectAssets), "Scene " + scene.sceneNumber + " prompt", uiLang === "my" ? `Scene ${String(scene.sceneNumber).padStart(2, "0")} Video Prompt Copy ယူပြီးပါပြီ ✓` : `Copied Scene ${String(scene.sceneNumber).padStart(2, "0")} Video Prompt ✓`)}><Copy size={13} /> {copied === "Scene " + scene.sceneNumber + " prompt" ? t.storyboard.copied : t.storyboard.copyFlowPrompt}</button>
                          </div>
                          <textarea className="input prompt-editor" aria-label="Google Flow prompt" disabled={scene.locked || Boolean(busy) || !hydrated} value={scene.flowPrompt} onChange={(event) => updateScene(scene.id, { flowPrompt: event.target.value })} rows={7} />
                        </div>
                        {scene.voiceover.trim() && <div className="scene-prompt-voiceover"><strong>{t.storyboard.voiceoverLabel}</strong> <span>{scene.voiceover}</span></div>}
                        <div className="scene-card-pagination">
                          <button type="button" className="secondary-button" disabled={inspectorIndex <= 0} onClick={() => { const prev = storyboard.scenes[inspectorIndex - 1]; if (prev) setInspectorSceneId(prev.id); }}><ArrowLeft size={14} /> {t.storyboard.prevBtn}</button>
                          <div className="scene-card-pagination-actions">
                            <span className="scene-card-pagination-count">{inspectorIndex + 1} / {storyboard.scenes.length}</span>
                            <button
                              type="button"
                              className="primary-button small-primary"
                              onClick={() => void copyAndNextScene(scene)}
                            >
                              <Copy size={13} />
                              <span>
                                {inspectorIndex >= 0 && inspectorIndex < storyboard.scenes.length - 1
                                  ? (uiLang === "my" ? "Copy & နောက် Scene →" : "Copy & Next Scene →")
                                  : (uiLang === "my" ? "Copy (နောက်ဆုံး Scene)" : "Copy Final Scene")}
                              </span>
                            </button>
                          </div>
                          <button type="button" className="secondary-button" disabled={inspectorIndex < 0 || inspectorIndex >= storyboard.scenes.length - 1} onClick={() => { const nxt = storyboard.scenes[inspectorIndex + 1]; if (nxt) setInspectorSceneId(nxt.id); }}>{t.storyboard.nextBtn} <ChevronRight size={14} /></button>
                        </div>
                      </div>
                      <details className="scene-editor-details"><summary>{uiLang === "my" ? "Scene အသေးစိတ်၊ ကင်မရာ၊ အသံနှင့် ဆက်စပ်မှု ပြင်ရန်" : "Edit scene details, camera, audio & continuity"}</summary>
                        <div className="scene-controls">
                          <button className="secondary-button" disabled={Boolean(busy) || !hydrated} onClick={() => toggleLock(scene)}>{scene.locked ? <Lock size={14} /> : <Unlock size={14} />}{scene.locked ? t.storyboard.unlockBtn : t.storyboard.lockBtn}</button>
                          <button className="quiet-button" disabled={Boolean(busy) || scene.sceneNumber === 1} aria-label={"Move scene " + scene.sceneNumber + " up"} onClick={() => moveScene(scene, -1)}><ArrowUp size={15} /></button>
                          <button className="quiet-button" disabled={Boolean(busy) || scene.sceneNumber === storyboard.scenes.length} aria-label={"Move scene " + scene.sceneNumber + " down"} onClick={() => moveScene(scene, 1)}><ArrowDown size={15} /></button>
                          <button className="quiet-button" disabled={Boolean(busy) || scene.locked || storyboard.scenes.length <= 1} aria-label={"Delete scene " + scene.sceneNumber} onClick={() => removeScene(scene)}><Trash2 size={15} /></button>
                          <select className="input" aria-label={"Review status scene " + scene.sceneNumber} disabled={scene.locked || Boolean(busy) || !hydrated} value={scene.reviewStatus || "draft"} onChange={(event) => updateScene(scene.id, { reviewStatus: event.target.value as Scene["reviewStatus"], locked: event.target.value === "approved" })}><option value="draft">{t.storyboard.statusDraft}</option><option value="review">{t.storyboard.statusReview}</option><option value="approved">{t.storyboard.statusApproved}</option></select>
                        </div>
                        {(previous || next) && <div className="scene-bridge-panel" aria-label="Scene-to-scene continuity bridge">
                          <strong>{t.draftEditor.bridgeHeading} · Scene {scene.sceneNumber}</strong>
                          <div className="scene-bridge-grid">
                            {previous && <div className="scene-bridge-card">
                              <span className="scene-bridge-label">{t.draftEditor.incomingFrom} {previous.sceneNumber} · {previous.handoff === "CONTINUATION" ? t.draftEditor.continuationLabel : sameLocationAsPrevious ? t.draftEditor.sameLocCutLabel : "CUT"}</span>
                              <p>{previous.finalFrame.trim() || (uiLang === "my" ? "အရင် Scene ၏ အဆုံးပုံမရှိသေးပါ။" : "Previous scene final frame is empty.")}</p>
                              {previous.transition.trim() && <small>{uiLang === "my" ? "အကူးအပြောင်း:" : "Transition:"} {previous.transition}</small>}
                              <button type="button" className="secondary-button" disabled={Boolean(busy) || !hydrated || scene.locked || previous.locked || !previous.finalFrame.trim()} onClick={() => linkStoryboardScenes(previous, scene)}>{uiLang === "my" ? `Scene ${previous.sceneNumber} အဆုံးပုံဖြင့် ချိတ်မယ်` : `Link from Scene ${previous.sceneNumber} final frame`}</button>
                            </div>}
                            {next && <div className="scene-bridge-card">
                              <span className="scene-bridge-label">{t.draftEditor.outgoingTo} {next.sceneNumber} · {scene.handoff === "CONTINUATION" ? t.draftEditor.continuationLabel : "CUT"}</span>
                              <p>{next.openingFrame.trim() || (uiLang === "my" ? "နောက် Scene ၏ အစပုံမရှိသေးပါ။" : "Next scene opening frame is empty.")}</p>
                              {scene.transition.trim() && <small>{uiLang === "my" ? "အကူးအပြောင်း:" : "Transition:"} {scene.transition}</small>}
                              <button type="button" className="secondary-button" disabled={Boolean(busy) || !hydrated || scene.locked || next.locked || !scene.finalFrame.trim()} onClick={() => linkStoryboardScenes(scene, next)}>{uiLang === "my" ? `Scene ${next.sceneNumber} အစပုံသို့ ချိတ်မယ်` : `Link to Scene ${next.sceneNumber} opening frame`}</button>
                            </div>}
                          </div>
                        </div>}
                        <fieldset className="scene-content scene-fieldset" disabled={scene.locked || Boolean(busy) || !hydrated}>
                          <div className="form-grid three-columns">
                            <Field label={uiLang === "my" ? "ရိုက်ကွက်အရွယ်အစား" : "Shot size"}><input className="input" value={scene.shotSize} onChange={(event) => updateScene(scene.id, { shotSize: event.target.value })} /></Field>
                            <Field label={uiLang === "my" ? "ကင်မရာလှုပ်ရှားမှု" : "Camera movement"}><input className="input" value={scene.cameraMovement} onChange={(event) => updateScene(scene.id, { cameraMovement: event.target.value })} /></Field>
                            <Field label={uiLang === "my" ? "အလင်းအမှောင်" : "Lighting"}><input className="input" value={scene.lighting} onChange={(event) => updateScene(scene.id, { lighting: event.target.value })} /></Field>
                          </div>
                          <div className="form-grid three-columns">
                            <Field label={(uiLang === "my" ? "ထုတ်လုပ်မှုလမ်းကြောင်း Scene " : "Generation route scene ") + scene.sceneNumber}><select className="input" value={scenePreparationMode(scene, storyboard)} onChange={(event) => updateScene(scene.id, { preparationMode: event.target.value as Scene["preparationMode"] })}><option value="image-to-video">{uiLang === "my" ? "အဖွင့်ပုံထုတ်ပြီး Animate လုပ်မယ်" : "Create opening image, then animate"}</option><option value="text-to-video">{uiLang === "my" ? "Text မှ Video တိုက်ရိုက်ထုတ်မယ်" : "Direct text to video (image optional)"}</option></select></Field>
                            <Field label={(uiLang === "my" ? "နောက်ခံမြင်ကွင်း Scene " : "Background angle scene ") + scene.sceneNumber}><select className="input" value={scene.backgroundAngle || "A"} onChange={(event) => updateScene(scene.id, { backgroundAngle: event.target.value as Scene["backgroundAngle"] })}><option value="A">{uiLang === "my" ? "A · ရှေ့" : "A · Front"}</option><option value="B">{uiLang === "my" ? "B · ညာဘက်" : "B · Right"}</option><option value="C">{uiLang === "my" ? "C · နောက်ဘက်" : "C · Back"}</option><option value="D">{uiLang === "my" ? "D · ဘယ်ဘက်" : "D · Left"}</option></select><span className="field-hint">{sceneBackground(scene, storyboard)} · {t.storyboard.angleHint}</span></Field>
                            <Field label={(uiLang === "my" ? "နောက် Scene နှင့်ဆက်ရန် " : "Next scene connection ") + scene.sceneNumber}><select className="input" value={scene.handoff} onChange={(event) => updateScene(scene.id, { handoff: event.target.value as Scene["handoff"] })}><option value="CUT">{t.draftEditor.handoffCut}</option><option value="CONTINUATION">{t.draftEditor.handoffCont}</option></select></Field>
                          </div>
                          <div className="scene-edit-grid">
                            <Field label={uiLang === "my" ? "အသံအကျိုးသက်ရောက်မှု (SFX)" : "SFX"}><textarea className="input" value={scene.sfx ?? ""} onChange={(event) => updateScene(scene.id, { sfx: event.target.value })} rows={2} placeholder={uiLang === "my" ? "အသံအကျိုးသက်ရောက်မှု" : "Sound effects..."} /></Field>
                            <Field label={uiLang === "my" ? "ပြောစကား / Voiceover" : "Voiceover"}><textarea className="input" value={scene.voiceover} onChange={(event) => updateScene(scene.id, { voiceover: event.target.value })} rows={2} /></Field>
                            <Field label={t.storyboard.audioDirLabel}><textarea className="input" value={scene.audioNotes} onChange={(event) => updateScene(scene.id, { audioNotes: event.target.value })} rows={2} /></Field>
                          </div>
                          <div className="scene-extra-grid">
                            <Field label={t.storyboard.openingFrameLabel}><textarea className="input" value={scene.openingFrame} onChange={(event) => updateScene(scene.id, { openingFrame: event.target.value })} rows={2} /></Field>
                            <Field label={t.storyboard.finalFrameLabel}><textarea className="input" value={scene.finalFrame} onChange={(event) => updateScene(scene.id, { finalFrame: event.target.value })} rows={2} /></Field>
                            <Field label={t.storyboard.transitionLabel}><input className="input" value={scene.transition} onChange={(event) => updateScene(scene.id, { transition: event.target.value })} /></Field>
                            <Field label={t.storyboard.negPromptLabel}><textarea className="input" value={scene.negativePrompt} onChange={(event) => updateScene(scene.id, { negativePrompt: event.target.value })} rows={2} /></Field>
                            <Field label={t.storyboard.durationSecLabel}><input className="input" type="number" min={1} max={20} value={scene.durationSeconds} onChange={(event) => updateScene(scene.id, { durationSeconds: Math.max(1, Math.min(20, Math.round(Number(event.target.value)) || 1)) })} /></Field>
                            <Field label={t.storyboard.reviewNotesLabel}><input className="input" value={scene.reviewNotes || ""} onChange={(event) => updateScene(scene.id, { reviewNotes: event.target.value })} placeholder={t.storyboard.reviewNotesPlaceholder} /></Field>
                          </div>
                          <details className="field"><summary>{t.storyboard.completeFlowPrefix}</summary><textarea className="input" readOnly rows={10} aria-label={"Complete Flow prompt " + scene.sceneNumber} value={promptWithReferences({ ...scene, flowPrompt: sceneVideoPrompt(scene, storyboard, form) }, projectAssets)} /></details>
                        </fieldset>
                      </details>
                    </article>;
                  })}
                </div></div>
              </>
            )}
            <details ref={refsDrawerRef} className="workspace-advanced">
              <summary>{uiLang === "my" ? "Reference image prompts (Character / Background / Prop)" : "Reference image prompts"}{storyboard.referencePlan?.length ? ` (${storyboard.referencePlan.filter((item) => item.flowDone).length}/${storyboard.referencePlan.length})` : ""}</summary>
              <div className="tools-drawer-sections">
                <div className="workflow-toolbar">
                  <button className="secondary-button" disabled={Boolean(busy) || !hydrated} onClick={() => void retryReferences()}>{busy === "assets" && <Loader2 size={14} className="spinning" />}{t.storyboard.prepareRefsBtn}</button>
                  {Boolean(storyboard.referencePlan?.length) && <button className="secondary-button" onClick={() => { downloadText(fileSlug(storyboard.projectTitle) + "-reference-prompts.txt", referencePromptPack(storyboard, form), "text/plain;charset=utf-8"); }}><Download size={14} /> {t.storyboard.downloadRefPromptsBtn}</button>}
                  {assetProgress && <span role="status">{assetProgress}</span>}
                </div>
                {(["character", "background", "prop"] as const).map((kind) => storyboard.referencePlan?.some((item) => item.kind === kind) ? <section key={kind} className="ref-kind-section" aria-label={kind + " prompts"}>
                  <h3>{kind === "character" ? (uiLang === "my" ? "Character prompts · ဇာတ်ကောင်ပုံထုတ်ရန်" : "Character prompts") : kind === "background" ? (uiLang === "my" ? "Background prompts · နောက်ခံပုံထုတ်ရန်" : "Background prompts") : (uiLang === "my" ? "Prop / product prompts" : "Prop / product prompts")} ({storyboard.referencePlan.filter((item) => item.kind === kind).length})</h3>
                  {storyboard.referencePlan.filter((item) => item.kind === kind).map((item) => (
                    <div key={item.id} className={item.flowDone ? "ref-item-card ref-done-item" : "ref-item-card"}>
                      <div className="ref-item-head">
                        <div className="ref-item-meta">
                          <strong>{referenceCode(item, storyboard)} · {item.kind}: {item.title}{item.flowDone ? " ✓" : ""}</strong>
                          <span>{uiLang === "my" ? "သုံးထားသော Scenes:" : "Use in scenes:"} {storyboard.scenes.filter((scene) => item.sceneIds.includes(scene.id)).map((scene) => scene.sceneNumber).join(", ")}</span>
                        </div>
                        <div className="ref-item-actions">
                          <button type="button" className="secondary-button" onClick={() => void copyText(referenceImagePrompt(item, form), item.title + " image prompt", uiLang === "my" ? `${item.title} Reference Prompt Copy ယူပြီးပါပြီ ✓` : `Copied ${item.title} Reference Prompt ✓`)}><Copy size={14} /> {t.screenplay.copyEnglishPrompt}</button>
                          <button type="button" className={item.flowDone ? "flow-done-toggle done" : "flow-done-toggle"} aria-pressed={Boolean(item.flowDone)} disabled={Boolean(busy) || !hydrated} onClick={() => handleToggleRefFlowDone(item.id)}><Check size={14} /><span>{item.flowDone ? (uiLang === "my" ? "Flow မှာထုတ်ပြီးပြီ ✓" : "Done in Flow ✓") : (uiLang === "my" ? "Flow မှာထုတ်ပြီးပြီ" : "Mark done in Flow")}</span></button>
                        </div>
                      </div>
                      <details className="field">
                        <summary>{uiLang === "my" ? `${referenceCode(item, storyboard)} Prompt ကြည့်ရန်` : `View ${referenceCode(item, storyboard)} prompt`}</summary>
                        <textarea className="input" aria-label={"Reference image prompt: " + item.title} readOnly rows={5} value={referenceImagePrompt(item, form)} />
                      </details>
                    </div>
                  ))}
                </section> : null)}
              </div>
            </details>
            <details className="workspace-advanced">
              <summary>{t.storyboard.batchToolsTitle} ({uiLang === "my" ? `${storyboard.scenes.length} ${t.subbar.scenesUnit} · Version ${history.length} ခု` : `${storyboard.scenes.length} ${t.subbar.scenesUnit} · ${history.length} versions`})</summary>
              <div className="tools-drawer-sections">
                <div className="tools-group">
                  <span className="tools-group-label">{uiLang === "my" ? "Scene များ ထပ်ထည့် / ပြန်ထုတ်ရန်" : "Batch scene actions"}</span>
                  <div className="workflow-toolbar">
                    <button className="secondary-button" disabled={Boolean(busy) || !hydrated} onClick={addScene}><Plus size={14} /> {t.storyboard.addSceneBtn}</button>
                    <button className="secondary-button" disabled={Boolean(busy) || !storyboard.scenes.some((scene) => !scene.locked)} onClick={() => void regenerateScenes(storyboard.scenes.filter((scene) => !scene.locked).map((scene) => scene.id))}>{busy === "scene-batch" && <Loader2 size={14} className="spinning" />}{t.storyboard.improveAllBtn}</button>
                    <button className="secondary-button" disabled={Boolean(busy) || !storyboard.scenes.some((scene) => !scene.locked && !scene.flowPrompt.trim())} onClick={() => void regenerateScenes(storyboard.scenes.filter((scene) => !scene.flowPrompt.trim()).map((scene) => scene.id))}>{busy === "scene-batch" && <Loader2 size={14} className="spinning" />}{t.storyboard.genMissingBtn}</button>
                    <button className="quiet-button" onClick={() => setSelectedSceneIds(storyboard.scenes.filter((scene) => !scene.locked).map((scene) => scene.id))}>{t.storyboard.selectUnlockedBtn}</button>
                    <button className="secondary-button" disabled={Boolean(busy) || !selectedSceneIds.length} onClick={() => void regenerateScenes(selectedSceneIds)}>{busy === "scene-batch" && <Loader2 size={14} className="spinning" />}{t.storyboard.regenSelectedBtn}</button>
                  </div>
                </div>
                <div className="tools-group">
                  <span className="tools-group-label">{t.storyboard.versionHistoryLabel} ({history.length})</span>
                  <div className="workflow-toolbar">
                    <button className="secondary-button" disabled={Boolean(busy) || !hydrated} onClick={() => { remember("Saved version"); setNotice(uiLang === "my" ? "Version မှတ်တမ်းသိမ်းပြီးပါပြီ။" : "Version saved in history."); }}><History size={15} /> {t.storyboard.saveVersionBtn}</button>
                    <select className="input" aria-label={uiLang === "my" ? t.storyboard.versionHistoryLabel : "Storyboard version"} value={versionId} onChange={(event) => setVersionId(event.target.value)}><option value="">{t.storyboard.chooseEarlierOption}</option>{history.map((version) => <option value={version.id} key={version.id}>{new Date(version.createdAt).toLocaleString()} · {version.label}</option>)}</select>
                    <button className="secondary-button" disabled={!versionId || Boolean(busy)} onClick={restoreVersion}>{t.storyboard.restoreVersionBtn}</button>
                  </div>
                </div>
              </div>
            </details>
            <details className="workspace-advanced">
              <summary>{t.storyboard.advancedExportsTitle}</summary>
              <div className="tools-drawer-sections">
                <div className="tools-group">
                  <span className="tools-group-label">{uiLang === "my" ? "Google Flow Custom Tool & ဖိုင် Export များ" : "Google Flow Custom Tool & File Exports"}</span>
                  <div className="workflow-toolbar">
                    <button className="secondary-button" onClick={() => void copyText(flowToolBundleJson(storyboard, form, storyboard, projectAssets), "Flow Bundle JSON")}><Copy size={14} /> {copied === "Flow Bundle JSON" ? t.storyboard.copied : t.draftEditor.copyBundleJsonBtn}</button>
                    <button className="quiet-button" onClick={() => { downloadText(fileSlug(storyboard.projectTitle || form.topic) + "-flow-tool-bundle.json", flowToolBundleJson(storyboard, form, storyboard, projectAssets), "application/json;charset=utf-8"); setNotice(uiLang === "my" ? "Flow Tool Bundle JSON သိမ်းပြီးပါပြီ။" : "Downloaded Flow Tool Bundle JSON."); }}><Download size={14} /> {t.draftEditor.downloadBundleJsonBtn}</button>
                    <button className="quiet-button" onClick={() => void copyText(flowCustomToolBuilderPrompt(), "Flow Tool Builder Prompt")}><Copy size={14} /> {copied === "Flow Tool Builder Prompt" ? t.storyboard.copied : t.draftEditor.copyBuilderPromptBtn}</button>
                    <button className="quiet-button" onClick={exportPromptPack}><Download size={14} /> {t.draftEditor.downloadEnTxtBtn}</button>
                    <button className="quiet-button" onClick={exportJson}><Download size={14} /> JSON</button>
                    <button className="quiet-button" onClick={exportMarkdown}><Download size={14} /> {t.storyboard.exportMd}</button>
                  </div>
                </div>
              </div>
            </details>
          </section>}

          <footer className="page-footer"><span>{t.modals.footerStudio}</span><span>{t.modals.footerNote}</span><button onClick={() => setSettingsOpen(true)}>{t.modals.footerSettings}</button></footer>
          </div>
        </div>
      </main>

      {settingsOpen && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSettingsOpen(false); }}>
        <section className="modal-card settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
          <div className="modal-top"><div className="modal-icon"><Settings size={20} /></div><button className="icon-button" onClick={() => setSettingsOpen(false)} aria-label={t.modals.closeSettingsAria}><X size={18} /></button></div>
          <h2 id="settings-title">{t.modals.settingsTitle}</h2><p className="modal-description">{t.modals.settingsDesc}</p>
          <Field label={t.modals.modelLabel} hint={t.modals.modelHint}>
            <select className="input" value={modelOptions.some((item) => item.id === modelDraft) ? modelDraft : ""} disabled={!modelOptions.length || loadingModels} onChange={(event) => { setModelDraft(event.target.value); setGeminiTestResult(null); }}>
              <option value="" disabled>{loadingModels ? t.modals.loadingModels : "No models loaded"}</option>
              {(() => {
                const providers = Array.from(new Set(modelOptions.map((item) => item.provider || "gemini")));
                if (providers.length <= 1) {
                  return modelOptions.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.displayName} · {item.id}{isPaidOnlyGeminiModel(item.id) ? " · " + t.modals.paidKeyTag : ""}
                    </option>
                  ));
                }
                const providerTitles: Record<"gemini" | "radium" | "openrouter", string> = {
                  gemini: "Google Gemini",
                  radium: "Radium Cloud",
                  openrouter: "OpenRouter",
                };
                return (["gemini", "radium", "openrouter"] as const).map((providerKey) => {
                  const groupItems = modelOptions.filter((item) => (item.provider || "gemini") === providerKey);
                  if (!groupItems.length) return null;
                  return (
                    <optgroup key={providerKey} label={providerTitles[providerKey]}>
                      {groupItems.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.displayName} · {item.id}{isPaidOnlyGeminiModel(item.id) ? " · " + t.modals.paidKeyTag : ""}
                        </option>
                      ))}
                    </optgroup>
                  );
                });
              })()}
            </select>
          </Field>
          {quickPromptModels.length > 0 && <div className="quick-prompt-models" aria-label={t.modals.quickModelsTitle}>
            <div className="quick-prompt-models-head">
              <strong>{t.modals.quickModelsTitle}</strong>
              <span>{t.modals.quickModelsHint}</span>
            </div>
            <div className="quick-prompt-models-grid">
              {quickPromptModels.map((preset) => {
                const selected = modelDraft === preset.id;
                return <button
                  type="button"
                  key={preset.id}
                  className={selected ? "quick-model-card chosen" : "quick-model-card"}
                  aria-pressed={selected}
                  onClick={() => { setModelDraft(preset.id); setGeminiTestResult(null); }}
                >
                  <div className="quick-model-top">
                    <strong>{preset.displayName}</strong>
                    <span className="quick-model-badge">{uiLang === "my" ? preset.badgeMy : preset.badgeEn}</span>
                  </div>
                  <small>{preset.id}</small>
                  <span>{uiLang === "my" ? preset.noteMy : preset.noteEn}</span>
                </button>;
              })}
            </div>
          </div>}
          {modelListError && <div role="alert" className="gemini-test-result error">{modelListError}</div>}
          <div className="inline-action-row settings-model-actions">
            <button className="quiet-button" disabled={loadingModels} onClick={() => { cancelModelChecks(); cancelModelTest(); setModelChecks([]); setModelCheckProgress(0); setGeminiTestResult(null); setModelRefresh((value) => value + 1); }}><RefreshCw size={15} className={loadingModels ? "spinning" : ""} /> {loadingModels ? t.modals.loadingModels : t.modals.refreshModels}</button>
            <button className="secondary-button model-scan-button" disabled={loadingModels || checkingModels || !modelOptions.length} onClick={() => void checkGeminiModelAvailability()}>{checkingModels ? <Loader2 size={15} className="spinning" /> : <Zap size={15} />} {checkingModels ? (uiLang === "my" ? "စမ်းသပ်နေ " + modelCheckProgress + "/" + Math.min(4, modelOptions.length) + "…" : "Testing " + modelCheckProgress + "/" + Math.min(4, modelOptions.length) + "…") : t.modals.checkModels}</button>
          </div>
          <p className="field-hint">{t.modals.quotaHint}</p>
          {checkingModels && <div className="model-scan-progress" role="status">{uiLang === "my" ? "ဦးစားပေးမော်ဒယ် " + modelCheckProgress + "/" + Math.min(4, modelOptions.length) + " ခုကို စမ်းသပ်နေပါသည် (အလုပ်လုပ်သောမော်ဒယ်တွေ့တာနဲ့ ရပ်ပါမယ်)။" : "Testing " + modelCheckProgress + " of " + Math.min(4, modelOptions.length) + " prioritized models (stops on first working model)."}</div>}
          {modelChecks.length > 0 && <div className="gemini-model-check-list" aria-label="Gemini model test results">
            {modelChecks.map((item) => <div className={"gemini-model-check-item " + item.status} key={item.modelId}>
              <span className="model-check-icon">{item.status === "ready" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}</span>
              <div className="model-check-copy"><strong>{item.displayName}</strong><small>{item.modelId}</small><p>{item.message}</p></div>
              <span className="model-check-badge">{item.status === "ready" ? "READY" : item.status === "quota" ? "QUOTA" : item.status === "unavailable" ? "UNAVAILABLE" : item.status === "key-error" ? "SERVER ERROR" : "CHECK"}</span>
            </div>)}
          </div>}
          {geminiTestResult && <div className={"gemini-test-result " + (geminiTestResult.ok ? "success" : "error")} role="status"><span>{geminiTestResult.ok ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}</span><span>{geminiTestResult.message}</span></div>}
          <div className="modal-actions"><button className="quiet-button" onClick={() => setSettingsOpen(false)}>{t.modals.cancel}</button><button className="secondary-button" onClick={() => void testGeminiSettings()} disabled={testingGemini || !validModelSelection}>{testingGemini ? <Loader2 size={15} className="spinning" /> : <Zap size={15} />} {testingGemini ? t.modals.testing : t.modals.testModel}</button><button className="primary-button" onClick={saveModelSettings}><Check size={16} /> {t.modals.saveSettings}</button></div>
        </section>
      </div>}

      {libraryOpen && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setLibraryOpen(false); }}>
        <section className="modal-card library-modal" role="dialog" aria-modal="true" aria-labelledby="library-title">
          <div className="modal-top"><div className="modal-icon"><FolderOpen size={20} /></div><button className="icon-button" onClick={() => setLibraryOpen(false)} aria-label={t.modals.closeLibraryAria}><X size={18} /></button></div>
          <h2 id="library-title">{t.modals.libraryTitle}</h2><p className="modal-description">{t.modals.libraryDesc}</p>
          {!savedProjects.length ? <div className="empty-library-modal"><FolderOpen size={28} /><strong>{t.modals.emptyLibraryTitle}</strong><span>{t.modals.emptyLibraryDesc}</span></div> : <div className="library-projects">{savedProjects.map((project) => <div className="library-project" key={project.id}><div className="library-project-icon"><Clapperboard size={18} /></div><button className="library-project-main" disabled={Boolean(busy) || !hydrated} onClick={() => loadProject(project)}><strong>{project.title}</strong><span>{project.storyboard ? project.storyboard.scenes.length + " " + t.subbar.scenesUnit : project.screenplay ? project.screenplay.choices.length + (uiLang === "my" ? " ဇာတ်ညွှန်း" : " screenplays") : (uiLang === "my" ? "Brief မူကြမ်း" : "Brief draft")} · {new Date(project.savedAt).toLocaleString()}</span></button>{confirmDeleteProjectId === project.id ? (
            <div className="library-delete-confirm" role="alertdialog" aria-label={uiLang === "my" ? `${project.title} ကို ဖျက်ရန် အတည်ပြုချက်` : `Confirm deleting ${project.title}`}>
              <button type="button" className="danger-button" onClick={() => { setConfirmDeleteProjectId(null); void deleteSavedProject(project); }}>{uiLang === "my" ? "အတည်ပြု ဖျက်မယ်" : "Confirm delete"}</button>
              <button type="button" className="quiet-button" onClick={() => setConfirmDeleteProjectId(null)}>{uiLang === "my" ? "မဖျက်တော့ပါ" : "Cancel"}</button>
            </div>
          ) : (
            <button type="button" className="icon-button danger-icon" onClick={() => setConfirmDeleteProjectId(project.id)} title="Delete saved project" aria-label="Delete saved project"><Trash2 size={16} /></button>
          )}</div>)}</div>}
          <div className="modal-actions"><button className="quiet-button" onClick={() => setLibraryOpen(false)}>{t.modals.closeLibrary}</button><button className="primary-button" onClick={() => { newProject(); setLibraryOpen(false); }}><Plus size={16} /> {t.subbar.newProject}</button></div>
        </section>
      </div>}

      {pendingDeleteScene && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPendingDeleteScene(null); }}>
        <section className="modal-card confirm-delete-modal" role="alertdialog" aria-modal="true" aria-labelledby="confirm-delete-scene-title">
          <div className="modal-top">
            <div className="modal-icon confirm-delete-icon"><Trash2 size={20} /></div>
            <button type="button" className="icon-button" onClick={() => setPendingDeleteScene(null)} aria-label={uiLang === "my" ? "ပိတ်မယ်" : "Close confirmation"}><X size={18} /></button>
          </div>
          <h2 id="confirm-delete-scene-title">
            {uiLang === "my"
              ? `Scene ${pendingDeleteScene.sceneNumber} ကို ဖျက်မှာသေချာလား?`
              : `Delete Scene ${pendingDeleteScene.sceneNumber}?`}
          </h2>
          <p className="modal-description">
            {uiLang === "my"
              ? `"${pendingDeleteScene.title || `Scene ${pendingDeleteScene.sceneNumber}`}" ကို Storyboard မှ ဖယ်ရှားပါမည်။ ဖျက်ပြီးမှ မှားဖျက်မိပါက Storyboard ပေါ်ရှိ "နောက်ပြန်ဆုတ် (Undo)" ခလုတ်ဖြင့် ပြန်ယူနိုင်ပါသည်။`
              : `"${pendingDeleteScene.title || `Scene ${pendingDeleteScene.sceneNumber}`}" will be removed from the storyboard. You can still restore it with 1-Click Undo afterward.`}
          </p>
          <div className="modal-actions">
            <button type="button" className="quiet-button" onClick={() => setPendingDeleteScene(null)}>
              {uiLang === "my" ? "မဖျက်တော့ပါ" : "Cancel"}
            </button>
            <button type="button" className="danger-button" onClick={confirmRemoveScene}>
              <Trash2 size={15} /> {uiLang === "my" ? "အတည်ပြု ဖျက်မယ်" : "Confirm delete"}
            </button>
          </div>
        </section>
      </div>}

      <FloatingToast uiLang={uiLang} />
    </div>
  );
}
export default App;
