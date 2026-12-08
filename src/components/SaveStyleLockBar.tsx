import { useState } from "react";
import { Bookmark, Check, Lock } from "lucide-react";
import type { UiLanguage } from "../lib/i18n";

type Props = {
  defaultName: string;
  visualBibleToLock: string;
  uiLang: UiLanguage;
  disabled?: boolean;
  onSaveStyleWithLock: (name: string, lockedVisualBible: string) => boolean;
};

export default function SaveStyleLockBar({
  defaultName,
  visualBibleToLock,
  uiLang,
  disabled = false,
  onSaveStyleWithLock,
}: Props) {
  const my = uiLang === "my";
  const [open, setOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [justSavedName, setJustSavedName] = useState("");

  const handleSave = () => {
    if (disabled) return;
    const cleanName = (nameDraft.trim() || defaultName.trim() || (my ? "My Channel Style" : "My Channel Style")).slice(0, 80);
    if (!cleanName) return;
    const ok = onSaveStyleWithLock(cleanName, visualBibleToLock);
    if (ok) {
      setJustSavedName(cleanName);
      setOpen(false);
      setNameDraft("");
    }
  };

  if (open) {
    return (
      <div className="style-lock-popover">
        <label className="field">
          <span className="field-label">
            <Lock size={12} />{" "}
            {my
              ? "ဒီ Video ရဲ့ Visual Bible / အရောင်ပုံစံကို Channel Style အဖြစ် သိမ်းမည်"
              : "Save this video's style & Visual Bible as a reusable Channel Style"}
          </span>
          <div className="style-lock-popover-row">
            <input
              className="input"
              aria-label={my ? "Channel Style နာမည်" : "Channel style name"}
              maxLength={80}
              disabled={disabled}
              value={nameDraft}
              onChange={(event) => setNameDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  handleSave();
                }
              }}
              placeholder={defaultName || (my ? "ဥပမာ — My Explainer Channel" : "e.g. My Explainer Channel")}
            />
            <button type="button" className="primary-button small-primary" disabled={disabled} onClick={handleSave}>
              <Check size={13} /> {my ? "Style Lock သိမ်းမယ်" : "Save Style Lock"}
            </button>
            <button type="button" className="quiet-button" onClick={() => setOpen(false)}>
              {my ? "ပိတ်မယ်" : "Cancel"}
            </button>
          </div>
        </label>
      </div>
    );
  }

  return (
    <div className="style-lock-trigger-row">
      <button
        type="button"
        className="secondary-button"
        disabled={disabled || !visualBibleToLock.trim()}
        onClick={() => {
          setNameDraft(defaultName.slice(0, 80));
          setOpen(true);
        }}
        title={
          my
            ? "နောက် Video တွေမှာလည်း ဒီပုံစံ၊ အရောင်နဲ့ အလင်းအမှောင်အတိုင်း ထွက်အောင် My Styles ထဲ သိမ်းထားမယ်"
            : "Save this video's style & Visual Bible DNA so future videos match this exact look"
        }
      >
        {justSavedName ? <Check size={14} /> : <Bookmark size={14} />}
        <span>
          {justSavedName
            ? (my ? `"${justSavedName}" သိမ်းပြီး` : `Saved "${justSavedName}"`)
            : (my ? "ဒီပုံစံကို My Style အဖြစ်သိမ်းမယ်" : "Save as My Style")}
        </span>
      </button>
    </div>
  );
}
