import { useEffect, useState } from "react";
import { ChevronDown, Clapperboard, Copy, Download, Loader2, RefreshCw, Save, Scissors } from "lucide-react";
import { generateJson, isAbortError } from "../lib/gemini";
import { shotBreakdownOutputSchema, shotBreakdownRequest, buildShotsFromGeneratedOutput, shotPackageText, sceneShotsText, shotPromptText, shotImagePromptText, validateShotPrompt, shotReferences, shotNeedsReview, shotSourceSnapshot, translatedShot, shotTranslationRequest, validateShotTranslation } from "../lib/multiShot";
import { copyToClipboard } from "../lib/clipboard";
import { downloadText, fileSlug } from "../lib/export";
import { UI_COPY, type UiLanguage } from "../lib/i18n";
import type { ImageAsset, Scene, ShotBreakdown, Storyboard, VideoForm } from "../types";

type Props = {
  board: Storyboard;
  form: VideoForm;
  assets: ImageAsset[];
  model: string;
  busy: boolean;
  busyTask?: string | null;
  uiLang?: UiLanguage;
  acquireSignal?: () => AbortSignal;
  onChange: (board: Storyboard) => void;
  onBusy: (value: string | null) => void;
  onError: (message: string) => void;
  onDownloadZip: () => void;
  onSave: () => void;
};

const makeId = () => Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);

