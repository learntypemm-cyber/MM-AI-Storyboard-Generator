export type CopyToastPayload = {
  id: number;
  message: string;
};

type CopyToastListener = (payload: CopyToastPayload) => void;

const listeners = new Set<CopyToastListener>();
let nextToastId = 1;

export function subscribeCopyToast(listener: CopyToastListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyCopyToast(message: string): void {
  const clean = message.trim();
  if (!clean) return;
  const payload: CopyToastPayload = { id: nextToastId++, message: clean };
  for (const listener of listeners) {
    listener(payload);
  }
}

/**
 * Copies text to the system clipboard using navigator.clipboard when permitted,
 * falling back to a temporary off-screen textarea + execCommand("copy") for
 * iframe/preview contexts where the async Clipboard API is restricted.
 * Optionally emits a floating copy toast notification on success.
 */
export async function copyToClipboard(text: string, toastMessage?: string): Promise<boolean> {
  let copiedOk = false;

  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      copiedOk = true;
    } catch {
      // Fall through to execCommand fallback below.
    }
  }

  if (!copiedOk && typeof document !== "undefined" && document.body) {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.left = "-9999px";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    try {
      textarea.focus({ preventScroll: true });
      textarea.select();
      textarea.setSelectionRange(0, textarea.value.length);
      copiedOk = document.execCommand("copy");
    } catch {
      copiedOk = false;
    } finally {
      document.body.removeChild(textarea);
    }
  }

  if (copiedOk && toastMessage?.trim()) {
    notifyCopyToast(toastMessage);
  }

  return copiedOk;
}
