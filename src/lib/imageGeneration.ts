import type { ReferenceImage, VideoForm } from "../types";
import { parseApiJson } from "./gemini";

export const IMAGE_MODEL = "gemini-nano-banana-2.1";
const MAX_REFERENCES = 4;

export async function generateImage(
  prompt: string,
  aspectRatio: VideoForm["aspectRatio"],
  references: ReferenceImage[],
): Promise<{ data: string; mimeType: string }> {
  if (references.length > MAX_REFERENCES) {
    throw new Error("Choose at most four reference images. Remove extra references before generating.");
  }
  const cleanReferences = references
    .slice(0, MAX_REFERENCES)
    .filter((image) => image.data && image.mimeType.startsWith("image/"))
    .map(({ mimeType, data }) => ({ mimeType, data }));

  const response = await fetch("/api/gemini/generate-image", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt, aspectRatio, references: cleanReferences }),
  });

  const payload = await parseApiJson<{
    data?: string;
    mimeType?: string;
    error?: string;
  }>(response);

  if (!response.ok) {
    throw new Error(payload.error || ("Gemini image generation failed (" + response.status + ")."));
  }
  if (!payload.data) {
    throw new Error("Gemini returned no image. Try a shorter prompt or a simpler reference image.");
  }
  return { data: payload.data, mimeType: payload.mimeType || "image/png" };
}
