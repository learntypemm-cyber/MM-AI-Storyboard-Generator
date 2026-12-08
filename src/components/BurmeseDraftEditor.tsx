import { referencePromptMM, referencePromptSource, sceneImagePromptMM, sceneVideoPromptMM, scenePromptSource, fullPromptsReady } from "../lib/fullPrompts";
import { useMemo, useState } from "react";
import { ArrowLeft, Check, ChevronRight, Copy, Loader2, RotateCcw } from "lucide-react";
import type { ImageAsset, ReferencePlanItem, Scene, Storyboard, VideoForm } from "../types";
import { translatedBoard } from "../lib/draftTranslation";
import { DEFAULT_GEMINI_MODEL } from "../lib/gemini";
import { completePromptText, completePromptTextMyanmar, completePromptTextBilingual, flowCustomToolBuilderPrompt, flowToolBundleJson, promptPackageZip, sceneVideoPrompt } from "../lib/promptPackage";
import { referenceImagePrompt } from "../lib/automaticAssets";
import { resetFlowChecklist, toggleReferenceFlowDone, toggleSceneFlowDone } from "../lib/flowChecklist";
import { copyToClipboard } from "../lib/clipboard";
import { adjacentScenes, linkAdjacentScenes, sharesBackgroundReference } from "../lib/sceneContinuity";
import { analyzeStoryboardSceneMerges, maxFlowClipDuration, streamlineStoryboardScenes } from "../lib/sceneMerge";
import { downloadText, fileSlug } from "../lib/export";
import { UI_COPY, type UiLanguage } from "../lib/i18n";
import BRollPanel from "./BRollPanel";
import FlowProgressBar from "./FlowProgressBar";
import SaveStyleLockBar from "./SaveStyleLockBar";
import ShotBreakdownStudio from "./ShotBreakdownStudio";

type Props = {
  referencesLocked?: boolean;
  board: Storyboard;
  form: VideoForm;
  assets?: ImageAsset[];
  model?: string;
  busy: boolean;
  busyTask?: string | null;
  uiLang?: UiLanguage;
  canUndo?: boolean;
  undoLabel?: string;
  acquireSignal?: () => AbortSignal;
  onUndo?: () => void;
  onChange: (board: Storyboard) => void;
  onBusy?: (value: string | null) => void;
  onError?: (message: string) => void;
  onDownloadZip?: () => void;
  onTranslate: () => void;
  onSave: () => void;
  onRetryReferences: () => void;
  onGenerateBRolls?: () => void;
  onSaveStyleWithLock?: (name: string, lockedVisualBible: string) => boolean;
};

type FieldRow = readonly [keyof Scene, string] | readonly [[keyof Scene, string], [keyof Scene, string]];

const STORY_ROWS: Record<UiLanguage, FieldRow[]> = {
  my: [
    [["title", "Scene ခေါင်းစဉ်"], ["voiceover", "ပြောစကား / Voiceover"]],
    ["flowPrompt", "မြန်မာ video prompt"],
    [["visualDescription", "နေရာနှင့် မြင်ကွင်း"], ["action", "ဇာတ်ကောင် လှုပ်ရှားမှု"]],
    [["objective", "ရည်ရွယ်ချက်"], ["transition", "နောက် Scene သို့ အကူးအပြောင်း (Transition)"]],
  ],
  en: [
    [["title", "Scene title"], ["voiceover", "Spoken dialogue / Voiceover"]],
    ["flowPrompt", "Video prompt draft"],
    [["visualDescription", "Location & visual description"], ["action", "Character action"]],
    [["objective", "Scene objective"], ["transition", "Transition to next scene"]],
  ],
};
const CAMERA_ROWS: Record<UiLanguage, FieldRow[]> = {
  my: [
    [["openingFrame", "အစပုံ (Opening frame)"], ["finalFrame", "အဆုံးပုံ (Final frame)"]],
    [["shotSize", "ရိုက်ကွက် အရွယ်အစား"], ["cameraMovement", "Camera လှုပ်ရှားမှု"]],
    [["lighting", "အလင်း"], ["mood", "ခံစားချက်"]],
    ["negativePrompt", "မပါစေလိုသည့်အရာများ"],
  ],
  en: [
    [["openingFrame", "Opening frame"], ["finalFrame", "Final frame"]],
    [["shotSize", "Shot size"], ["cameraMovement", "Camera movement"]],
    [["lighting", "Lighting"], ["mood", "Mood"]],
    ["negativePrompt", "Negative prompt"],
  ],
};
const SOUND_ROWS: Record<UiLanguage, FieldRow[]> = {
  my: [
    [["sfx", "အသံအကျိုးသက်ရောက်မှု (SFX)"], ["audioNotes", "အသံညွှန်ကြားချက်"]],
  ],
  en: [
    [["sfx", "Sound effects (SFX)"], ["audioNotes", "Audio direction"]],
  ],
};

