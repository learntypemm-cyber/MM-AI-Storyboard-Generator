import type { ReferenceImage } from "../types";

export const MAX_IMAGE_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_IMAGE_DIMENSION = 1280;
export const IMAGE_JPEG_QUALITY = 0.88;

export type PrepareImageOptions = {
  maxBytes?: number;
  maxDimension?: number;
  quality?: number;
};

export function computeResizedDimensions(
  naturalWidth: number,
  naturalHeight: number,
  maxDimension = MAX_IMAGE_DIMENSION,
): { width: number; height: number } {
  if (!Number.isFinite(naturalWidth) || !Number.isFinite(naturalHeight) || naturalWidth <= 0 || naturalHeight <= 0) {
    throw new Error("Image has invalid dimensions.");
  }
  const scale = Math.min(1, maxDimension / naturalWidth, maxDimension / naturalHeight);
  return {
    width: Math.max(1, Math.round(naturalWidth * scale)),
    height: Math.max(1, Math.round(naturalHeight * scale)),
  };
}

export async function prepareReferenceImage(
  file: File,
  options: PrepareImageOptions = {},
): Promise<ReferenceImage> {
  const maxBytes = options.maxBytes ?? MAX_IMAGE_UPLOAD_BYTES;
  const maxDimension = options.maxDimension ?? MAX_IMAGE_DIMENSION;
  const quality = options.quality ?? IMAGE_JPEG_QUALITY;

  if (!file.type.startsWith("image/")) {
    throw new Error(file.name + " is not an image file.");
  }
  if (file.type === "image/svg+xml") {
    throw new Error(file.name + " is an SVG file. Choose a PNG, JPEG, or WebP image.");
  }
  if (file.size > maxBytes) {
    const limitMb = Math.round(maxBytes / (1024 * 1024));
    throw new Error(file.name + " is larger than " + limitMb + " MB. Choose a smaller image.");
  }

  const originalDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === "string"
        ? resolve(reader.result)
        : reject(new Error("Could not read " + file.name + "."));
    reader.onerror = () => reject(new Error("Could not read " + file.name + "."));
    reader.readAsDataURL(file);
  });

  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode " + file.name + "."));
    img.src = originalDataUrl;
  });

  const { width, height } = computeResizedDimensions(
    image.naturalWidth,
    image.naturalHeight,
    maxDimension,
  );
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("This browser could not prepare " + file.name + ".");
  }
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  const previewUrl = canvas.toDataURL("image/jpeg", quality);
  const comma = previewUrl.indexOf(",");
  if (!previewUrl.startsWith("data:image/") || comma < 0) {
    throw new Error("This browser could not encode " + file.name + ".");
  }
  return {
    name: file.name,
    mimeType: "image/jpeg",
    data: previewUrl.slice(comma + 1),
    previewUrl,
  };
}
