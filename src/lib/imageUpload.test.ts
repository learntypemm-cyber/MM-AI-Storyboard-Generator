// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { computeResizedDimensions, MAX_IMAGE_UPLOAD_BYTES, prepareReferenceImage } from "./imageUpload";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("imageUpload", () => {
  it("computes resized dimensions without upscaling small images", () => {
    expect(computeResizedDimensions(4000, 3000, 1280)).toEqual({ width: 1280, height: 960 });
    expect(computeResizedDimensions(2000, 4000, 1280)).toEqual({ width: 640, height: 1280 });
    expect(computeResizedDimensions(800, 600, 1280)).toEqual({ width: 800, height: 600 });
    expect(() => computeResizedDimensions(0, 500)).toThrow("invalid dimensions");
  });

  it("rejects non-image files, SVG files, and files over 10 MB", async () => {
    const pdf = new File(["pdf"], "brief.pdf", { type: "application/pdf" });
    await expect(prepareReferenceImage(pdf)).rejects.toThrow("not an image file");

    const svg = new File(["<svg></svg>"], "icon.svg", { type: "image/svg+xml" });
    await expect(prepareReferenceImage(svg)).rejects.toThrow("SVG");

    const huge = new File([new Uint8Array(MAX_IMAGE_UPLOAD_BYTES + 1)], "raw-camera.png", { type: "image/png" });
    await expect(prepareReferenceImage(huge)).rejects.toThrow("larger than 10 MB");
  });

  it("resizes large images locally onto a canvas and exports JPEG base64", async () => {
    const drawImage = vi.fn();
    const fillRect = vi.fn();
    const mockCtx = { fillStyle: "", fillRect, drawImage } as unknown as CanvasRenderingContext2D;
    const origCreate = document.createElement.bind(document);
    let createdCanvas: HTMLCanvasElement | null = null;
    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      const el = origCreate(tag);
      if (tag === "canvas") {
        createdCanvas = el as HTMLCanvasElement;
        vi.spyOn(createdCanvas, "getContext").mockReturnValue(mockCtx);
        vi.spyOn(createdCanvas, "toDataURL").mockReturnValue("data:image/jpeg;base64,cmVzaXplZA==");
      }
      return el;
    });

    const OriginalImage = globalThis.Image;
    class MockImage {
      naturalWidth = 3840;
      naturalHeight = 2160;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal("Image", MockImage);
    try {
      const file = new File([new Uint8Array([1, 2, 3])], "hero-photo.png", { type: "image/png" });
      const result = await prepareReferenceImage(file);
      expect(result).toEqual({
        name: "hero-photo.png",
        mimeType: "image/jpeg",
        data: "cmVzaXplZA==",
        previewUrl: "data:image/jpeg;base64,cmVzaXplZA==",
      });
      expect(createdCanvas!.width).toBe(1280);
      expect(createdCanvas!.height).toBe(720);
      expect(drawImage).toHaveBeenCalledWith(expect.any(MockImage), 0, 0, 1280, 720);
    } finally {
      vi.stubGlobal("Image", OriginalImage);
    }
  });
});
