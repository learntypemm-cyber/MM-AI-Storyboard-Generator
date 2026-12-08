import { screenplayWorkflowSchema } from "./screenplayWorkflow";
import { promptLanguageSchema as promptLanguage, storyboardSchema as board } from "./storyboardSchema";
import JSZip from "jszip";
import { z } from "zod";
import type { ImageAsset, ProductionPreset, ReferenceImage, SavedProject, SavedStylePreset } from "../types";

const text = z.string().max(100_000);
const id = z.string().min(1).max(200);
const image = z.object({ name: text, mimeType: z.string().regex(/^image\/[a-z0-9.+-]+$/i), data: z.string().max(30_000_000).regex(/^[A-Za-z0-9+/]*={0,2}$/) });
export const presetSettingsSchema = z.object({
  goal: text, platform: z.enum(["TikTok", "Facebook Reels", "Facebook Video", "YouTube Shorts", "YouTube"]), targetDuration: z.number().positive().max(7200),
  language: z.enum(["Burmese", "English", "Burmese + English"]), promptMode: z.enum(["bilingual", "english"]).optional(), audience: text,
  visualStyle: z.enum(["Realistic tutorial", "Cinematic live action", "3D animation", "2D motion graphics", "Presenter-led", "Fast-paced social video"]),
  visualSubStyle: text.optional(),
  customVisualStyle: text.optional(),
  lockedVisualBible: text.optional(),
  aspectRatio: z.preprocess((value) => (value === "1:1" ? "9:16" : value), z.enum(["9:16", "16:9"])), flowModel: z.enum(["Veo 3.1 Fast", "Veo 3.1 Lite", "Veo 3.1 Quality", "Gemini Omni Flash 1.1"]),
  generationMode: z.enum(["Text to Video", "First Frame", "First and Last Frame", "References to Video", "Video Edit", "Extend"]),
  clipDuration: z.number().positive().max(600), audioPolicy: text, textPolicy: text, referenceNotes: text,
});
export const presetSchema = z.object({ id, name: z.string().min(1).max(100), settings: presetSettingsSchema });
export const savedStyleSchema = z.object({
  id,
  name: z.string().min(1).max(100),
  createdAt: text,
  visualStyle: presetSettingsSchema.shape.visualStyle,
  visualSubStyle: text.optional(),
  customVisualStyle: text.optional(),
  lockedVisualBible: text.optional(),
  aspectRatio: z.enum(["9:16", "16:9"]).optional(),
  flowModel: presetSettingsSchema.shape.flowModel.optional(),
  generationMode: presetSettingsSchema.shape.generationMode.optional(),
});
const conceptSchema = z.object({ id, title: text, style: text, hook: text, summary: text, visualDirection: text, whyItWorks: text, storyArc: z.array(text), estimatedDuration: z.number().positive() });
const projectSchema = z.object({
  screenplay: screenplayWorkflowSchema.optional(),
  id, title: text, savedAt: text, form: presetSettingsSchema.extend({ topic: text }),
  concepts: z.array(conceptSchema).max(20),
  selectedConceptId: text, storyboard: board.nullable(),
  history: z.array(z.object({ id, label: text, createdAt: text, storyboard: board, concept: conceptSchema.optional(), form: presetSettingsSchema.extend({ topic: text }).optional(), screenplay: screenplayWorkflowSchema.optional() })).max(30).optional(),
});
const assetSchema = z.object({
  handle: z.string().regex(/^@[A-Z][A-Za-z0-9]*$/).optional(),
  id, kind: z.enum(["character", "background", "prop", "scene"]), title: text, prompt: text, promptMy: text.optional(), promptEn: text.optional(), mimeType: image.shape.mimeType,
  data: image.shape.data, createdAt: text, useAsReference: z.boolean(), projectId: id.optional(), sceneId: id.optional(), sceneNumber: z.number().int().positive().optional(),
});
const archiveSchema = z.object({ format: z.literal("mm-storyboard"), version: z.literal(1), project: projectSchema, references: z.array(image).max(4), assets: z.array(assetSchema).max(500), presets: z.array(presetSchema).max(50), savedStyles: z.array(savedStyleSchema).max(100).optional() });
export type ProjectArchive = { format: "mm-storyboard"; version: 1; project: SavedProject; references: ReferenceImage[]; assets: ImageAsset[]; presets: ProductionPreset[]; savedStyles?: SavedStylePreset[] };

export async function createArchive(value: ProjectArchive): Promise<Blob> {
  const clean = archiveSchema.parse(value); // Strips unknown properties, including accidental credentials.
  const zip = new JSZip();
  zip.file("project.json", JSON.stringify(clean));
  zip.file("README.txt", "Restore this ZIP using Import ZIP in MM Storyboard. Includes project, versions, reference images, assets and presets. API keys and ComfyUI settings are excluded.\nImages are embedded in project.json for portable restoration.");
  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}
export async function readArchive(file: File): Promise<ProjectArchive> {
  if (file.size > 200 * 1024 * 1024) throw new Error("Choose a backup smaller than 200 MB.");
  const zip = await JSZip.loadAsync(file);
  const entry = zip.file("project.json");
  if (!entry) throw new Error("This ZIP is missing project.json.");
  // Check the declared uncompressed size before inflating a potentially huge archive.
  const size = (entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize;
  if (typeof size !== "number" || size > 250 * 1024 * 1024) throw new Error("Backup contents exceed the 250 MB restore limit.");
  const value = archiveSchema.safeParse(JSON.parse(await entry.async("string")));
  if (!value.success) throw new Error("Invalid or unsupported storyboard backup. No project data was changed.");
  const result = value.data;
  const binaryAssetIds = new Set(result.assets.map((asset) => asset.id));
  if (binaryAssetIds.size !== result.assets.length) throw new Error("Backup contains duplicate asset IDs.");
  const inventoryRefs = result.project.screenplay?.inventory?.references || [];
  const inventoryRefIds = new Set(inventoryRefs.map((ref) => ref.id));
  if (inventoryRefIds.size !== inventoryRefs.length) throw new Error("Backup contains duplicate reference IDs.");
  for (const board of [result.project.storyboard, ...(result.project.history || []).map((version) => version.storyboard)]) {
    if (!board) continue;
    if (new Set(board.scenes.map((scene) => scene.id)).size !== board.scenes.length) throw new Error("Backup contains duplicate scene IDs.");
    const planRefs = board.referencePlan || [];
    const planRefIds = new Set(planRefs.map((ref) => ref.id));
    if (planRefIds.size !== planRefs.length) throw new Error("Backup contains duplicate reference plan IDs.");
    const isKnownReference = (assetId: string) =>
      binaryAssetIds.has(assetId) || planRefIds.has(assetId) || inventoryRefIds.has(assetId);
    if (board.scenes.some((scene) => scene.assetIds?.some((assetId) => !isKnownReference(assetId)))) {
      throw new Error("Backup is missing a linked reference asset.");
    }
  }
  return { ...result, references: result.references.map((ref) => ({ ...ref, previewUrl: `data:${ref.mimeType};base64,${ref.data}` })) };
}

export { board as storyboardSchema };
