import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, ChevronRight, Clock3, Copy, Download, Film, Lock, Plus, RefreshCw, Trash2, Unlock } from "lucide-react";
import type { BRollCategory, BRollClip, Storyboard, VideoForm } from "../types";
import { bRollCategoryLabel, bRollCode, bRollImagePrompt, bRollPackageText, bRollVideoPrompt, createBlankBRoll } from "../lib/bRoll";
import { translatedBoard } from "../lib/draftTranslation";
import { toggleBRollFlowDone } from "../lib/flowChecklist";
import { copyToClipboard } from "../lib/clipboard";
import { downloadText, fileSlug } from "../lib/export";
import { UI_COPY, type UiLanguage } from "../lib/i18n";

type Props = {
  board: Storyboard;
  form: VideoForm;
  busy: boolean;
  uiLang: UiLanguage;
  initialActiveId?: string | null;
  onChange: (next: Storyboard) => void;
  onGenerateBRolls?: () => void;
  onDownloadZip?: () => void;
};

const CATEGORIES: BRollCategory[] = ["insert", "atmosphere", "action", "transition", "reaction"];

export default function BRollPanel({ board, form, busy, uiLang, initialActiveId = null, onChange, onGenerateBRolls, onDownloadZip }: Props) {
  const t = UI_COPY[uiLang].bRoll;
  const st = UI_COPY[uiLang].storyboard;
  const bRolls = board.bRolls || [];
  const [activeId, setActiveId] = useState<string | null>(() => initialActiveId || bRolls[0]?.id || null);
  const lastAppliedInitialId = useRef<string | null>(initialActiveId);
  const [copiedKey, setCopiedKey] = useState("");
  const [status, setStatus] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    setConfirmDeleteId(null);
  }, [activeId]);

  useEffect(() => {
    if (initialActiveId && initialActiveId !== lastAppliedInitialId.current && bRolls.some((clip) => clip.id === initialActiveId)) {
      lastAppliedInitialId.current = initialActiveId;
      setActiveId(initialActiveId);
    } else if (!initialActiveId) {
      lastAppliedInitialId.current = null;
    }
  }, [initialActiveId, bRolls]);

  useEffect(() => {
    if (!bRolls.some((clip) => clip.id === activeId)) {
      setActiveId(bRolls[0]?.id || null);
    }
  }, [bRolls, activeId]);

  const activeIndex = Math.max(0, bRolls.findIndex((clip) => clip.id === activeId));
  const activeClip = bRolls[activeIndex] || bRolls[0] || null;
  const english = board.promptLanguage === "my" ? translatedBoard(board, form) : null;
  const activeEnglishClip = activeClip && english ? english.bRolls?.find((clip) => clip.id === activeClip.id) || null : null;

  const updateClip = (id: string, patch: Partial<BRollClip>) => {
    onChange({
      ...board,
      bRolls: bRolls.map((clip) => (clip.id === id ? { ...clip, ...patch } : clip)),
    });
  };

  const addBlank = () => {
    const created = createBlankBRoll(board, form);
    onChange({ ...board, bRolls: [...bRolls, created] });
    setActiveId(created.id);
  };

  const removeClip = (id: string) => {
    const remaining = bRolls
      .filter((clip) => clip.id !== id)
      .map((clip, index) => ({ ...clip, bRollNumber: index + 1 }));
    setConfirmDeleteId(null);
    onChange({ ...board, bRolls: remaining });
  };

  const toggleReference = (clip: BRollClip, refId: string, checked: boolean) => {
    if (checked && clip.referenceIds.length >= 3) {
      setStatus(uiLang === "my" ? "B-Roll တစ်ခုမှာ reference ၃ ခုအထိသာ ရွေးနိုင်ပါတယ်။" : "Select up to 3 references per B-roll clip.");
      return;
    }
    const nextIds = checked
      ? [...clip.referenceIds, refId]
      : clip.referenceIds.filter((item) => item !== refId);
    const nextNames = (board.referencePlan || [])
      .filter((ref) => nextIds.includes(ref.id))
      .map((ref) => ref.title);
    updateClip(clip.id, { referenceIds: nextIds, referenceAssets: nextNames });
  };

  const copyPrompt = async (text: string, key: string, noticeText: string, toastMessage?: string) => {
    const copiedOk = await copyToClipboard(text, toastMessage);
    if (copiedOk) {
      setCopiedKey(key);
      setStatus(noticeText);
      window.setTimeout(() => setCopiedKey(""), 1800);
    } else {
      setStatus(uiLang === "my" ? "Copy မရပါ။ Text box မှ တိုက်ရိုက် copy လုပ်ပါ။" : "Clipboard blocked. Copy from the text box manually.");
    }
  };

  const copyAndNextBRoll = async (clip: BRollClip) => {
    const englishClip = english?.bRolls?.find((item) => item.id === clip.id);
    const text = englishClip && english
      ? bRollVideoPrompt(englishClip, english, form)
      : bRollVideoPrompt(clip, board, form);
    const idx = bRolls.findIndex((item) => item.id === clip.id);
    const nextClip = idx >= 0 ? bRolls[idx + 1] : undefined;
    const toastMessage = uiLang === "my"
      ? `${bRollCode(clip)} Video Prompt Copy ယူပြီးပါပြီ ✓`
      : `Copied ${bRollCode(clip)} Video Prompt ✓`;
    const copiedOk = await copyToClipboard(text, toastMessage);
    if (!copiedOk) {
      setStatus(uiLang === "my" ? "Copy မရပါ။ Text box မှ တိုက်ရိုက် copy လုပ်ပါ။" : "Clipboard blocked. Copy from the text box manually.");
      return;
    }
    setCopiedKey("video-" + clip.id);
    window.setTimeout(() => setCopiedKey(""), 1800);
    if (nextClip) {
      setActiveId(nextClip.id);
      setStatus(
        uiLang === "my"
          ? `${bRollCode(clip)} prompt Copy ယူပြီး ${bRollCode(nextClip)} သို့ ရွှေ့ပြီးပါပြီ။`
          : `Copied ${bRollCode(clip)} prompt and moved to ${bRollCode(nextClip)}.`,
      );
    } else {
      setStatus(
        uiLang === "my"
          ? `နောက်ဆုံး ${bRollCode(clip)} prompt ကို Copy ယူပြီးပါပြီ။`
          : `Copied final ${bRollCode(clip)} prompt.`,
      );
    }
  };

  const copyAllBRolls = async () => {
    const text = bRollPackageText(english ?? board, form, english ? board : undefined);
    const toastMessage = uiLang === "my"
      ? `B-Roll Prompt ${bRolls.length} ခု Copy ယူပြီးပါပြီ ✓`
      : `Copied all ${bRolls.length} B-Roll Prompt(s) ✓`;
    const copiedOk = await copyToClipboard(text, toastMessage);
    if (copiedOk) {
      setCopiedKey("all");
      setStatus(uiLang === "my" ? "B-Roll prompts အားလုံး Copy ယူပြီးပါပြီ။" : "Copied all B-Roll prompts.");
      window.setTimeout(() => setCopiedKey(""), 1800);
    } else {
      setStatus(uiLang === "my" ? "Copy မရပါ။ Text box မှ တိုက်ရိုက် copy လုပ်ပါ။" : "Clipboard blocked. Copy from the text box manually.");
    }
  };

  const downloadBRollsTxt = () => {
    const text = bRollPackageText(english ?? board, form, english ? board : undefined);
    downloadText(fileSlug(board.projectTitle || form.topic) + "-broll-prompts.txt", text, "text/plain;charset=utf-8");
    setStatus(uiLang === "my" ? "B-Roll TXT ဖိုင်ကို Download လုပ်ပြီးပါပြီ။" : "Downloaded B-Roll prompts TXT.");
  };

  const addBlankLabel = t.addBlankBtn.replace(/^\+\s*/, "");

  return (
    <div className="broll-workspace">
      <div className="broll-head">
        <div className="broll-head-copy">
          <h3>{t.heading}</h3>
          <p>{t.subheading}</p>
        </div>
        <div className="workflow-toolbar broll-head-actions">
          {onGenerateBRolls && (
            <button
              type="button"
              className={bRolls.length ? "secondary-button" : "primary-button"}
              disabled={busy}
              onClick={onGenerateBRolls}
            >
              <RefreshCw size={14} className={busy ? "spinning" : ""} />{" "}
              {busy ? t.generatingBtn : bRolls.length ? t.regenerateBtn : t.generateBtn}
            </button>
          )}
          {bRolls.length > 0 && (
            <>
              <button type="button" className="secondary-button" disabled={busy} onClick={() => void copyAllBRolls()}>
                {copiedKey === "all" ? <Check size={14} /> : <Copy size={14} />} {copiedKey === "all" ? st.copied : t.copyAllBtn}
              </button>
              <button type="button" className="quiet-button" disabled={busy} onClick={downloadBRollsTxt}>
                <Download size={14} /> {t.downloadTxtBtn}
              </button>
            </>
          )}
          {onDownloadZip && (
            <button type="button" className="secondary-button" disabled={busy} onClick={onDownloadZip}>
              <Download size={14} /> {t.completeZipBtn}
            </button>
          )}
          <button type="button" className="quiet-button" disabled={busy} onClick={addBlank}>
            <Plus size={14} /> {addBlankLabel}
          </button>
        </div>
        {status && <p className="studio-inline-status" role="status">{status}</p>}
      </div>

      {!bRolls.length ? (
        <div className="broll-empty-state">
          <strong>{t.emptyTitle}</strong>
          <p>{t.emptyDesc}</p>
          <div className="inline-action-row">
            {onGenerateBRolls && (
              <button type="button" className="primary-button" disabled={busy} onClick={onGenerateBRolls}>
                <RefreshCw size={14} className={busy ? "spinning" : ""} />{" "}
                {busy ? t.generatingBtn : t.generateBtn}
              </button>
            )}
            <button type="button" className="secondary-button" disabled={busy} onClick={addBlank}>
              <Plus size={14} /> {addBlankLabel}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="studio-sequence-strip" aria-label="Choose B-roll cutaway">
            {bRolls.map((clip) => (
              <button
                type="button"
                key={clip.id}
                aria-label={`Select ${bRollCode(clip)} ${clip.title}${clip.flowDone ? " (done in Flow)" : ""}`}
                className={"studio-sequence-item" + (activeClip?.id === clip.id ? " selected" : "") + (clip.flowDone ? " done" : "")}
                onClick={() => setActiveId(clip.id)}
              >
                <span className="studio-sequence-item-num">
                  {bRollCode(clip)}
                  {clip.flowDone && <span className="studio-sequence-done-badge" aria-hidden="true"><Check size={11} /></span>}
                </span>
                <span className="studio-sequence-item-title">{clip.title}</span>
                <span className="studio-sequence-item-dur">
                  {clip.targetSceneNumber ? `S${clip.targetSceneNumber} · ` : ""}{clip.durationSeconds}s
                </span>
              </button>
            ))}
          </div>

          {activeClip && (
            <div className="studio-storyboard-workspace v2-storyboard-workspace">
              <div className="scene-list">
                <article className="scene-card studio-scene-selected" key={activeClip.id}>
                  <div className="scene-card-head">
                    <div className={activeClip.flowDone ? "scene-number done" : "scene-number"}>{bRollCode(activeClip)}</div>
                    <div className="scene-title-area">
                      <input
                        className="scene-title-input"
                        disabled={busy || activeClip.locked}
                        value={activeClip.title}
                        onChange={(event) => updateClip(activeClip.id, { title: event.target.value })}
                        aria-label={t.titleLabel}
                      />
                      <div className="scene-tags">
                        <span>
                          <Clock3 size={12} /> {activeClip.durationSeconds}s · {activeClip.targetSceneNumber ? `Scene ${activeClip.targetSceneNumber}` : t.generalSceneOption}
                        </span>
                        <span>
                          <Film size={12} /> {bRollCategoryLabel(activeClip.category, uiLang)}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className={activeClip.flowDone ? "flow-done-toggle done" : "flow-done-toggle"}
                      aria-pressed={Boolean(activeClip.flowDone)}
                      disabled={busy}
                      onClick={() => onChange(toggleBRollFlowDone(board, activeClip.id))}
                      title={uiLang === "my" ? "Flow မှာထုတ်ပြီးပြီ မှတ်ရန် / ဖြုတ်ရန်" : "Mark or unmark as generated in Flow"}
                    >
                      <Check size={14} />
                      <span>{activeClip.flowDone ? (uiLang === "my" ? "Flow မှာထုတ်ပြီးပြီ ✓" : "Done in Flow ✓") : (uiLang === "my" ? "Flow မှာထုတ်ပြီးပြီ" : "Mark done in Flow")}</span>
                    </button>
                  </div>

                  <div className="scene-prompts-direct">
                    {activeClip.purpose.trim() && (
                      <div className="broll-purpose-line">
                        <strong>{t.purposeLabel}:</strong> <span>{activeClip.purpose}</span>
                      </div>
                    )}

                    <div className="scene-prompt-block">
                      <div className="scene-prompt-block-head">
                        <span className="field-label">{t.videoPromptLabel}</span>
                        <button
                          type="button"
                          className="primary-button small-primary"
                          onClick={() =>
                            void copyPrompt(
                              activeEnglishClip
                                ? bRollVideoPrompt(activeEnglishClip, english!, form)
                                : bRollVideoPrompt(activeClip, board, form),
                              "video-" + activeClip.id,
                              t.copiedVideo,
                              uiLang === "my"
                                ? `${bRollCode(activeClip)} Video Prompt Copy ယူပြီးပါပြီ ✓`
                                : `Copied ${bRollCode(activeClip)} Video Prompt ✓`,
                            )
                          }
                        >
                          {copiedKey === "video-" + activeClip.id ? <Check size={13} /> : <Copy size={13} />}{" "}
                          {copiedKey === "video-" + activeClip.id ? st.copied : t.copyVideoBtn}
                        </button>
                      </div>
                      <textarea
                        className="input prompt-editor"
                        aria-label={t.videoPromptLabel}
                        disabled={busy || activeClip.locked}
                        rows={6}
                        value={activeClip.flowPrompt}
                        onChange={(event) => updateClip(activeClip.id, { flowPrompt: event.target.value })}
                      />
                    </div>

                    {activeEnglishClip && (
                      <div className="scene-prompt-block">
                        <div className="scene-prompt-block-head">
                          <span className="field-label">
                            {uiLang === "my"
                              ? "English B-Roll Prompt (Flow တွင်သုံးရန် အသင့်)"
                              : "Ready English B-Roll Prompt (Google Flow)"}
                          </span>
                        </div>
                        <textarea
                          className="input"
                          aria-label="English B-Roll Flow prompt"
                          readOnly
                          rows={5}
                          value={bRollVideoPrompt(activeEnglishClip, english!, form)}
                        />
                      </div>
                    )}

                    <div className="scene-prompt-block">
                      <div className="scene-prompt-block-head">
                        <span className="field-label">{t.imagePromptLabel}</span>
                        <button
                          type="button"
                          className="secondary-button"
                          onClick={() =>
                            void copyPrompt(
                              activeEnglishClip
                                ? bRollImagePrompt(activeEnglishClip, english!, form)
                                : bRollImagePrompt(activeClip, board, form),
                              "image-" + activeClip.id,
                              t.copiedImage,
                              uiLang === "my"
                                ? `${bRollCode(activeClip)} Still Prompt Copy ယူပြီးပါပြီ ✓`
                                : `Copied ${bRollCode(activeClip)} Still Prompt ✓`,
                            )
                          }
                        >
                          {copiedKey === "image-" + activeClip.id ? <Check size={13} /> : <Copy size={13} />}{" "}
                          {copiedKey === "image-" + activeClip.id ? st.copied : t.copyImageBtn}
                        </button>
                      </div>
                      <textarea
                        className="input"
                        aria-label={t.imagePromptLabel}
                        disabled={busy || activeClip.locked}
                        rows={3}
                        value={activeClip.imagePrompt}
                        onChange={(event) => updateClip(activeClip.id, { imagePrompt: event.target.value })}
                      />
                    </div>

                    <div className="scene-card-pagination">
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={activeIndex <= 0}
                        onClick={() => {
                          const prev = bRolls[activeIndex - 1];
                          if (prev) setActiveId(prev.id);
                        }}
                      >
                        <ArrowLeft size={14} /> {st.prevBtn}
                      </button>
                      <div className="scene-card-pagination-actions">
                        <span className="scene-card-pagination-count">
                          {activeIndex + 1} / {bRolls.length}
                        </span>
                        <button
                          type="button"
                          className="primary-button small-primary"
                          onClick={() => void copyAndNextBRoll(activeClip)}
                        >
                          <Copy size={13} />
                          <span>
                            {activeIndex < bRolls.length - 1
                              ? (uiLang === "my" ? "Copy & နောက် B-Roll →" : "Copy & Next B-Roll →")
                              : (uiLang === "my" ? "Copy (နောက်ဆုံး B-Roll)" : "Copy Final B-Roll")}
                          </span>
                        </button>
                      </div>
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={activeIndex >= bRolls.length - 1}
                        onClick={() => {
                          const next = bRolls[activeIndex + 1];
                          if (next) setActiveId(next.id);
                        }}
                      >
                        {st.nextBtn} <ChevronRight size={14} />
                      </button>
                    </div>
                  </div>

                  <details className="scene-editor-details">
                    <summary>
                      {uiLang === "my"
                        ? "B-Roll အသေးစိတ်၊ ကင်မရာ၊ အသံနှင့် Reference ပြင်ရန်"
                        : "Edit B-Roll details, camera, audio & references"}
                    </summary>
                    <div className="scene-controls">
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={busy}
                        onClick={() => updateClip(activeClip.id, { locked: !activeClip.locked })}
                      >
                        {activeClip.locked ? <Unlock size={14} /> : <Lock size={14} />}{" "}
                        {activeClip.locked ? t.unlockBtn : t.lockBtn}
                      </button>
                      {confirmDeleteId === activeClip.id ? (
                        <div className="broll-delete-confirm" role="alertdialog" aria-label={uiLang === "my" ? "B-Roll ဖျက်ရန် အတည်ပြုချက်" : "Confirm B-Roll deletion"}>
                          <span>{uiLang === "my" ? `${bRollCode(activeClip)} ကို ဖျက်မှာသေချာလား?` : `Delete ${bRollCode(activeClip)}?`}</span>
                          <button
                            type="button"
                            className="danger-button"
                            disabled={busy}
                            onClick={() => removeClip(activeClip.id)}
                          >
                            {uiLang === "my" ? "အတည်ပြု ဖျက်မယ်" : "Confirm delete"}
                          </button>
                          <button
                            type="button"
                            className="quiet-button"
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            {uiLang === "my" ? "မဖျက်တော့ပါ" : "Cancel"}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="quiet-button"
                          disabled={busy || activeClip.locked}
                          onClick={() => setConfirmDeleteId(activeClip.id)}
                        >
                          <Trash2 size={14} /> {t.deleteBtn}
                        </button>
                      )}
                    </div>
                    <fieldset className="scene-content scene-fieldset" disabled={busy || activeClip.locked}>
                      <div className="form-grid four-columns">
                        <label className="field">
                          <span className="field-label">{t.targetSceneLabel}</span>
                          <select
                            className="input"
                            value={activeClip.targetSceneNumber ?? ""}
                            onChange={(event) =>
                              updateClip(activeClip.id, {
                                targetSceneNumber: event.target.value ? Number(event.target.value) : null,
                              })
                            }
                          >
                            <option value="">{t.generalSceneOption}</option>
                            {board.scenes.map((scene) => (
                              <option key={scene.id} value={scene.sceneNumber}>
                                Scene {scene.sceneNumber} · {scene.title}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="field">
                          <span className="field-label">{t.categoryLabel}</span>
                          <select
                            className="input"
                            value={activeClip.category}
                            onChange={(event) =>
                              updateClip(activeClip.id, { category: event.target.value as BRollCategory })
                            }
                          >
                            {CATEGORIES.map((category) => (
                              <option key={category} value={category}>
                                {bRollCategoryLabel(category, uiLang)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="field">
                          <span className="field-label">{t.durationLabel}</span>
                          <input
                            className="input"
                            type="number"
                            min={1}
                            max={60}
                            value={activeClip.durationSeconds}
                            onChange={(event) =>
                              updateClip(activeClip.id, {
                                durationSeconds: Math.max(1, Math.min(60, Math.round(Number(event.target.value)) || 4)),
                              })
                            }
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">{t.prepModeLabel}</span>
                          <select
                            className="input"
                            value={activeClip.preparationMode || "text-to-video"}
                            onChange={(event) =>
                              updateClip(activeClip.id, {
                                preparationMode: event.target.value as BRollClip["preparationMode"],
                              })
                            }
                          >
                            <option value="text-to-video">{t.prepText}</option>
                            <option value="image-to-video">{t.prepImage}</option>
                          </select>
                        </label>
                      </div>

                      <div className="form-grid two-columns">
                        <label className="field">
                          <span className="field-label">{t.purposeLabel}</span>
                          <input
                            className="input"
                            value={activeClip.purpose}
                            onChange={(event) => updateClip(activeClip.id, { purpose: event.target.value })}
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">{t.openingFrameLabel}</span>
                          <input
                            className="input"
                            value={activeClip.openingFrame}
                            onChange={(event) => updateClip(activeClip.id, { openingFrame: event.target.value })}
                          />
                        </label>
                      </div>

                      <div className="form-grid four-columns">
                        <label className="field">
                          <span className="field-label">{t.shotSizeLabel}</span>
                          <input
                            className="input"
                            value={activeClip.shotSize}
                            onChange={(event) => updateClip(activeClip.id, { shotSize: event.target.value })}
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">{t.cameraLabel}</span>
                          <input
                            className="input"
                            value={activeClip.cameraMovement}
                            onChange={(event) => updateClip(activeClip.id, { cameraMovement: event.target.value })}
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">{t.lightingLabel}</span>
                          <input
                            className="input"
                            value={activeClip.lighting}
                            onChange={(event) => updateClip(activeClip.id, { lighting: event.target.value })}
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">{t.moodLabel}</span>
                          <input
                            className="input"
                            value={activeClip.mood}
                            onChange={(event) => updateClip(activeClip.id, { mood: event.target.value })}
                          />
                        </label>
                      </div>

                      <div className="form-grid two-columns">
                        <label className="field">
                          <span className="field-label">{t.sfxLabel}</span>
                          <input
                            className="input"
                            value={activeClip.sfx}
                            onChange={(event) => updateClip(activeClip.id, { sfx: event.target.value })}
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">{t.negativePromptLabel}</span>
                          <input
                            className="input"
                            value={activeClip.negativePrompt}
                            onChange={(event) => updateClip(activeClip.id, { negativePrompt: event.target.value })}
                          />
                        </label>
                      </div>

                      {Boolean(board.referencePlan?.length) && (
                        <div className="field">
                          <span className="field-label">{t.refsLabel}</span>
                          <div className="ref-check-grid">
                            {board.referencePlan!.map((ref) => (
                              <label className="ref-check-item" key={ref.id}>
                                <input
                                  type="checkbox"
                                  checked={activeClip.referenceIds.includes(ref.id)}
                                  onChange={(event) => toggleReference(activeClip, ref.id, event.target.checked)}
                                />
                                <span>{ref.title} ({ref.kind})</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      )}
                    </fieldset>
                  </details>
                </article>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