export default function ShotBreakdownStudio({ board, form, assets, model, busy, busyTask = null, uiLang = "en", acquireSignal, onChange, onBusy, onError, onDownloadZip, onSave }: Props) {
  const t = UI_COPY[uiLang].shots;
  const [message, setMessage] = useState("");
  const [localTask, setLocalTask] = useState<string | null>(null);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number; sceneNumber: number } | null>(null);
  const activeTask = busyTask ?? localTask;
  const [requestedCount, setRequestedCount] = useState<number | "auto">("auto");
  const [selectedSceneId, setSelectedSceneId] = useState(() => board.scenes[0]?.id || "");
  useEffect(() => {
    if (!board.scenes.some((scene) => scene.id === selectedSceneId)) setSelectedSceneId(board.scenes[0]?.id || "");
  }, [board.scenes, selectedSceneId]);
  const selectedScene = board.scenes.find((scene) => scene.id === selectedSceneId) || board.scenes[0];
  const shotCount = board.scenes.reduce((sum, scene) => sum + (scene.shots?.length || 0), 0);
  const scenesWithShots = board.scenes.filter((scene) => scene.shots?.length).length;
  const shotsApproved = board.scenes.reduce((sum, scene) => sum + (scene.shots || []).filter((shot) => shot.imageApproved && !shotNeedsReview(shot, scene, board, form, assets)).length, 0);
  const staleCount = board.scenes.reduce((sum, scene) => sum + (scene.shots || []).filter(shot => shotNeedsReview(shot, scene, board, form, assets)).length, 0);
  const plannedClipSeconds = board.scenes.reduce((sum, scene) => sum + (scene.shots?.length ? scene.shots.reduce((shotSum, shot) => shotSum + shot.durationSeconds, 0) : scene.durationSeconds), 0);
  const runtimeDelta = plannedClipSeconds - form.targetDuration;

  const updateShots = (sceneId: string, update: (shots: ShotBreakdown[]) => ShotBreakdown[]) => {
    onChange({
      ...board,
      scenes: board.scenes.map((scene) => scene.id === sceneId
        ? { ...scene, shots: update([...(scene.shots || [])]) }
        : scene),
    });
  };

  const generateForScene = async (scene: Scene) => {
    if (busy) return;
    const taskId = "shot-breakdown-" + scene.id;
    const signal = acquireSignal?.();
    setLocalTask(taskId);
    onBusy(taskId);
    onError("");
    setMessage("");
    try {
      const raw = await generateJson<unknown>(
        model.trim(),
        shotBreakdownRequest(scene, board, form, assets, requestedCount),
        form.referenceImages,
        signal,
      );
      const parsed = shotBreakdownOutputSchema.parse(raw);
      if (requestedCount !== "auto" && parsed.shots.length !== requestedCount) throw new Error("Requested shot count was not returned. Existing shots are preserved; retry generation.");
      const shots = buildShotsFromGeneratedOutput(parsed.shots, scene, board, form, assets, makeId);
      const hasEnglishDirect = board.promptLanguage !== "my";
      const hasBilingualShots = !hasEnglishDirect && shots.every((item) => Boolean(translatedShot(item)));
      onChange({
        ...board,
        scenes: board.scenes.map((item) => item.id === scene.id ? { ...item, shots } : item),
      });
      setMessage(uiLang === "my"
        ? `Scene ${scene.sceneNumber} အတွက် ${hasEnglishDirect ? "English shot prompt" : "shot prompt"} ${shots.length} ခု ${hasBilingualShots ? "(မြန်မာ + English နှစ်မျိုးလုံး တစ်ခါတည်း)" : ""} ရပါပြီ။ Prompt များကို ပြင်ပြီး copy / ZIP download လုပ်နိုင်ပါတယ်။`
        : `Generated ${shots.length} ${hasEnglishDirect ? "English Flow shot prompt(s)" : "shot prompt(s)"} for Scene ${scene.sceneNumber}${hasBilingualShots ? " with both Burmese draft & English Flow prompts ready in 1 call" : ""}.`);
    } catch (caught) {
      if (!isAbortError(caught) && !signal?.aborted) {
        onError(caught instanceof Error ? caught.message : "Could not generate shot breakdown.");
      }
    } finally {
      setLocalTask(null);
      onBusy(null);
    }
  };

  const missingScenesCount = board.scenes.filter((scene) => !scene.shots?.length).length;

  const generateAllScenes = async () => {
    if (busy || !board.scenes.length) return;
    const targets = missingScenesCount > 0 ? board.scenes.filter((scene) => !scene.shots?.length) : board.scenes;
    if (!targets.length) return;
    const taskId = "shot-breakdown-all";
    const signal = acquireSignal?.();
    setLocalTask(taskId);
    onBusy(taskId);
    onError("");
    setMessage("");
    let workingBoard = board;
    let completed = 0;
    try {
      for (let idx = 0; idx < targets.length; idx++) {
        if (signal?.aborted) break;
        const targetScene = workingBoard.scenes.find((item) => item.id === targets[idx].id) ?? targets[idx];
        setBatchProgress({ current: idx + 1, total: targets.length, sceneNumber: targetScene.sceneNumber });
        const raw = await generateJson<unknown>(
          model.trim(),
          shotBreakdownRequest(targetScene, workingBoard, form, assets, requestedCount),
          form.referenceImages,
          signal,
        );
        if (signal?.aborted) break;
        const parsed = shotBreakdownOutputSchema.parse(raw);
        if (requestedCount !== "auto" && parsed.shots.length !== requestedCount) {
          throw new Error(`Scene ${targetScene.sceneNumber}: requested shot count was not returned. Existing shots are preserved.`);
        }
        const shots = buildShotsFromGeneratedOutput(parsed.shots, targetScene, workingBoard, form, assets, makeId);
        workingBoard = {
          ...workingBoard,
          scenes: workingBoard.scenes.map((item) => (item.id === targetScene.id ? { ...item, shots } : item)),
        };
        onChange(workingBoard);
        setSelectedSceneId(targetScene.id);
        completed++;
      }
      if (!signal?.aborted) {
        const totalGenerated = workingBoard.scenes.reduce((sum, item) => sum + (item.shots?.length || 0), 0);
        setMessage(uiLang === "my"
          ? `Scene ${completed} ခန်းအတွက် Shot စုစုပေါင်း ${totalGenerated} ခု ခွဲထုတ်ပြီးပါပြီ။ Complete Flow ZIP ဖြင့် အားလုံးကို Folder အလိုက် ထုတ်ယူနိုင်ပါပြီ။`
          : `Generated shots across ${completed} scene(s) (${totalGenerated} total shots). Export Complete Flow ZIP to download all shot folders and Flow JSON.`);
      }
    } catch (caught) {
      if (!isAbortError(caught) && !signal?.aborted) {
        onError(caught instanceof Error ? caught.message : "Could not generate shot breakdown for all scenes.");
      }
    } finally {
      setBatchProgress(null);
      setLocalTask(null);
      onBusy(null);
    }
  };

  const translateShot = async (scene: Scene, shot: ShotBreakdown) => {
    if (busy) return;
    const taskId = "translate-shot-" + shot.id;
    const signal = acquireSignal?.();
    setLocalTask(taskId);
    onBusy(taskId); onError("");
    try {
      const raw = await generateJson<unknown>(model.trim(), shotTranslationRequest(shot), [], signal);
      const translated = validateShotTranslation(raw, shot);
      updateShots(scene.id, shots => shots.map(item => item.id === shot.id ? translated : item));
      setMessage(uiLang === "my"
        ? "English prompt ပြန်ဆိုပြီးပါပြီ။ မူရင်းမြန်မာမူကြမ်းကို ဆက်သိမ်းထားပါတယ်။"
        : "Translated shot to English while preserving the Burmese draft.");
    } catch (caught) {
      if (!isAbortError(caught) && !signal?.aborted) {
        onError(caught instanceof Error ? caught.message : "Translation failed. Your draft is preserved.");
      }
    }
    finally { setLocalTask(null); onBusy(null); }
  };

  const updateShot = (sceneId: string, shotId: string, patch: Partial<ShotBreakdown>) => {
    const visualFields: Array<keyof ShotBreakdown> = ["title", "purpose", "shotSize", "cameraMovement", "action", "openingFrame", "finalFrame", "imagePrompt", "flowPrompt", "referenceAssets"];
    const changedVisuals = visualFields.some((field) => field in patch);
    updateShots(sceneId, (shots) => shots.map((shot) => shot.id === shotId
      ? { ...shot, ...patch, ...(changedVisuals && !("imageApproved" in patch) ? { imageApproved: false } : {}) }
      : shot));
  };

  const copyText = async (value: string, label: string) => {
    const toastMessage = uiLang === "my" ? `${label} Copy ယူပြီးပါပြီ ✓` : `Copied ${label} ✓`;
    const copiedOk = await copyToClipboard(value, toastMessage);
    if (copiedOk) {
      setMessage(label + " copied.");
    } else {
      onError("Clipboard access was blocked. Use Download shot prompts (.txt).");
    }
  };

  return <section className="shot-workspace">
    <div className="shot-workspace-header">
      <div className="shot-title-lockup">
        <span className="shot-title-icon"><Clapperboard size={20} /></span>
        <div>
          <div className="shot-eyebrow">{t.eyebrow}</div>
          <h2>{t.heading}</h2>
          <p>{t.subheading}</p>
        </div>
      </div>
      <div className="shot-header-stats">
        <strong>{scenesWithShots}/{board.scenes.length}</strong><span>{uiLang === "my" ? "scenes စီစဉ်ပြီး" : "scenes planned"}</span>
        <strong>{shotCount}</strong><span>{uiLang === "my" ? "shot prompts" : "shot prompts"}</span>
        <strong>{shotsApproved}/{shotCount}</strong><span>{uiLang === "my" ? "stills စစ်ပြီး" : "stills approved"}</span>
      </div>
    </div>
    <div className="shot-progress" aria-label={uiLang === "my" ? "Shot ခွဲထားမှု တိုးတက်မှု" : "Shot breakdown progress"}>
      <span style={{ width: (board.scenes.length ? scenesWithShots / board.scenes.length * 100 : 0) + "%" }} />
    </div>
    <div className="shot-workflow-note">
      <Scissors size={17} />
      <div>
        <strong>{uiLang === "my" ? "အသုံးပြုပုံ" : "How it works"}</strong>
        <p>{board.promptLanguage === "my"
          ? (uiLang === "my"
            ? "Scene တစ်ခုအတွက် ၁–၄ shot ရွေးနိုင်ပါတယ်။ Auto က ၅ စက္ကန့်အထက် Scene တွေကို ရိုက်ချက်ထောင့် ၂–၃ ခု (Wide/Medium, Reaction, Insert) ဖြင့် လှုပ်ရှားမှုအပြည့် ခွဲပေးပါမယ်။ Scene အားလုံးကို တစ်ခါတည်း ခွဲလိုပါက အောက်က 'Shot ခွဲမယ်' ခလုတ်ကို နှိပ်ပါ။"
            : "Choose 1–4 shots per scene. Auto plans 2–3 dynamic camera setups (wide/medium, reaction close-up, insert) for scenes 5s+ instead of 1 static locked-off frame. Review the draft or export Complete Flow ZIP anytime.")
          : (uiLang === "my"
            ? "Scene တစ်ခုအတွက် ၁–၄ shot ရွေးနိုင်ပါတယ်။ Auto က ၅ စက္ကန့်အထက် Scene တွေကို ရိုက်ချက်ထောင့် ၂–၃ ခု ဖြင့် English shot prompt များ တိုက်ရိုက်ထုတ်ပေးပါမယ်။ Complete Flow ZIP ထဲတွင် scene/shots folder အပြည့်အစုံ ပါဝင်ပါမည်။"
            : "Choose 1–4 shots per scene. Auto plans 2–3 dynamic camera setups for 5s+ scenes directly in English for Google Flow, packaged cleanly inside Complete Flow ZIP.")}</p>
        <div className={runtimeDelta > 0 ? "shot-runtime-estimate warning" : "shot-runtime-estimate"}>
          <strong>{uiLang === "my" ? "Runtime အကြိုကြည့်ရှုမှု" : "Runtime preview"}</strong>
          <span>{plannedClipSeconds}s {uiLang === "my" ? "စုစုပေါင်း" : "footage"} · {form.targetDuration}s {uiLang === "my" ? "ပစ်မှတ်" : "target"}.</span>
          <small>{runtimeDelta > 0
            ? (uiLang === "my" ? "သုံးမည့် shot အားလုံးကို ထုတ်ပါက " + runtimeDelta + "s ခန့်ကို editing မှာ trim လုပ်ရပါမယ်။" : "About " + runtimeDelta + "s will need trimming in your editor if you render every clip.")
            : runtimeDelta < 0
              ? (uiLang === "my" ? "လက်ရှိ plan မှာ target ထက် " + Math.abs(runtimeDelta) + "s နည်းနေပါတယ်။" : "Currently " + Math.abs(runtimeDelta) + "s under target duration.")
              : (uiLang === "my" ? "လက်ရှိ prompt အရ output duration က target နဲ့ကိုက်ညီနေပါတယ်။" : "Planned footage matches your target duration.")}</small>
        </div>
      </div>
    </div>
    <div className="shot-toolbar">
      <label className="field"><span className="field-label">{t.shotsPerScene}</span><select className="input" aria-label={t.shotsPerScene} value={requestedCount} disabled={busy} onChange={event => setRequestedCount(event.target.value === "auto" ? "auto" : Number(event.target.value))}><option value="auto">{t.autoOption}</option>{[1, 2, 3, 4].map(count => <option key={count} value={count}>{uiLang === "my" ? count + " shot" : count + " shot" + (count > 1 ? "s" : "")}</option>)}</select></label>
      {(() => {
        const isBatchSplitting = busy && activeTask === "shot-breakdown-all";
        const label = isBatchSplitting && batchProgress
          ? (uiLang === "my"
            ? `Scene ${batchProgress.sceneNumber} (${batchProgress.current}/${batchProgress.total}) ခွဲနေပါတယ်…`
            : `Splitting Scene ${batchProgress.sceneNumber} (${batchProgress.current}/${batchProgress.total})…`)
          : missingScenesCount > 0
            ? `${t.genAllMissing} (${missingScenesCount})`
            : `${t.regenAllScenes} (${board.scenes.length})`;
        return (
          <button type="button" className="primary-button" disabled={busy || !board.scenes.length} onClick={() => void generateAllScenes()}>
            {isBatchSplitting ? <Loader2 size={15} className="spinning" /> : <Scissors size={15} />} {label}
          </button>
        );
      })()}
      <button className="secondary-button" disabled={!shotCount} onClick={() => void copyText(shotPackageText(board, form, assets), "All shot prompts")}><Copy size={15} /> {t.copyAll}</button>
      <button className="secondary-button" disabled={!shotCount} onClick={() => downloadText(fileSlug(board.projectTitle) + "-shot-prompts.txt", shotPackageText(board, form, assets), "text/plain;charset=utf-8")}><Download size={15} /> {t.downloadTxt}</button>
      <button className="secondary-button" disabled={busy} onClick={onDownloadZip}><Download size={15} /> {t.completeZip}</button>
      <button className="secondary-button" disabled={busy} onClick={onSave}><Save size={15} /> {t.saveProject}</button>
    </div>
    {staleCount > 0 && <p className="shot-validation warning" role="status">{uiLang === "my" ? staleCount + " shot(s) ပြန်စစ်ရန်လိုပါတယ်။ မူလ scene / reference / setting ပြောင်းထားခြင်းကြောင့်ပါ။" : staleCount + " shot(s) need re-checking because the source scene, references, or settings changed."}</p>}
    <div className="shot-workspace-layout">
      <nav className="shot-scene-nav" aria-label={uiLang === "my" ? "ပြင်ဆင်မည့် Scene ရွေးပါ" : "Choose a scene to prepare"}>
        <div className="shot-scene-nav-heading"><span>{t.yourScenes}</span><strong>{board.scenes.length}</strong></div>
        {board.scenes.map((scene) => <button type="button" key={scene.id} className={scene.id === selectedScene?.id ? "shot-scene-nav-item active" : "shot-scene-nav-item"} onClick={() => setSelectedSceneId(scene.id)}>
          <span className="shot-scene-nav-number">{String(scene.sceneNumber).padStart(2, "0")}</span>
          <span className="shot-scene-nav-copy"><strong>{scene.title}</strong><small>{scene.shots?.length ? (uiLang === "my" ? scene.shots.length + " prompts အသင့်" : scene.shots.length + " prompts ready") : (uiLang === "my" ? "Prompt ထုတ်ရန်" : "Needs prompts")}</small></span>
          <span className={scene.shots?.length ? "scene-ready-dot ready" : "scene-ready-dot"} aria-label={scene.shots?.length ? "Prompts ready" : "Prompts missing"} />
        </button>)}
      </nav>
      <div className="shot-scene-list">
      {selectedScene && <article className="shot-scene-card" key={selectedScene.id}>
        <div className="shot-scene-heading">
          <div className="shot-scene-meta"><span>SCENE {String(selectedScene.sceneNumber).padStart(2, "0")}</span><span>{selectedScene.durationSeconds}s {uiLang === "my" ? "အပိုင်း" : "story beat"}</span></div>
          <h3>{selectedScene.title}</h3>
          <p>{selectedScene.objective || selectedScene.action || selectedScene.visualDescription}</p>
        </div>
        <div className="shot-scene-actions">
          <span className={selectedScene.shots?.length ? "shot-state ready" : "shot-state"}>{selectedScene.shots?.length ? (uiLang === "my" ? selectedScene.shots.length + " prompts အသင့်ဖြစ်ပြီး" : selectedScene.shots.length + " prompts ready") : (uiLang === "my" ? "Shot မခွဲရသေးပါ" : "Not broken into shots")}</span>
          {(() => {
            const isSplitting = busy && activeTask === "shot-breakdown-" + selectedScene.id;
            return <button className="secondary-button" disabled={busy} onClick={() => void generateForScene(selectedScene)}><RefreshCw size={14} className={isSplitting ? "spinning" : ""} />{isSplitting ? t.splittingShots : selectedScene.shots?.length ? t.regenShots : t.genShots}</button>;
          })()}
        </div>
        {selectedScene.shots?.length ? <div className="shot-list-section">
          <div className="shot-list-heading"><span>{uiLang === "my" ? `Flow prompts · ${selectedScene.shots.length} shots` : `Flow prompts · ${selectedScene.shots.length} shots`}</span></div>
          <div className="shot-quick-actions" aria-label={uiLang === "my" ? "Prompt အမြန် Copy ယူရန်" : "Quick copy prompts"}>
            {selectedScene.shots.map((shot) => { const exportShot = translatedShot(shot) || shot; return <div className="shot-quick-row" key={shot.id}>
              <span><strong>SHOT {String(shot.shotNumber).padStart(2, "0")}</strong><small>{shot.title}</small></span>
              <div><button type="button" className="quiet-button" onClick={() => void copyText(shotImagePromptText(exportShot, selectedScene, board, form, assets), "Shot " + shot.shotNumber + (exportShot.promptLanguage === "my" ? " Burmese still draft" : " opening still prompt"))}><Copy size={13} /> {t.stillPrompt}</button><button type="button" className="secondary-button" onClick={() => void copyText(exportShot.flowPrompt, "Shot " + shot.shotNumber + (exportShot.promptLanguage === "my" ? " Burmese draft" : " Flow prompt"))}><Copy size={13} /> {exportShot.promptLanguage === "my" ? (uiLang === "my" ? "မြန်မာမူကြမ်း Copy" : "Copy Burmese draft") : t.copyFlow}</button></div>
            </div>; })}
          </div>
          <details className="shot-edit-details">
          <summary><ChevronDown size={14} /> {uiLang === "my" ? `Shot prompt ${selectedScene.shots.length} ခု ကြည့်ရန် / ပြင်ရန်` : `View / edit ${selectedScene.shots.length} shot prompts`}</summary>
          <div className="shot-cards">
            {selectedScene.shots.map((shot) => { const stale = shotNeedsReview(shot, selectedScene, board, form, assets); const english = translatedShot(shot); const exportShot = english || shot; const issues = validateShotPrompt(exportShot, form, board, selectedScene, assets); return <details className="shot-card" key={shot.id}>
              <summary><span className="shot-number">{String(shot.shotNumber).padStart(2, "0")}</span><span className="shot-card-title">{shot.title}</span><span className={stale || issues.length || !shot.imageApproved ? "shot-duration warn" : "shot-duration"}>{stale ? (uiLang === "my" ? "မူလအချက်ပြောင်း" : "Source changed") : !shot.imageApproved ? (uiLang === "my" ? "Still စစ်ရန်" : "Review still") : issues.length ? (uiLang === "my" ? issues.length + " ချက်စစ်ရန်" : issues.length + " checks") : shot.durationSeconds + "s"}</span></summary>
              <fieldset className="shot-fields" disabled={busy}>
                {stale && <div className="shot-validation warning"><strong>Source changed · ပြန်စစ်ရန်</strong><p>{uiLang === "my" ? "Scene၊ character၊ background၊ အသံနဲ့ setting များကို prompt နဲ့တိုက်စစ်ပါ။" : "Compare changes in the scene, references, audio, or settings with this shot prompt."}</p><button type="button" className="secondary-button" onClick={() => updateShot(selectedScene.id, shot.id, { sourceSnapshot: shotSourceSnapshot(shot, selectedScene, board, form, assets), imageApproved: false })}>{uiLang === "my" ? "လက်ရှိ source နဲ့တိုက်စစ်ပြီးပြီ" : "Mark source checked"}</button></div>}
                <div className="shot-validation"><strong>{uiLang === "my" ? "Flow မှာ ကိုယ်တိုင်ထည့်ရမည့် references" : "References to attach in Flow"}</strong><p>{uiLang === "my" ? "နာမည် / @handle ရေးရုံနဲ့ ပုံမချိတ်ပါ။ သက်ဆိုင်ရာ reference ပုံကို Flow မှာ ကိုယ်တိုင်ထည့်ပါ။" : "Attach the matching reference image files inside Google Flow manually."}</p><ul>{shotReferences(shot, selectedScene, board, assets).map(ref => <li key={ref.id}>{ref.title} · {ref.kind}</li>)}</ul>{!shot.referenceAssets.length && <span>{uiLang === "my" ? "ဒီ shot အတွက် reference မရွေးထားပါ။" : "No references selected for this shot."}</span>}</div>
                <label className="field"><span className="field-label">{uiLang === "my" ? "Shot ခေါင်းစဉ်" : "Shot title"}</span><input className="input" value={shot.title} onChange={(event) => updateShot(selectedScene.id, shot.id, { title: event.target.value })} /></label>
                <label className="field"><span className="field-label">{uiLang === "my" ? "ရည်ရွယ်ချက်" : "Purpose"}</span><textarea className="input" rows={2} value={shot.purpose} onChange={(event) => updateShot(selectedScene.id, shot.id, { purpose: event.target.value })} /></label>
                <div className="form-grid three-columns">
                  <label className="field"><span className="field-label">{uiLang === "my" ? "ရိုက်ကွက်အရွယ်အစား" : "Shot size"}</span><input className="input" value={shot.shotSize} onChange={(event) => updateShot(selectedScene.id, shot.id, { shotSize: event.target.value })} /></label>
                  <label className="field"><span className="field-label">{uiLang === "my" ? "Camera လှုပ်ရှားမှု" : "Camera movement"}</span><input className="input" value={shot.cameraMovement} onChange={(event) => updateShot(selectedScene.id, shot.id, { cameraMovement: event.target.value })} /></label>
                  <label className="field"><span className="field-label">{uiLang === "my" ? "ကြာချိန် (စက္ကန့်)" : "Duration (seconds)"}</span><input className="input" type="number" min={1} max={600} value={shot.durationSeconds} onChange={(event) => updateShot(selectedScene.id, shot.id, { durationSeconds: Math.max(1, Math.min(600, Number(event.target.value) || 1)) })} /></label>
                </div>
                <label className="field"><span className="field-label">{uiLang === "my" ? "လှုပ်ရှားမှု (Action)" : "Action"}</span><textarea className="input" rows={3} value={shot.action} onChange={(event) => updateShot(selectedScene.id, shot.id, { action: event.target.value })} /></label>
                <div className="form-grid two-columns">
                  <label className="field"><span className="field-label">{uiLang === "my" ? "အစပုံ (Opening frame)" : "Opening frame"}</span><textarea className="input" rows={2} value={shot.openingFrame} onChange={(event) => updateShot(selectedScene.id, shot.id, { openingFrame: event.target.value })} /></label>
                  <label className="field"><span className="field-label">{uiLang === "my" ? "အဆုံးပုံ (Final frame)" : "Final frame"}</span><textarea className="input" rows={2} value={shot.finalFrame} onChange={(event) => updateShot(selectedScene.id, shot.id, { finalFrame: event.target.value })} /></label>
                </div>
                <label className="field"><span className="field-label">{uiLang === "my" ? "အဖွင့် Still / Storyboard image prompt" : "Opening still / storyboard image prompt"}</span><textarea className="input prompt-editor" rows={5} value={shotImagePromptText(shot, selectedScene, board, form, assets)} onChange={(event) => updateShot(selectedScene.id, shot.id, { imagePrompt: event.target.value })} /></label>
                <button type="button" className="secondary-button shot-copy-still" onClick={() => void copyText(shotImagePromptText(shot, selectedScene, board, form, assets), "Shot " + shot.shotNumber + " opening still prompt")}><Copy size={14} /> {uiLang === "my" ? "အဖွင့် Still prompt Copy ယူမယ်" : "Copy opening still prompt"}</button>
                <label className="shot-approval"><input type="checkbox" disabled={stale} checked={Boolean(shot.imageApproved && !stale)} onChange={(event) => updateShot(selectedScene.id, shot.id, { imageApproved: event.target.checked })} /><span><strong>{shot.imageApproved && !stale ? (uiLang === "my" ? "အဖွင့် Still စစ်ပြီးပြီ" : "Opening still reviewed") : (uiLang === "my" ? "အဖွင့် Still မစစ်ရသေးပါ" : "Opening still not reviewed")}</strong><small>{uiLang === "my" ? "Flow မှာ still ပုံကို ကိုယ်တိုင်ထုတ်ပြီး စစ်ပြီးမှ အမှန်ခြစ်ပါ။ Prompt ပြောင်းလျှင် approval ပြန်ပျက်သွားပါမယ်။" : "Check the generated opening still in Flow before approving. Editing the prompt resets approval."}</small></span></label>
                <label className="field"><span className="field-label">{shot.promptLanguage === "my" ? "Video prompt · မြန်မာမူကြမ်းအပြည့်အစုံ" : "Google Flow video prompt (English)"}</span><textarea className="input prompt-editor" rows={7} value={shot.flowPrompt} onChange={(event) => updateShot(selectedScene.id, shot.id, { flowPrompt: event.target.value })} /></label>
                {shot.promptLanguage === "my" && <div className="shot-validation">{(() => {
                  const isTranslatingShot = busy && activeTask === "translate-shot-" + shot.id;
                  return <button type="button" className="secondary-button" disabled={stale} onClick={() => void translateShot(selectedScene, shot)}>{isTranslatingShot && <Loader2 size={14} className="spinning" />}{isTranslatingShot ? (uiLang === "my" ? "English ပြန်ဆိုနေပါတယ်…" : "Translating to English…") : english ? (uiLang === "my" ? "English ပြန်ဆိုရန်" : "Retranslate to English") : (uiLang === "my" ? "မူကြမ်းအတည်ပြုပြီး English ပြောင်းရန်" : "Approve draft & translate to English")}</button>;
                })()}{!english && <p>{uiLang === "my" ? "မြန်မာ prompt ကို အရင်ပြင်ပါ။ English ကို ဒီခလုတ်နှိပ်မှသာ ထုတ်ပေးပါမယ်။" : "Review the Burmese draft first, then translate to English when ready."}</p>}{english && <><label className="field"><span className="field-label">{uiLang === "my" ? "English အဖွင့် Still prompt" : "English opening still prompt"}</span><textarea className="input prompt-editor" readOnly rows={5} value={english.imagePrompt} /></label><button type="button" className="quiet-button" onClick={() => void copyText(english.imagePrompt || "", "English still prompt")}>{uiLang === "my" ? "English still prompt Copy ယူမယ်" : "Copy English still prompt"}</button><label className="field"><span className="field-label">{uiLang === "my" ? "English video prompt" : "English video prompt"}</span><textarea className="input prompt-editor" readOnly rows={7} value={english.flowPrompt} /></label></>}</div>}
                <div className={issues.length ? "shot-validation warning" : "shot-validation valid"}><strong>{issues.length ? (uiLang === "my" ? issues.length + " ချက် ပြန်စစ်ရန်လိုသည်" : issues.length + " pre-generation check(s) to review") : (uiLang === "my" ? "Pre-generation စစ်ဆေးချက်များ အဆင်ပြေပါသည်" : "Pre-generation checks passed")}</strong>{issues.length > 0 && <ul>{issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>}</div>
                <details className="field shot-extra-fields"><summary>{uiLang === "my" ? "အသံ၊ Reference နှင့် Negative prompt" : "Audio, references & negative prompt"}</summary>
                  <div className="form-grid two-columns">
                    <label className="field"><span className="field-label">{uiLang === "my" ? "Reference အမည်များ" : "Reference names"}</span><textarea className="input" rows={2} value={shot.referenceAssets.join("\n")} onChange={(event) => updateShot(selectedScene.id, shot.id, { referenceAssets: event.target.value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean) })} /></label>
                    <label className="field"><span className="field-label">{uiLang === "my" ? "မပါစေလိုသည့်အရာများ (Negative)" : "Negative prompt"}</span><textarea className="input" rows={2} value={shot.negativePrompt} onChange={(event) => updateShot(selectedScene.id, shot.id, { negativePrompt: event.target.value })} /></label>
                  </div>
                  <div className="form-grid two-columns">
                    <label className="field"><span className="field-label">{uiLang === "my" ? "Voiceover" : "Voiceover"}</span><textarea className="input" rows={2} value={shot.voiceover} onChange={(event) => updateShot(selectedScene.id, shot.id, { voiceover: event.target.value })} /></label>
                    <label className="field"><span className="field-label">{uiLang === "my" ? "SFX" : "SFX"}</span><textarea className="input" rows={2} value={shot.sfx} onChange={(event) => updateShot(selectedScene.id, shot.id, { sfx: event.target.value })} /></label>
                  </div>
                  <label className="field"><span className="field-label">{uiLang === "my" ? "အသံညွှန်ကြားချက်" : "Audio direction"}</span><textarea className="input" rows={2} value={shot.audioNotes} onChange={(event) => updateShot(selectedScene.id, shot.id, { audioNotes: event.target.value })} /></label>
                </details>
                <div className="shot-card-actions">
                  <button type="button" className="secondary-button" onClick={() => void copyText(shotPromptText(shot, selectedScene, board, form, assets), "Shot " + shot.shotNumber + " prompt")}><Copy size={14} /> {t.copyFullShot}</button>
                  <button type="button" className="quiet-button" onClick={() => void copyText(exportShot.flowPrompt, "Shot " + shot.shotNumber + (exportShot.promptLanguage === "my" ? " Burmese draft" : " Flow prompt"))}><Copy size={14} /> {exportShot.promptLanguage === "my" ? (uiLang === "my" ? "မြန်မာမူကြမ်း Copy" : "Copy Burmese draft") : (uiLang === "my" ? "Flow prompt သီးသန့် Copy" : "Copy Flow prompt only")}</button>
                </div>
                {(!shot.imageApproved || stale) && <p className="field-hint">{uiLang === "my" ? "Copy လုပ်နိုင်ပါတယ်။ Video မထုတ်မီ opening still နဲ့ reference တွေကို ကိုယ်တိုင်စစ်ပါ။" : "Ready to copy. Verify opening still and references in Flow before rendering video."}</p>}
              </fieldset>
            </details>; })}
          </div>
          </details>
          <div className="shot-list-actions"><button className="quiet-button" onClick={() => void copyText(sceneShotsText(selectedScene, board, form, assets), "Scene " + selectedScene.sceneNumber + " prompts")}><Copy size={14} /> {uiLang === "my" ? "ဒီ Scene ၏ Shots အားလုံး Copy ယူမယ်" : "Copy this scene's shots"}</button></div>
        </div> : <p className="shot-empty">{uiLang === "my" ? "Shot list မရှိသေးပါ။ Shot အရေအတွက်ရွေးပြီး Generate shot list ကိုနှိပ်ပါ။" : "No shot list yet. Select shots per scene and generate."}</p>}
      </article>}
      </div>
    </div>
    {message && <p className="shot-status" role="status">{message}</p>}
  </section>;
}
