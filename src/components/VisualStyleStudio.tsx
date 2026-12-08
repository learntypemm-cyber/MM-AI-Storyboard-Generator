import { useState } from "react";
import { Bookmark, Check, Lock, Sparkles, Trash2, Unlock } from "lucide-react";
import type { SavedStylePreset, VideoForm, VisualStyle } from "../types";
import type { UiLanguage } from "../lib/i18n";
import { getSubStylesFor } from "../lib/visualStyles";

type Props = {
  form: VideoForm;
  savedStyles: SavedStylePreset[];
  uiLang: UiLanguage;
  disabled?: boolean;
  styleNames: Record<string, string>;
  styleHints: Record<string, string>;
  mainStyles: readonly VisualStyle[];
  onSelectMainStyle: (style: VisualStyle) => void;
  onSelectSubStyle: (subStyleId: string | undefined) => void;
  onChangeCustomStyle: (value: string) => void;
  onClearStyleLock: () => void;
  onSaveStyle: (name: string) => boolean;
  onApplySavedStyle: (preset: SavedStylePreset) => void;
  onDeleteSavedStyle: (id: string) => void;
};

export default function VisualStyleStudio({
  form,
  savedStyles,
  uiLang,
  disabled = false,
  styleNames,
  styleHints,
  mainStyles,
  onSelectMainStyle,
  onSelectSubStyle,
  onChangeCustomStyle,
  onClearStyleLock,
  onSaveStyle,
  onApplySavedStyle,
  onDeleteSavedStyle,
}: Props) {
  const my = uiLang === "my";
  const [savingOpen, setSavingOpen] = useState(false);
  const [styleNameDraft, setStyleNameDraft] = useState("");
  const subStyles = getSubStylesFor(form.visualStyle);
  const activeSub = subStyles.find((item) => item.id === form.visualSubStyle);
  const isCustomMode = form.visualSubStyle === "custom";
  const hasLockedBible = Boolean(form.lockedVisualBible?.trim());

  const handleSaveSubmit = () => {
    if (disabled) return;
    const defaultSuggestion =
      (form.customVisualStyle || "").trim().slice(0, 50)
      || (activeSub ? (my ? activeSub.labelMy : activeSub.labelEn) : styleNames[form.visualStyle] || form.visualStyle);
    const chosenName = (styleNameDraft.trim() || defaultSuggestion).slice(0, 80);
    if (!chosenName) return;
    const saved = onSaveStyle(chosenName);
    if (saved) {
      setStyleNameDraft("");
      setSavingOpen(false);
    }
  };

  return (
    <div className="visual-style-studio">
      {savedStyles.length > 0 && (
        <div className="saved-styles-strip" aria-label={my ? "သိမ်းထားသော ကိုယ်ပိုင်စတိုင်များ" : "My saved styles"}>
          <div className="saved-styles-head">
            <span className="saved-styles-heading">
              <Bookmark size={13} />
              {my ? "သိမ်းထားသော Channel စတိုင်များ (My Saved Styles)" : "My Saved Styles"}
            </span>
            <small className="saved-styles-meta">
              {my
                ? "တစ်ချက်နှိပ်ရွေးရုံဖြင့် စတိုင်နှင့် အရောင်/အလင်း DNA တစ်သမတ်တည်း ပြန်သုံးနိုင်သည်"
                : "1-click reuse to keep visuals consistent across videos"}
            </small>
          </div>
          <div className="saved-styles-grid">
            {savedStyles.map((preset) => {
              const isMatched =
                preset.visualStyle === form.visualStyle
                && (preset.visualSubStyle || undefined) === (form.visualSubStyle || undefined)
                && (preset.customVisualStyle || "") === (form.customVisualStyle || "")
                && (preset.lockedVisualBible || "") === (form.lockedVisualBible || "");
              const presetSub = getSubStylesFor(preset.visualStyle).find((item) => item.id === preset.visualSubStyle);
              const metaLabel = [
                styleNames[preset.visualStyle] ?? preset.visualStyle,
                presetSub ? (my ? presetSub.labelMy : presetSub.labelEn) : preset.customVisualStyle ? (my ? "ကိုယ်ပိုင်စတိုင်" : "Custom") : null,
                preset.lockedVisualBible ? (my ? "Style DNA Lock ပါဝင်သည်" : "Style DNA locked") : null,
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <div key={preset.id} className={isMatched ? "saved-style-item chosen" : "saved-style-item"}>
                  <button
                    type="button"
                    className="saved-style-apply"
                    disabled={disabled}
                    aria-pressed={isMatched}
                    onClick={() => onApplySavedStyle(preset)}
                  >
                    <strong>{preset.name}</strong>
                    <span>{metaLabel}</span>
                  </button>
                  <button
                    type="button"
                    className="saved-style-delete"
                    disabled={disabled}
                    aria-label={my ? `သိမ်းထားသောစတိုင် '${preset.name}' ကို ဖျက်မယ်` : `Delete saved style '${preset.name}'`}
                    onClick={() => onDeleteSavedStyle(preset.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="style-grid" role="group" aria-label={my ? "အဓိက ရုပ်ပုံစတိုင်များ" : "Main visual styles"}>
        {mainStyles.map((style) => {
          const chosen = form.visualStyle === style;
          return (
            <button
              type="button"
              key={style}
              disabled={disabled}
              aria-pressed={chosen}
              className={chosen ? "style-option chosen" : "style-option"}
              onClick={() => onSelectMainStyle(style)}
            >
              <span className="style-option-title">{styleNames[style] ?? style}</span>
              <small className="style-option-hint">{styleHints[style]}</small>
              {chosen && (
                <span className="selected-check" aria-hidden="true">
                  <Check size={11} />
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="substyle-panel">
        <div className="substyle-head">
          <div className="substyle-title-group">
            <strong>
              {my
                ? `${styleNames[form.visualStyle] ?? form.visualStyle} — စတိုင်ခွဲရွေးရန်`
                : `Sub-style for ${styleNames[form.visualStyle] ?? form.visualStyle}`}
            </strong>
            <small>
              {my
                ? "ပိုတိကျတဲ့ အရောင်၊ အလင်းနဲ့ Texture ထွက်စေရန် စတိုင်ခွဲတစ်ခု ထပ်ရွေးပါ (သို့) ကိုယ်ပိုင်စတိုင် ရေးထည့်ပါ"
                : "Pick a specific look or enter your own custom style below"}
            </small>
          </div>
          {!savingOpen && (
            <button
              type="button"
              className="secondary-button substyle-save-trigger"
              disabled={disabled}
              onClick={() => {
                setStyleNameDraft("");
                setSavingOpen(true);
              }}
            >
              <Bookmark size={13} />
              <span>{my ? "My Styles ထဲ သိမ်းမယ်" : "Save to My Styles"}</span>
            </button>
          )}
        </div>

        <div className="substyle-grid" role="group" aria-label={my ? "စတိုင်ခွဲများ" : "Sub-styles"}>
          {subStyles.map((sub) => {
            const chosen = form.visualSubStyle === sub.id;
            return (
              <button
                type="button"
                key={sub.id}
                disabled={disabled}
                aria-pressed={chosen}
                className={chosen ? "substyle-option chosen" : "substyle-option"}
                onClick={() => onSelectSubStyle(chosen ? undefined : sub.id)}
              >
                <span className="substyle-option-title">{my ? sub.labelMy : sub.labelEn}</span>
                <small className="substyle-option-hint">{my ? sub.hintMy : sub.hintEn}</small>
                {chosen && (
                  <span className="substyle-check" aria-hidden="true">
                    <Check size={11} />
                  </span>
                )}
              </button>
            );
          })}
          <button
            type="button"
            disabled={disabled}
            aria-pressed={isCustomMode}
            className={isCustomMode ? "substyle-option chosen" : "substyle-option"}
            onClick={() => onSelectSubStyle(isCustomMode ? undefined : "custom")}
          >
            <span className="substyle-option-title">
              <Sparkles size={12} /> {my ? "ကိုယ်ပိုင်စတိုင် (Custom)" : "Custom style"}
            </span>
            <small className="substyle-option-hint">
              {my ? "Reference notes နဲ့ခွဲပြီး ကိုယ်လိုချင်တဲ့စတိုင် သီးသန့်ရေးမယ်" : "Write your own look separately from Reference notes"}
            </small>
            {isCustomMode && (
              <span className="substyle-check" aria-hidden="true">
                <Check size={11} />
              </span>
            )}
          </button>
        </div>

        <div className="custom-style-row">
          <label className="field custom-style-field">
            <span className="field-label">
              {my
                ? "ကိုယ်ပိုင်စတိုင် နာမည် / Visual Look (Reference notes နှင့် သီးခြားခွဲထားသည်)"
                : "Custom sub-style & look notes (kept separate from Reference notes)"}
            </span>
            <input
              className="input"
              disabled={disabled}
              value={form.customVisualStyle || ""}
              maxLength={300}
              onChange={(event) => onChangeCustomStyle(event.target.value)}
              placeholder={
                my
                  ? "ဥပမာ — Warm retro 2D anime, pastel sunset tones, soft paper grain, clean dark outlines"
                  : "e.g. Warm retro 2D anime, pastel sunset tones, soft paper grain, crisp outlines"
              }
            />
          </label>
        </div>

        {hasLockedBible && (
          <div className="style-lock-banner" role="status">
            <div className="style-lock-copy">
              <Lock size={14} />
              <div>
                <strong>{my ? "Channel Style DNA Lock ဖွင့်ထားပါသည်" : "Channel Style DNA Lock active"}</strong>
                <p>{form.lockedVisualBible}</p>
              </div>
            </div>
            <button
              type="button"
              className="quiet-button"
              disabled={disabled}
              onClick={onClearStyleLock}
            >
              <Unlock size={13} />
              <span>{my ? "Lock ဖြုတ်မယ်" : "Clear lock"}</span>
            </button>
          </div>
        )}

        {savingOpen && (
          <div className="style-save-inline">
            <input
              className="input"
              aria-label={my ? "သိမ်းမည့် စတိုင်နာမည်" : "Saved style name"}
              maxLength={80}
              disabled={disabled}
              value={styleNameDraft}
              onChange={(event) => setStyleNameDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  handleSaveSubmit();
                }
              }}
              placeholder={
                my
                  ? "စတိုင်နာမည်ပေးပါ (ဥပမာ — My Tech 2D Channel)"
                  : "Name this style (e.g. My Tech 2D Channel)"
              }
            />
            <button type="button" className="primary-button small-primary" disabled={disabled} onClick={handleSaveSubmit}>
              {my ? "သိမ်းမယ်" : "Save Style"}
            </button>
            <button type="button" className="quiet-button" onClick={() => setSavingOpen(false)}>
              {my ? "မသိမ်းတော့ဘူး" : "Cancel"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