export default function BurmeseDraftEditor({ referencesLocked = false, board, form, assets = [], model = DEFAULT_GEMINI_MODEL, busy, busyTask = null, uiLang = "my", canUndo = false, undoLabel = "", acquireSignal, onUndo, onChange, onBusy, onError, onDownloadZip, onTranslate, onSave, onRetryReferences, onGenerateBRolls, onSaveStyleWithLock }: Props) {
  const t = UI_COPY[uiLang].draftEditor;
  const isTranslating = busy && (!busyTask || busyTask === "translation");
  const isRetryingRefs = busy && busyTask === "assets";
  const [message, setMessage] = useState("");
  const [workspace, setWorkspace] = useState<"scenes" | "shots" | "broll" | "assets" | "project">("scenes");
  const [sceneId, setSceneId] = useState<string | null>(null);
  const [sceneView, setSceneView] = useState<"edit" | "prompts">("edit");
  const [referenceId, setReferenceId] = useState<string | null>(null);
  const activeScene = board.scenes.find(s => s.id === sceneId) || board.scenes[0];
  const activeReference = board.referencePlan?.find(r => r.id === referenceId) || board.referencePlan?.[0];
  const english = translatedBoard(board, form);
  const ready = fullPromptsReady(board, form);
  const maxMergedSeconds = maxFlowClipDuration(form);
  const mergeAnalysis = useMemo(
    () => analyzeStoryboardSceneMerges(board, { maxCombinedDurationSeconds: maxMergedSeconds }),
    [board, maxMergedSeconds],
  );
  const handleStreamline = () => {
    const { storyboard: nextBoard, analysis } = streamlineStoryboardScenes(board, {
      maxCombinedDurationSeconds: maxMergedSeconds,
      form,
    });
    if (analysis.mergeCount === 0) return;
    onChange(nextBoard);
    setSceneId((current) => nextBoard.scenes.some((s) => s.id === current) ? current : nextBoard.scenes[0]?.id || null);
    setMessage(uiLang === "my"
      ? `ဆင်တူသော ဆက်တိုက် Scene ${analysis.mergeCount} ခုကို ပေါင်းစည်းပြီး ${analysis.originalCount} → ${analysis.streamlinedCount} scenes အဖြစ် ကျစ်လျစ်စေပြီးပါပြီ။`
      : `${t.streamlineDone} (${analysis.originalCount} → ${analysis.streamlinedCount} scenes)`);
  };
  const updateScene = (id: string, patch: Partial<Scene>) => onChange({ ...board, scenes: board.scenes.map(scene => scene.id === id ? { ...scene, ...patch } : scene) });
  const copyAndNextScene = async (scene: Scene) => {
    const englishScene = english?.scenes.find((item) => item.id === scene.id);
    const text = english && englishScene
      ? sceneVideoPrompt(englishScene, english, form)
      : (scene.fullVideoPrompt ?? sceneVideoPromptMM(scene, board, form));
    const idx = board.scenes.findIndex((item) => item.id === scene.id);
    const nextScene = idx >= 0 ? board.scenes[idx + 1] : undefined;
    const padded = String(scene.sceneNumber).padStart(2, "0");
    const toastMessage = uiLang === "my"
      ? `Scene ${padded} Video Prompt Copy ယူပြီးပါပြီ ✓`
      : `Copied Scene ${padded} Video Prompt ✓`;
    const copiedOk = await copyToClipboard(text, toastMessage);
    if (!copiedOk) {
      setMessage(uiLang === "my" ? "Copy မရပါ။ Prompt box မှ တိုက်ရိုက် Copy လုပ်ပါ။" : "Clipboard blocked. Copy from the prompt box manually.");
      return;
    }
    if (nextScene) {
      setSceneId(nextScene.id);
      setMessage(
        uiLang === "my"
          ? `Scene ${scene.sceneNumber} prompt Copy ယူပြီး Scene ${nextScene.sceneNumber} သို့ ရွှေ့ပြီးပါပြီ။`
          : `Copied Scene ${scene.sceneNumber} prompt and moved to Scene ${nextScene.sceneNumber}.`,
      );
    } else {
      setMessage(
        uiLang === "my"
          ? `နောက်ဆုံး Scene ${scene.sceneNumber} prompt ကို Copy ယူပြီးပါပြီ။`
          : `Copied final Scene ${scene.sceneNumber} prompt.`,
      );
    }
  };
  const copyAndNextReference = async (ref: ReferencePlanItem) => {
    const englishRef = english?.referencePlan?.find((item) => item.id === ref.id);
    const text = englishRef
      ? referenceImagePrompt(englishRef, form)
      : (ref.fullPrompt ?? referencePromptMM(ref, form));
    const list = board.referencePlan || [];
    const idx = list.findIndex((item) => item.id === ref.id);
    const nextRef = idx >= 0 ? list[idx + 1] : undefined;
    const toastMessage = uiLang === "my"
      ? `${ref.title} Reference Prompt Copy ယူပြီးပါပြီ ✓`
      : `Copied ${ref.title} Reference Prompt ✓`;
    const copiedOk = await copyToClipboard(text, toastMessage);
    if (!copiedOk) {
      setMessage(uiLang === "my" ? "Copy မရပါ။ Prompt box မှ တိုက်ရိုက် Copy လုပ်ပါ။" : "Clipboard blocked. Copy from the prompt box manually.");
      return;
    }
    if (nextRef) {
      setReferenceId(nextRef.id);
      setMessage(
        uiLang === "my"
          ? `${ref.title} prompt Copy ယူပြီး ${nextRef.title} သို့ ရွှေ့ပြီးပါပြီ။`
          : `Copied ${ref.title} prompt and moved to ${nextRef.title}.`,
      );
    } else {
      setMessage(
        uiLang === "my"
          ? `${ref.title} Reference prompt ကို Copy ယူပြီးပါပြီ။`
          : `Copied ${ref.title} reference prompt.`,
      );
    }
  };
  const linkFromPreviousScene = (scene: Scene, previous: Scene) => {
    const updated = linkAdjacentScenes(board, previous.id, scene.id);
    if (updated === board) return;
    onChange(updated);
    setMessage(uiLang === "my"
      ? "Scene " + previous.sceneNumber + " ၏ အဆုံးပုံကို Scene " + scene.sceneNumber + " အစပုံနှင့် 00:00 beat တွင် ချိတ်ဆက်ပြီးပါပြီ။"
      : "Linked Scene " + previous.sceneNumber + " final frame to Scene " + scene.sceneNumber + " opening frame & 00:00 beat.");
  };
  const linkToNextScene = (scene: Scene, next: Scene) => {
    const updated = linkAdjacentScenes(board, scene.id, next.id);
    if (updated === board) return;
    onChange(updated);
    setMessage(uiLang === "my"
      ? "Scene " + scene.sceneNumber + " ၏ အဆုံးပုံကို Scene " + next.sceneNumber + " အစပုံနှင့် 00:00 beat တွင် ချိတ်ဆက်ပြီးပါပြီ။"
      : "Linked Scene " + scene.sceneNumber + " final frame to Scene " + next.sceneNumber + " opening frame & 00:00 beat.");
  };
  const copy = async () => {
    if (!english) return;
    const ok = await copyToClipboard(
      completePromptText(english, form),
      uiLang === "my" ? "English Prompt အားလုံး Copy ယူပြီးပါပြီ ✓" : "Copied all English prompts ✓",
    );
    if (ok) setMessage(uiLang === "my" ? "English Prompt များ Copy ယူပြီးပါပြီ။" : "English prompts copied.");
    else setMessage(uiLang === "my" ? "Copy မရပါ။ TXT download ကိုသုံးပါ။" : "Copy failed. Use TXT download.");
  };
  const copyFlowBuilderPrompt = async () => {
    const ok = await copyToClipboard(
      flowCustomToolBuilderPrompt(),
      uiLang === "my" ? "Flow Builder Prompt Copy ယူပြီးပါပြီ ✓" : "Copied Flow Tool Builder Prompt ✓",
    );
    if (ok) {
      setMessage(uiLang === "my"
        ? "Google Flow Custom Tool Builder Prompt ကို copy လုပ်ပြီးပါပြီ။ Flow (Tools -> + Create Tool) ထဲမှာ တစ်ခါတည်း paste လုပ်ပြီး သိမ်းထားပါ။"
        : "Copied Google Flow Custom Tool Builder Prompt. Paste it into Flow (Tools -> + Create Tool) and save.");
    } else {
      setMessage(uiLang === "my" ? "Copy မရပါ။ အောက်က box ထဲကနေ တိုက်ရိုက် copy လုပ်ပါ။" : "Copy failed. Select the text below manually.");
    }
  };
  const copyFlowBundleJson = async () => {
    if (!english) return;
    const ok = await copyToClipboard(
      flowToolBundleJson(english, form, board, assets),
      uiLang === "my" ? "Flow Bundle JSON Copy ယူပြီးပါပြီ ✓" : "Copied Flow Bundle JSON ✓",
    );
    if (ok) {
      setMessage(uiLang === "my"
        ? "Flow Tool Bundle JSON ကို copy လုပ်ပြီးပါပြီ။ Flow Custom Tool ထဲမှာ paste လုပ်ပြီး တစ်ဆင့်ချင်းထုတ်နိုင်ပါပြီ။"
        : "Copied Flow Tool Bundle JSON. Paste it into Storyboard Runner inside Flow.");
    } else {
      setMessage(uiLang === "my" ? "Copy မရပါ။ Download Flow JSON ကိုသုံးပါ။" : "Copy failed. Use Download Flow Bundle JSON.");
    }
  };
  const downloadFlowBundleJson = () => {
    if (!english) return;
    downloadText(fileSlug(board.projectTitle) + "-flow-tool-bundle.json", flowToolBundleJson(english, form, board, assets), "application/json;charset=utf-8");
    setMessage(uiLang === "my" ? "Flow Tool Bundle JSON ဖိုင်ကို သိမ်းပြီးပါပြီ။" : "Downloaded Flow Tool Bundle JSON.");
  };
  const downloadBilingual = () => {
    if (!english) return;
    const content = completePromptTextBilingual(board, form, english);
    downloadText(fileSlug(board.projectTitle) + "-burmese-english-prompts.txt", content, "text/plain;charset=utf-8");
    setMessage(uiLang === "my" ? "မြန်မာနှင့် English prompt နှစ်မျိုးစလုံးကို သိမ်းပြီးပါပြီ။" : "Saved Burmese + English prompts TXT.");
  };
  const zip = async () => {
    if (onDownloadZip) {
      onDownloadZip();
      return;
    }
    if (!english) return;
    try { const blob = await promptPackageZip(board, form, assets); const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = fileSlug(board.projectTitle) + "-bilingual-prompts.zip"; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000); }
    catch { setMessage(uiLang === "my" ? "ZIP download မအောင်မြင်ပါ။ ပြန်ကြိုးစားပါ။" : "ZIP download failed. Please retry."); }
  };

  const renderSingleField = (scene: Scene, key: keyof Scene, label: string) => (
    <label className="field" key={key}>
      <span className="field-label">{label}</span>
      <textarea
        className="input"
        aria-label={key === "title" ? "Scene title" : undefined}
        rows={key === "flowPrompt" ? 6 : key === "visualDescription" || key === "action" ? 3 : 2}
        value={String(scene[key] ?? "")}
        onChange={e => updateScene(scene.id, { [key]: e.target.value })}
      />
    </label>
  );

  const renderFieldGroup = (scene: Scene, heading: string, rows: FieldRow[]) => (
    <div className="scene-field-group">
      <div className="scene-field-group-label">{heading}</div>
      {rows.map((row, idx) =>
        typeof row[0] === "string"
          ? renderSingleField(scene, row[0], row[1] as string)
          : <div className="form-grid two-columns" key={idx}>
              {renderSingleField(scene, row[0][0], row[0][1])}
              {renderSingleField(scene, (row as readonly [[keyof Scene, string], [keyof Scene, string]])[1][0], (row as readonly [[keyof Scene, string], [keyof Scene, string]])[1][1])}
            </div>
      )}
    </div>
  );

  const totalShots = board.scenes.reduce((sum, item) => sum + (item.shots?.length || 0), 0);
  const shotsLabel = `${t.tabShots}${totalShots ? ` (${totalShots})` : ""}`;
  const bRollLabel = `${UI_COPY[uiLang].bRoll.tabLabel}${board.bRolls?.length ? ` (${board.bRolls.length})` : ""}`;
  const workspaceTabs: Array<readonly ["scenes" | "shots" | "broll" | "assets" | "project", string]> = referencesLocked
    ? [["scenes", t.tabScenes], ["shots", shotsLabel], ["broll", bRollLabel], ["project", t.tabProject]]
    : [["scenes", t.tabScenes], ["shots", shotsLabel], ["broll", bRollLabel], ["assets", t.tabAssets], ["project", t.tabProject]];
  const effectiveWorkspace = referencesLocked && workspace === "assets" ? "scenes" : workspace;

  const projectBibleFields: ReadonlyArray<readonly ["projectTitle" | "logline" | "visualBible" | "globalNegativePrompt", string]> = uiLang === "my"
    ? [["projectTitle", "Project နာမည်"], ["logline", "ဇာတ်လမ်းအကျဉ်း"], ["visualBible", "ပုံစံနှင့်အရောင်"], ["globalNegativePrompt", "တစ်ခုလုံးတွင် မပါစေလိုသည့်အရာများ"]]
    : [["projectTitle", "Project title"], ["logline", "Logline"], ["visualBible", "Visual bible"], ["globalNegativePrompt", "Global negative prompt"]];

  return <section className="storyboard-section burmese-draft-section">
    <div className="studio-stage-head draft-export-bar">
      <div className="draft-export-bar-copy">
        <div className="draft-export-header-row">
          <div>
            <h2>{t.heading}</h2>
            <p>{t.subheading}</p>
          </div>
          <span className={english ? "draft-status-badge ready" : "draft-status-badge"} role="status">
            {english ? t.readyStatus : board.englishJson ? t.staleStatus : t.untranslatedStatus}
          </span>
        </div>
        {!ready && <p className="studio-inline-alert" role="alert">{t.notReadyAlert}</p>}
      </div>
      <div className="workflow-toolbar draft-primary-toolbar">
        {onUndo && (
          <button
            type="button"
            className="secondary-button undo-toolbar-btn"
            disabled={busy || !canUndo}
            onClick={onUndo}
            title={undoLabel ? `${uiLang === "my" ? "နောက်ပြန်ဆုတ်:" : "Undo:"} ${undoLabel}` : (uiLang === "my" ? "နောက်ဆုံးပြင်ဆင်မှုကို ၁ ချက်တည်းဖြင့် နောက်ပြန်ဆုတ်မယ်" : "Undo last change")}
          >
            <RotateCcw size={14} /> {uiLang === "my" ? "နောက်ပြန်ဆုတ်" : "Undo"}
          </button>
        )}
        <button className={english ? "secondary-button" : "primary-button"} disabled={busy || Boolean(english) || !ready} onClick={onTranslate}>{isTranslating && <Loader2 size={14} className="spinning" />}{isTranslating ? t.translatingBtn : t.translateBtn}</button>
        <button className={english ? "primary-button" : "secondary-button"} disabled={busy || !english} onClick={() => void copy()}>{t.copyEnglishBtn}</button>
        <button className="secondary-button" disabled={busy || !english} onClick={() => void zip()}>{t.downloadZipBtn}</button>
        {!referencesLocked && <button className="quiet-button" disabled={busy} onClick={onRetryReferences}>{isRetryingRefs && <Loader2 size={14} className="spinning" />}{t.retryRefsBtn}</button>}
      </div>
      {onSaveStyleWithLock && (
        <SaveStyleLockBar
          defaultName={board.projectTitle || form.topic}
          visualBibleToLock={english?.visualBible || board.visualBible}
          uiLang={uiLang}
          disabled={busy}
          onSaveStyleWithLock={(name, lockedBible) => {
            const ok = onSaveStyleWithLock(name, lockedBible);
            if (ok) {
              setMessage(uiLang === "my"
                ? `"${name}" ကို My Saved Styles ထဲသို့ Style DNA Lock နှင့်အတူ သိမ်းပြီးပါပြီ။`
                : `Saved "${name}" with Style DNA Lock to My Saved Styles.`);
            }
            return ok;
          }}
        />
      )}
      {english && (
        <details className="draft-secondary-drawer">
          <summary>{t.secondaryExportsLabel}</summary>
          <div className="draft-secondary-body">
            <div className="workflow-toolbar">
              <button className="quiet-button" disabled={busy} onClick={() => downloadText(fileSlug(board.projectTitle) + "-english-prompts.txt", completePromptText(english, form), "text/plain;charset=utf-8")}>{t.downloadEnTxtBtn}</button>
              <button className="quiet-button" disabled={busy} onClick={downloadBilingual}>{t.downloadBilingualTxtBtn}</button>
            </div>
            <details className="field script-prompt-details flow-tool-drawer">
              <summary>{t.flowRunnerSummary}</summary>
              <div className="flow-tool-drawer-body">
                <ol className="flow-tool-steps">
                  <li><strong>{t.flowStep1Title}</strong> {t.flowStep1Body}</li>
                  <li><strong>{t.flowStep2Title}</strong> {t.flowStep2Body}</li>
                  <li><strong>{t.flowStep3Title}</strong> {t.flowStep3Body}</li>
                </ol>
                <div className="workflow-toolbar">
                  <button type="button" className="secondary-button" disabled={busy} onClick={() => void copyFlowBuilderPrompt()}>{t.copyBuilderPromptBtn}</button>
                  <button type="button" className="primary-button" disabled={busy} onClick={() => void copyFlowBundleJson()}>{t.copyBundleJsonBtn}</button>
                  <button type="button" className="quiet-button" disabled={busy} onClick={downloadFlowBundleJson}>{t.downloadBundleJsonBtn}</button>
                </div>
                <details className="field script-prompt-details">
                  <summary>{t.viewBuilderPromptSummary}</summary>
                  <textarea className="input" readOnly rows={10} value={flowCustomToolBuilderPrompt()} />
                </details>
              </div>
            </details>
            <details className="field script-prompt-details"><summary>{t.viewFullEnSummary}</summary><textarea className="input" readOnly rows={12} value={completePromptText(english, form)} /></details>
            <details className="field script-prompt-details"><summary>{t.viewFullMySummary}</summary><textarea className="input" readOnly rows={12} value={completePromptTextMyanmar(board, form)} /></details>
          </div>
        </details>
      )}
      {mergeAnalysis.mergeCount > 0 && (
        <div className="studio-inline-alert" role="status">
          <span>
            {t.streamlineBannerPrefix}{" "}
            {mergeAnalysis.groups.map((group) => `Scene ${group.sourceSceneNumbers.join("+")} (${group.framingLabel})`).join(", ")}.
          </span>{" "}
          <button type="button" className="secondary-button" disabled={busy} onClick={handleStreamline}>
            {t.streamlineBtn} ({mergeAnalysis.originalCount} → {mergeAnalysis.streamlinedCount})
          </button>
        </div>
      )}
      {message && <p className="studio-inline-status" role="status">{message}</p>}
    </div>

    <FlowProgressBar
      board={board}
      uiLang={uiLang}
      onReset={() => {
        onChange(resetFlowChecklist(board));
        setMessage(uiLang === "my" ? "Flow မှတ်တမ်း အမှတ်အသားအားလုံးကို ဖြုတ်လိုက်ပါပြီ။" : "Cleared all Flow checklist checkmarks.");
      }}
      onSelectSection={(section) => {
        if (section === "broll") setWorkspace("broll");
        else if (section === "scenes") setWorkspace("scenes");
        else if (section === "references" && !referencesLocked) setWorkspace("assets");
      }}
    />

    <nav className="v2-tabs" aria-label="Draft editor workspace">
      {workspaceTabs.map(([id, label]) =>
        <button key={id} type="button" className={effectiveWorkspace === id ? "active" : ""} onClick={() => setWorkspace(id)}>{label}</button>)}
    </nav>

    {effectiveWorkspace === "project" && <fieldset className="scene-fieldset v2-project-bible" disabled={busy}>
      {projectBibleFields.map(([key, label]) => <label className="field" key={key}><span className="field-label">{label}</span><textarea className="input" value={board[key]} onChange={e => onChange({ ...board, [key]: e.target.value })} /></label>)}
      <label className="field"><span className="field-label">{uiLang === "my" ? "ဆက်စပ်မှုစည်းမျဉ်းများ (တစ်ကြောင်းတစ်ခု)" : "Continuity rules (one per line)"}</span><textarea className="input" value={board.continuityRules.join("\n")} onChange={e => onChange({ ...board, continuityRules: e.target.value.split("\n") })} /></label>
    </fieldset>}

    {effectiveWorkspace === "shots" && (
      <ShotBreakdownStudio
        board={board}
        form={form}
        assets={assets}
        model={model}
        busy={busy}
        busyTask={busyTask}
        uiLang={uiLang}
        acquireSignal={acquireSignal}
        onChange={onChange}
        onBusy={onBusy ?? (() => {})}
        onError={onError ?? ((err) => { if (err) setMessage(err); })}
        onDownloadZip={() => void zip()}
        onSave={onSave}
      />
    )}

    {effectiveWorkspace === "broll" && (
      <BRollPanel
        board={board}
        form={form}
        busy={busy}
        uiLang={uiLang}
        onChange={onChange}
        onGenerateBRolls={onGenerateBRolls}
        onDownloadZip={() => void zip()}
      />
    )}


    {effectiveWorkspace === "assets" && !referencesLocked && <div className="v2-assets-workspace">
      <h3>{uiLang === "my" ? "Character / Background / Prop မူကြမ်းများ" : "Character / Background / Prop drafts"}</h3>
      {!board.referencePlan?.length && <p className="studio-meta-line">{uiLang === "my" ? "Reference မူကြမ်း မရှိသေးပါ။ လိုအပ်လျှင် အပေါ်က ဖြည့်ရန်ခလုတ်ကိုသုံးပါ။" : "No reference drafts yet. Use the button above to fill missing references."}</p>}
      <nav className="v2-assets-list" aria-label="Choose reference">{board.referencePlan?.map(ref =>
         <button key={ref.id} type="button" className={(activeReference?.id === ref.id ? "active" : "") + (ref.flowDone ? " done" : "")} onClick={() => setReferenceId(ref.id)}><strong>{ref.title}{ref.flowDone ? " ✓" : ""}</strong><small>{ref.kind}</small></button>)}</nav>
      {activeReference && [activeReference].map(ref => <div className="v2-asset-card-wrap" key={ref.id}>
        <div className="ref-item-actions ref-item-actions-top">
          <button
            type="button"
            className={ref.flowDone ? "flow-done-toggle done" : "flow-done-toggle"}
            aria-pressed={Boolean(ref.flowDone)}
            disabled={busy}
            onClick={() => onChange(toggleReferenceFlowDone(board, ref.id))}
          >
            <Check size={14} />
            <span>{ref.flowDone ? (uiLang === "my" ? "Flow မှာထုတ်ပြီးပြီ ✓" : "Done in Flow ✓") : (uiLang === "my" ? "Flow မှာထုတ်ပြီးပြီ" : "Mark done in Flow")}</span>
          </button>
          <button type="button" className="primary-button small-primary" onClick={() => void copyAndNextReference(ref)}>
            <Copy size={13} />
            <span>{uiLang === "my" ? "Copy & နောက် Reference →" : "Copy & Next Ref →"}</span>
          </button>
        </div>
        <fieldset className="scene-fieldset v2-asset-editor scene-card" disabled={busy || board.scenes.some(s => s.locked && ref.sceneIds.includes(s.id))}>
        <label className="field"><span className="field-label">{ref.kind} {uiLang === "my" ? "နာမည်" : "name"}</span><input className="input" value={ref.title} onChange={e => onChange({ ...board, referencePlan: board.referencePlan!.map(r => r.id === ref.id ? { ...r, title: e.target.value } : r) })} /></label>
        <label className="field"><span className="field-label">{ref.title} {uiLang === "my" ? "ပုံထုတ်ရန် မြန်မာမူကြမ်း" : "image draft"}</span><textarea className="input" aria-label={"Reference image prompt: " + ref.title} rows={6} value={ref.prompt} onChange={e => onChange({ ...board, referencePlan: board.referencePlan!.map(r => r.id === ref.id ? { ...r, prompt: e.target.value } : r) })} /></label>
        <label className="field"><span className="field-label">{uiLang === "my" ? "Reference prompt အပြည့်အစုံ" : "Full reference prompt"}</span><textarea className="input" rows={12} value={ref.fullPrompt ?? referencePromptMM(ref, form)} onChange={e => onChange({ ...board, referencePlan: board.referencePlan!.map(r => r.id === ref.id ? { ...r, fullPrompt: e.target.value, fullPromptSource: r.fullPromptSource ?? referencePromptSource(r, form) } : r) })} /></label>
        {ref.fullPrompt !== undefined && ref.fullPromptSource !== referencePromptSource(ref, form) && <p className="studio-inline-alert" role="alert">{uiLang === "my" ? "ဖော်ပြချက်ပြောင်းထားပါတယ်။ အောက်က prompt ကို ပြန်စစ်ပါ။" : "Description changed — verify the full prompt below."}</p>}
        <div className="inline-action-row">
          <button className="secondary-button" onClick={() => onChange({ ...board, referencePlan: board.referencePlan!.map(r => r.id === ref.id ? { ...r, fullPromptSource: referencePromptSource(r, form) } : r) })}>{uiLang === "my" ? "Reference prompt စစ်ပြီးပြီ" : "Mark reference checked"}</button>
          <button className="secondary-button" onClick={() => onChange({ ...board, referencePlan: board.referencePlan!.map(r => r.id === ref.id ? { ...r, fullPrompt: undefined, fullPromptSource: undefined } : r) })}>{uiLang === "my" ? "Reference prompt ကို ဖော်ပြချက်မှ ပြန်စီမယ်" : "Rebuild prompt from description"}</button>
        </div>
        <p className="studio-meta-line">{uiLang === "my" ? "သုံးမည့် Scene:" : "Used in scenes:"} {board.scenes.filter(s => ref.sceneIds.includes(s.id)).map(s => s.sceneNumber).join(", ")}</p>
      </fieldset></div>)}
    </div>}

    {effectiveWorkspace === "scenes" && activeScene && <div className="v2-focused-scene">
      <nav className="v2-scene-list" aria-label="Choose scene">
        {board.scenes.map(scene => <button type="button" key={scene.id} className={(activeScene.id === scene.id ? "active" : "") + (scene.flowDone ? " done" : "")} onClick={() => setSceneId(scene.id)}><small>SCENE {String(scene.sceneNumber).padStart(2, "0")}{scene.flowDone ? " · ✓" : ""}{scene.locked ? (uiLang === "my" ? " · သော့ခတ်" : " · LOCKED") : ""}</small><strong>{scene.title}</strong><span>{scene.durationSeconds}s</span></button>)}
      </nav>
      {[activeScene].map(scene => {
        const { previous, next } = adjacentScenes(scene, board);
        const sameLocationAsPrevious = Boolean(previous && sharesBackgroundReference(previous, scene, board));
        const activeIndex = board.scenes.findIndex((item) => item.id === scene.id);
        return <article className="scene-card v2-scene-editor" key={scene.id}>
          <div className="v2-scene-editor-head">
            <h3>Scene {scene.sceneNumber} · {scene.title}</h3>
            <div className="inline-action-row">
              <button
                type="button"
                className={scene.flowDone ? "flow-done-toggle done" : "flow-done-toggle"}
                aria-pressed={Boolean(scene.flowDone)}
                disabled={busy}
                onClick={() => onChange(toggleSceneFlowDone(board, scene.id))}
                title={uiLang === "my" ? "Flow မှာထုတ်ပြီးပြီ မှတ်ရန် / ဖြုတ်ရန်" : "Mark or unmark as generated in Flow"}
              >
                <Check size={14} />
                <span>{scene.flowDone ? (uiLang === "my" ? "Flow မှာထုတ်ပြီးပြီ ✓" : "Done in Flow ✓") : (uiLang === "my" ? "Flow မှာထုတ်ပြီးပြီ" : "Mark done in Flow")}</span>
              </button>
              <button type="button" className={sceneView === "edit" ? "secondary-button active" : "quiet-button"} onClick={() => setSceneView("edit")}>{t.editSceneBtn}</button>
              <button type="button" className={sceneView === "prompts" ? "secondary-button active" : "quiet-button"} onClick={() => setSceneView("prompts")}>{t.fullPromptsBtn}</button>
              <button type="button" className="secondary-button" disabled={busy} onClick={() => updateScene(scene.id, { locked: !scene.locked })}>{scene.locked ? t.unlockSceneBtn : t.lockSceneBtn}</button>
            </div>
          </div>

          {(previous || next) && <details className="scene-editor-details">
            <summary>{t.bridgeHeading}</summary>
            <div className="scene-bridge-panel" aria-label="Scene-to-scene continuity bridge">
              <div className="scene-bridge-grid">
                {previous && <div className="scene-bridge-card">
                  <span className="scene-bridge-label">{t.incomingFrom} {previous.sceneNumber} · {previous.handoff === "CONTINUATION" ? t.continuationLabel : sameLocationAsPrevious ? t.sameLocCutLabel : "CUT"}</span>
                  <p>{previous.finalFrame.trim() || (uiLang === "my" ? "အရင် scene ၏ အဆုံးပုံ မဖြည့်ရသေးပါ။" : "Previous scene final frame is empty.")}</p>
                  {previous.transition.trim() && <small>Transition: {previous.transition}</small>}
                  <button type="button" className="secondary-button" disabled={busy || scene.locked || previous.locked || !previous.finalFrame.trim()} onClick={() => linkFromPreviousScene(scene, previous)}>{t.linkPrevBtn}</button>
                </div>}
                {next && <div className="scene-bridge-card">
                  <span className="scene-bridge-label">{t.outgoingTo} {next.sceneNumber} · {scene.handoff === "CONTINUATION" ? t.continuationLabel : "CUT"}</span>
                  <p>{next.openingFrame.trim() || (uiLang === "my" ? "နောက် scene ၏ အစပုံ မဖြည့်ရသေးပါ။" : "Next scene opening frame is empty.")}</p>
                  {scene.transition.trim() && <small>Transition: {scene.transition}</small>}
                  <button type="button" className="secondary-button" disabled={busy || scene.locked || next.locked || !scene.finalFrame.trim()} onClick={() => linkToNextScene(scene, next)}>{t.linkNextBtn}</button>
                </div>}
              </div>
            </div>
          </details>}

          <fieldset className="scene-content scene-fieldset" disabled={busy || scene.locked}>
            {sceneView === "edit" && <>
              <div className="form-grid three-columns">
                <label className="field"><span className="field-label">{t.durationLabel}</span><input className="input" type="number" min={1} max={600} value={scene.durationSeconds} onChange={e => updateScene(scene.id, { durationSeconds: Math.max(1, Math.min(600, Math.round(Number(e.target.value)) || 1)) })} /></label>
                <label className="field"><span className="field-label">{t.bgAngleLabel}</span><select className="input" value={scene.backgroundAngle || "A"} onChange={e => updateScene(scene.id, { backgroundAngle: e.target.value as Scene["backgroundAngle"] })}>{['A', 'B', 'C', 'D'].map(a => <option key={a}>{a}</option>)}</select></label>
                <label className="field"><span className="field-label">{t.handoffLabel}</span><select className="input" value={scene.handoff} onChange={e => updateScene(scene.id, { handoff: e.target.value as Scene["handoff"] })}><option value="CUT">{t.handoffCut}</option><option value="CONTINUATION">{t.handoffCont}</option></select></label>
              </div>
              {renderFieldGroup(scene, t.groupStory, STORY_ROWS[uiLang])}
              {renderFieldGroup(scene, t.groupCamera, CAMERA_ROWS[uiLang])}
              {renderFieldGroup(scene, t.groupSound, SOUND_ROWS[uiLang])}
            </>}

            {sceneView === "prompts" && <>
              <p className="studio-meta-line">{t.fullPromptsHint}</p>
              {([['fullImagePrompt', t.fullImageLabel], ['fullVideoPrompt', t.fullVideoLabel]] as const).map(([key, label]) => <label className="field" key={key}><span className="field-label">{label}</span><textarea className="input" rows={14} value={scene[key] ?? (key === 'fullImagePrompt' ? sceneImagePromptMM(scene, board, form) : sceneVideoPromptMM(scene, board, form))} onChange={e => updateScene(scene.id, { fullImagePrompt: scene.fullImagePrompt ?? sceneImagePromptMM(scene, board, form), fullVideoPrompt: scene.fullVideoPrompt ?? sceneVideoPromptMM(scene, board, form), fullPromptSource: scene.fullPromptSource ?? scenePromptSource(scene, board, form), [key]: e.target.value })} /></label>)}
              {(scene.fullImagePrompt !== undefined || scene.fullVideoPrompt !== undefined) && scene.fullPromptSource !== scenePromptSource(scene, board, form) && <p className="studio-inline-alert" role="alert">{t.staleFullAlert}</p>}
              <div className="inline-action-row">
                <button className="secondary-button" disabled={busy || scene.locked} onClick={() => updateScene(scene.id, {
                  fullImagePrompt: scene.fullImagePrompt ?? sceneImagePromptMM(scene, board, form),
                  fullVideoPrompt: sceneVideoPromptMM(scene, board, form),
                  fullPromptSource: scenePromptSource(scene, board, form),
                })}>{t.rebuildTimelineBtn}</button>
                <button className="secondary-button" onClick={() => updateScene(scene.id, { fullPromptSource: scenePromptSource(scene, board, form) })}>{t.markSceneCheckedBtn}</button>
                <button className="secondary-button" onClick={() => updateScene(scene.id, { fullImagePrompt: undefined, fullVideoPrompt: undefined, fullPromptSource: undefined })}>{t.rebuildFromDetailsBtn}</button>
              </div>
            </>}
          </fieldset>
          <div className="scene-card-pagination draft-scene-pagination">
            <button type="button" className="secondary-button" disabled={activeIndex <= 0} onClick={() => { const prev = board.scenes[activeIndex - 1]; if (prev) setSceneId(prev.id); }}><ArrowLeft size={14} /> {UI_COPY[uiLang].storyboard.prevBtn}</button>
            <div className="scene-card-pagination-actions">
              <span className="scene-card-pagination-count">{activeIndex + 1} / {board.scenes.length}</span>
              <button type="button" className="primary-button small-primary" onClick={() => void copyAndNextScene(scene)}>
                <Copy size={13} />
                <span>
                  {activeIndex >= 0 && activeIndex < board.scenes.length - 1
                    ? (uiLang === "my" ? "Copy & နောက် Scene →" : "Copy & Next Scene →")
                    : (uiLang === "my" ? "Copy (နောက်ဆုံး Scene)" : "Copy Final Scene")}
                </span>
              </button>
            </div>
            <button type="button" className="secondary-button" disabled={activeIndex < 0 || activeIndex >= board.scenes.length - 1} onClick={() => { const nxt = board.scenes[activeIndex + 1]; if (nxt) setSceneId(nxt.id); }}>{UI_COPY[uiLang].storyboard.nextBtn} <ChevronRight size={14} /></button>
          </div>
        </article>;
      })}
    </div>}
  </section>;
}
