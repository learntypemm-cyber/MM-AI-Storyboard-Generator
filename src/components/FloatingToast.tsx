import { useEffect, useState } from "react";
import { CheckCircle2, X } from "lucide-react";
import { subscribeCopyToast, type CopyToastPayload } from "../lib/clipboard";
import type { UiLanguage } from "../lib/i18n";

type Props = {
  uiLang?: UiLanguage;
};

export default function FloatingToast({ uiLang = "my" }: Props) {
  const [toast, setToast] = useState<CopyToastPayload | null>(null);

  useEffect(() => {
    return subscribeCopyToast((payload) => {
      setToast(payload);
    });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      setToast((current) => (current?.id === toast.id ? null : current));
    }, 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  if (!toast) return null;

  return (
    <div className="floating-copy-toast-wrap" aria-live="polite" aria-atomic="true">
      <div className="floating-copy-toast" role="status">
        <CheckCircle2 size={16} className="floating-copy-toast-icon" aria-hidden="true" />
        <span className="floating-copy-toast-text">{toast.message}</span>
        <button
          type="button"
          className="floating-copy-toast-close"
          onClick={() => setToast(null)}
          aria-label={uiLang === "my" ? "အသိပေးချက်ပိတ်ရန်" : "Dismiss notification"}
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
}
