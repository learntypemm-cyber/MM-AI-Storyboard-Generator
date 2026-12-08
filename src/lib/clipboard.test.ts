// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { copyToClipboard, subscribeCopyToast } from "./clipboard";

describe("clipboard & floating copy toast", () => {
  it("notifies toast subscribers when copying succeeds via navigator.clipboard", async () => {
    const received: string[] = [];
    const unsubscribe = subscribeCopyToast((payload) => {
      received.push(payload.message);
    });
    const writeSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: writeSpy },
    });

    const ok = await copyToClipboard("Prompt text", "Scene 02 Video Prompt Copy ယူပြီးပါပြီ ✓");
    unsubscribe();

    expect(ok).toBe(true);
    expect(writeSpy).toHaveBeenCalledWith("Prompt text");
    expect(received).toEqual(["Scene 02 Video Prompt Copy ယူပြီးပါပြီ ✓"]);
  });

  it("does not notify subscribers when clipboard copy fails", async () => {
    const received: string[] = [];
    const unsubscribe = subscribeCopyToast((payload) => {
      received.push(payload.message);
    });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error("blocked")) },
    });
    const origExec = (document as unknown as { execCommand?: unknown }).execCommand;
    (document as unknown as { execCommand: () => boolean }).execCommand = () => false;

    const ok = await copyToClipboard("Prompt text", "Should not fire");
    unsubscribe();
    (document as unknown as { execCommand?: unknown }).execCommand = origExec;

    expect(ok).toBe(false);
    expect(received).toEqual([]);
  });
});
