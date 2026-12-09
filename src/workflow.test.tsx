import { materializeFullPrompts, fullPromptsReady, scenePromptSource, referencePromptSource } from "./lib/fullPrompts";
import { screenplayChoicesSchema, scriptSource, inventoryRequest, inventorySource, inventoryApproved, pipelineCurrent, bindApprovedBoard, scriptInventorySchema, screenplayWorkflowSchema, screenplayRequest, screenplayRepairRequest, approvedSceneRequest, requiredScreenplaySceneCount, normalizeExistingScreenplay, screenplaySceneCount, screenplayCompletenessIssues, normalizeInventoryReferenceIds } from "./lib/screenplayWorkflow";
import { draftSource, translatedBoard, translationPrompt, validateTranslation } from "./lib/draftTranslation";
import BurmeseDraftEditor from "./components/BurmeseDraftEditor";
import { sceneInstructions, sceneBackground, completePromptText, completePromptTextMyanmar, completePromptTextBilingual, completePromptTextForExport, promptPackageZip, referenceCode, sceneImagePrompt, scenePreparationMode, sceneVideoPrompt } from "./lib/promptPackage";
import { shotSourceSnapshot, validateShotTranslation } from "./lib/multiShot";
// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "fake-indexeddb/auto";
import JSZip from "jszip";
import App from "./App";
import ScreenplayStudio from "./components/ScreenplayStudio";
import ShotBreakdownStudio from "./components/ShotBreakdownStudio";
import ComfyUIStudio from "./components/ComfyUIStudio";

vi.mock("@ffmpeg/ffmpeg", () => ({
  FFmpeg: class {
    on() {}
    async load() {}
    async writeFile() {}
    async exec() { return 0; }
    async readFile() { return new Uint8Array([1, 2, 3, 4]); }
  },
}));
vi.mock("@ffmpeg/util", () => ({
  toBlobURL: async (url: string) => url,
}));
import { prepareAutomaticAssets, validateReferencePlan, flowSceneBundle, referenceImagePrompt, referenceImagePromptMyanmar, referencePromptPack, translateAssetDescriptionBilingual } from "./lib/automaticAssets";
import { DEFAULT_GEMINI_MODEL, generateJson, listGeminiModels, probeGeminiModel } from "./lib/gemini";
import { checkpoint, patchScene, reorderScene, sceneRepairPatch } from "./lib/boardEditing";
import { assetHandle, promptWithReferences, readAssets, sceneReferences, writeAssets } from "./lib/assetStore";
import { createArchive, readArchive } from "./lib/projectArchive";
import { loadReferences, saveReferences } from "./lib/projectMedia";
import type { ImageAsset, Scene, Storyboard, VideoForm, ScreenplayWorkflow } from "./types";

const scene = (id: string, locked = false): Scene => ({ id, locked, sceneNumber: id === "one" ? 1 : 2, title: id, durationSeconds: 8, objective: "Show the product", visualDescription: "A table", shotSize: "Close up", cameraMovement: "Static", lighting: "Daylight", mood: "Warm", action: "Lift cup", flowPrompt: "NO TEXT IN THE IMAGE. Opening frame: a cup. Final frame: a cup raised.", voiceover: "Hello", onscreenText: "", audioNotes: "Quiet", transition: "Cut", referenceAssets: [], negativePrompt: "No text", openingFrame: "A cup", finalFrame: "A cup raised", handoff: "CUT" });
const board = (): Storyboard => ({ projectTitle: "Coffee", logline: "A coffee story", visualBible: "Warm", continuityRules: [], globalNegativePrompt: "No fake UI", productionNotes: [], scenes: [scene("one"), scene("two", true)] });
const form: VideoForm = { topic: "Coffee", goal: "Promote", platform: "TikTok", targetDuration: 16, language: "Burmese", audience: "Coffee fans", visualStyle: "Cinematic live action", aspectRatio: "9:16", flowModel: "Veo 3.1 Fast", generationMode: "Text to Video", clipDuration: 8, audioPolicy: "Quiet", textPolicy: "No text", referenceNotes: "", referenceImages: [] };
const completeRegeneratedFlowPrompt = [
  "NO TEXT IN THE IMAGE.",
  "(00:00-00:04) [Camera shot] Medium close-up at the wooden table. [Action] May reaches for the ceramic cup with a relaxed, deliberate movement, keeping both hands natural and the cup shape stable. [Background] Cafe A / front view. The warm window light, table grain and muted cafe details stay consistent.",
  "(00:04-00:08) [Camera shot] Gentle slow push-in with no jump cut. [Action] May lifts the cup naturally, pauses, and brings it toward her face while keeping the same grip, wardrobe and position. [Background] Cafe A / front view, unchanged.",
  "Opening frame: the cup rests on the table in front of May. Final frame: May holds the cup steadily at chest height. Preserve realistic hand anatomy, stable props, consistent clothing, natural motion, warm daylight and a clean cinematic composition. Audio direction: quiet cafe ambience. SFX: subtle ceramic movement. Background music: soft understated instrumental music. Do not add logos, extra characters, captions, timestamps or production labels."
].join("\n");
const asset: ImageAsset = { id: "character1", kind: "character", title: "May", prompt: "A woman", mimeType: "image/png", data: "aGVsbG8=", createdAt: "2026-10-15", useAsReference: true, projectId: "test-project" };
const concept = { id: "concept", title: "Coffee time", style: "Cinema", hook: "Wake up", summary: "Morning coffee", visualDirection: "Warm", whyItWorks: "Simple", storyArc: ["Wake", "Drink"], estimatedDuration: 16 };

beforeEach(async () => {
  localStorage.clear();
  vi.restoreAllMocks();
  const { saveProjectsToIdb } = await import("./lib/projectLibraryStorage");
  await saveProjectsToIdb([]);
});
afterEach(() => { cleanup(); });

it("allows copying unreviewed shots and shows source changes without spending API calls", async () => {
  const clipboard = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: clipboard } });
  const fetchMock = vi.spyOn(globalThis, "fetch");
  const source = scene("one", true);
  const shot = { id: "shot1", shotNumber: 1, title: "Cup", purpose: "Lift cup", shotSize: "Medium", cameraMovement: "Static", action: "Lift cup", durationSeconds: 8, openingFrame: "Cup on table", finalFrame: "Cup raised", flowPrompt: completeRegeneratedFlowPrompt, referenceAssets: [], negativePrompt: "No text", voiceover: "Hello", audioNotes: "Quiet", sfx: "Cup", backgroundMusic: "None", imageApproved: false };
  render(<ShotBreakdownStudio board={{ ...board(), scenes: [{ ...source, shots: [shot] }] }} form={form} assets={[]} model="" busy={false} onChange={vi.fn()} onBusy={vi.fn()} onError={vi.fn()} onDownloadZip={vi.fn()} onSave={vi.fn()} />);
  expect(screen.getByLabelText("Shots per scene")).toBeTruthy();
  expect((screen.getByRole("button", { name: "Regenerate shot list" }) as HTMLButtonElement).disabled).toBe(false);
  fireEvent.click(screen.getByText(/View \/ edit 1 shot prompts/));
  fireEvent.click(screen.getByText("Cup", { selector: ".shot-card-title" }));
  const copy = screen.getByRole("button", { name: "Copy full shot prompt" }) as HTMLButtonElement;
  expect(copy.disabled).toBe(false);
  fireEvent.click(copy);
  await waitFor(() => expect(clipboard).toHaveBeenCalled());
  expect(clipboard.mock.calls[0][0]).toContain("REVIEW REQUIRED");
  expect(screen.getByText("Source changed · ပြန်စစ်ရန်")).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();
});

describe("scene protection and identity", () => {
  it("accepts only valid creative fields from model repairs", () => {
    const patch = sceneRepairPatch({ title: "New shot", durationSeconds: 6, id: "wrong", locked: false, reviewNotes: "erase feedback", assetIds: ["wrong"], handoff: "CONTINUATION" });
    expect(patch).toEqual({ title: "New shot", durationSeconds: 6, handoff: "CONTINUATION" });
    expect(sceneRepairPatch({ durationSeconds: NaN })).toEqual({});
  });
  it("creates canonical reference handles for Burmese and numeric names", () => {
    for (const title of ["မေ", "123 presenter", "", "May tutor"]) expect(assetHandle({ ...asset, title })).toMatch(/^@[A-Z][A-Za-z0-9]*$/);
  });
  it("preserves locked scenes when edits are attempted", () => {
    expect(patchScene(board(), "two", { title: "Changed" }).scenes[1].title).toBe("two");
    expect(patchScene(board(), "one", { title: "Changed", id: "wrong", sceneNumber: 99 }).scenes[0]).toMatchObject({ id: "one", title: "Changed", sceneNumber: 1 });
  });
  it("reorders by stable scene ID and renumbers without changing reference links", () => {
    const current = board(); current.scenes[0].assetIds = [asset.id];
    const moved = reorderScene(current, "one", 1);
    expect(moved.scenes.map((item) => item.id)).toEqual(["two", "one"]);
    expect(moved.scenes[1]).toMatchObject({ sceneNumber: 2, assetIds: [asset.id] });
    expect(current.scenes[0].sceneNumber).toBe(1);
    expect(reorderScene(current, "one", -1)).toBe(current);
  });
  it("keeps independent snapshots and bounds history", () => {
    const current = board(); let history = checkpoint([], current, "First");
    current.scenes[0].title = "Edited";
    expect(history[0].storyboard.scenes[0].title).toBe("one");
    for (let i = 0; i < 40; i++) history = checkpoint(history, current, String(i));
    expect(history).toHaveLength(30);
  });
  it("uses explicit scene cast, including an intentionally empty set", () => {
    expect(sceneReferences(scene("one"), [asset])).toHaveLength(1);
    expect(sceneReferences({ ...scene("one"), assetIds: [] }, [asset])).toEqual([]);
    expect(promptWithReferences({ ...scene("one"), assetIds: [asset.id] }, [asset])).toContain(assetHandle(asset));
  });
  it("stores references and project-scoped images without confusing reordered scenes", async () => {
    const ref = { name: "May", mimeType: "image/png", data: "aGVsbG8=", previewUrl: "data:image/png;base64,aGVsbG8=" };
    await saveReferences("media-test", [ref]);
    expect(await loadReferences("media-test")).toEqual([ref]);
    expect(await loadReferences("another-project")).toEqual([]);
    await writeAssets([{ ...asset, id: "image", kind: "scene", sceneId: "one" }]);
    expect((await readAssets()).find((item) => item.id === "image")).toMatchObject({ sceneId: "one", projectId: "test-project" });
  });
});

describe("portable archives", () => {
  const value = () => ({ format: "mm-storyboard" as const, version: 1 as const, project: { id: "test-project", title: "Coffee", savedAt: "2026-10-15", form, concepts: [concept], selectedConceptId: concept.id, storyboard: board(), history: checkpoint([], board(), "Original") }, references: [{ name: "May", mimeType: "image/png", data: "aGVsbG8=", previewUrl: "data:image/png;base64,aGVsbG8=" }], assets: [asset], presets: [{ id: "preset", name: "Coffee settings", settings: form }] });
  it("round-trips images, scene locks, history and presets while excluding credentials", async () => {
    const source = { ...value(), apiKey: "SECRET", endpoint: "private-host" };
    const blob = await createArchive(source);
    const result = await readArchive(new File([blob], "backup.zip"));
    expect(result.project.storyboard?.scenes[1].locked).toBe(true);
    expect(result.project.history).toHaveLength(1);
    expect(result.references[0].previewUrl).toContain("base64,aGVsbG8=");
    expect(result.assets[0].data).toBe(asset.data);
    expect(result.presets[0].name).toBe("Coffee settings");
    expect(JSON.stringify(result)).not.toContain("SECRET");
    expect(JSON.stringify(result)).not.toContain("private-host");
  });
  it("restores Burmese drafts and valid English snapshots after archive serialization", async () => {
    const data = value(); const draft = data.project.storyboard;
    draft.promptLanguage = "my";
    draft.englishJson = JSON.stringify(board());
    draft.englishSource = draftSource(draft, form);
    const result = await readArchive(new File([await createArchive(data)], "draft.zip"));
    expect(result.project.storyboard?.promptLanguage).toBe("my");
    expect(translatedBoard(result.project.storyboard!, form)).not.toBeNull();
  });
  it("retains the creative brief and concept with a historical storyboard", async () => {
    const data = value();
    data.project.storyboard.referencePlan = [{ id: "pending", kind: "background", title: "Cafe", prompt: "Warm cafe", sceneIds: ["one"] }];
    data.project.history[0].concept = concept;
    data.project.history[0].form = form;
    const result = await readArchive(new File([await createArchive(data)], "history.zip"));
    expect(result.project.storyboard?.referencePlan?.[0].id).toBe("pending");
    expect(result.project.history?.[0].concept?.id).toBe(concept.id);
    expect(result.project.history?.[0].form?.topic).toBe("Coffee");
  });
  it("rejects a malformed archive before it can replace the project", async () => {
    const zip = new JSZip(); zip.file("project.json", JSON.stringify({ ...value(), version: 9 }));
    await expect(readArchive(new File([await zip.generateAsync({ type: "blob" })], "bad.zip"))).rejects.toThrow("unsupported");
  });
  it("rejects missing linked assets, duplicate reference plan IDs, and duplicate scene IDs", async () => {
    for (const broken of ["missing asset", "duplicate scene", "duplicate ref plan"]) {
      const data = value();
      if (broken === "missing asset") data.project.storyboard.scenes[0].assetIds = ["nonexistent"];
      else if (broken === "duplicate scene") data.project.storyboard.scenes[1].id = "one";
      else data.project.storyboard.referencePlan = [
        { id: "dup-ref", kind: "character", title: "MAY", prompt: "Red jacket", sceneIds: ["one"] },
        { id: "dup-ref", kind: "background", title: "Cafe", prompt: "Warm cafe", sceneIds: ["one"] },
      ];
      const blob = await createArchive(data);
      const expected = broken === "missing asset" ? "missing a linked" : broken === "duplicate scene" ? "duplicate scene" : "duplicate reference plan";
      await expect(readArchive(new File([blob], "bad.zip"))).rejects.toThrow(expected);
    }
  });
  it("restores prompt-only screenplay backups with linked character/background references and no binary assets", async () => {
    const workflow: ScreenplayWorkflow = {
      choices: [{ id: "choice", title: "Coffee", screenplay: "၁။ မေကော်ဖီဆိုင်ထဲဝင်သည်", versions: [] }],
      selectedId: "choice",
    };
    workflow.approvedScript = scriptSource(workflow, form);
    workflow.inventory = {
      source: scriptSource(workflow, form),
      references: [
        { id: "ref-may", kind: "character", title: "MAY", description: "အင်္ကျီအနီဝတ်ထားသောမိန်းကလေး" },
        { id: "ref-cafe", kind: "background", title: "ကော်ဖီဆိုင်", description: "သစ်သားစားပွဲနှင့် နွေးထွေးသောအလင်း" },
      ],
      scenes: [{ id: "one", title: "Coffee", location: "Cafe", action: "Drink", dialogue: "Hello", durationSeconds: 8, referenceIds: ["ref-may", "ref-cafe"] }],
    };
    workflow.approvedInventory = inventorySource(workflow, form);
    const bound = materializeFullPrompts(bindApprovedBoard({ ...board(), scenes: [scene("one")] }, workflow, form), form);
    const english = validateTranslation(structuredClone(bound), bound);
    bound.englishJson = JSON.stringify(english);
    bound.englishSource = draftSource(bound, form);
    const project = { id: "prompt-only-project", title: "Coffee", savedAt: "2026-10-24", form, concepts: [], selectedConceptId: "", storyboard: bound, screenplay: workflow };
    const blob = await createArchive({ format: "mm-storyboard", version: 1, project, references: [], assets: [], presets: [] });
    const restored = await readArchive(new File([blob], "prompt-only.zip"));
    expect(restored.assets).toEqual([]);
    expect(restored.project.storyboard?.scenes[0].assetIds).toEqual(["ref-may", "ref-cafe"]);
    expect(inventoryApproved(restored.project.screenplay!, form)).toBe(true);
    expect(pipelineCurrent(restored.project.screenplay, form, restored.project.storyboard)).toBe(true);
    expect(fullPromptsReady(restored.project.storyboard!, form)).toBe(true);
    expect(translatedBoard(restored.project.storyboard!, form)).not.toBeNull();

    render(<App />);
    await waitFor(() => expect((screen.getByText("New project", { exact: false }).closest("button") as HTMLButtonElement).disabled).toBe(false));
    const fileInput = document.querySelector('input[type="file"][accept=".zip"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [new File([blob], "prompt-only.zip")] } });
    await waitFor(() => expect(screen.getByText(/ZIP restored as a new project/i)).toBeTruthy());
    await waitFor(() => expect(JSON.parse(localStorage.getItem("mm-storyboard-saved-projects") || "[]")).toHaveLength(1));
    const saved = JSON.parse(localStorage.getItem("mm-storyboard-saved-projects") || "[]") as Array<{ id: string; storyboard: Storyboard; screenplay: ScreenplayWorkflow }>;
    expect(inventoryApproved(saved[0].screenplay, form)).toBe(true);
    expect(pipelineCurrent(saved[0].screenplay, form, saved[0].storyboard)).toBe(true);
    expect(fullPromptsReady(saved[0].storyboard, form)).toBe(true);
    expect(translatedBoard(saved[0].storyboard, form)).not.toBeNull();
  });
});

describe("editor workflow", () => {
  async function openEditor() {
    localStorage.setItem("mm-storyboard-current", JSON.stringify({ projectId: "editor-test", form, concepts: [concept], selectedConceptId: concept.id, storyboard: board(), history: [] }));
    render(<App />);
    await waitFor(() => expect(screen.getAllByLabelText("Scene title")).toHaveLength(1));
    await waitFor(() => expect((screen.getByText("New project", { exact: false }).closest("button") as HTMLButtonElement).disabled).toBe(false));
  }
  it("uses one navigation and a focused single-column scene prompt workspace with editable details", async () => {
    await openEditor();
    expect(screen.getByRole("navigation", { name: "Production stages" })).toBeTruthy();
    expect(screen.queryByRole("complementary", { name: "Studio navigation" })).toBeNull();
    expect(screen.queryByRole("complementary", { name: "Scene inspector" })).toBeNull();
    const movement = screen.getByLabelText("Camera movement") as HTMLInputElement;
    fireEvent.change(movement, { target: { value: "Slow dolly to the window" } });
    expect(movement.value).toBe("Slow dolly to the window");
    fireEvent.click(screen.getByRole("button", { name: "Select storyboard scene 2" }));
    expect((screen.getByLabelText("Scene title") as HTMLInputElement).value).toBe("two");
    fireEvent.click(screen.getByRole("button", { name: "Select storyboard scene 1" }));
    expect((screen.getByLabelText("Camera movement") as HTMLInputElement).value).toBe("Slow dolly to the window");
  });
  it("disables locked fields, approves a scene, and keeps feedback with the frame", async () => {
    await openEditor();
    fireEvent.click(screen.getByRole("button", { name: "Select storyboard scene 2" }));
    expect((screen.getByLabelText("Scene title") as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Select storyboard scene 1" }));
    const titles = screen.getAllByLabelText("Scene title") as HTMLInputElement[];
    fireEvent.change(titles[0], { target: { value: "Better hook" } });
    fireEvent.change(screen.getByLabelText("Review status scene 1"), { target: { value: "approved" } });
    expect(titles[0].value).toBe("Better hook"); expect(titles[0].disabled).toBe(true);
    expect(screen.getAllByRole("button", { name: /Locked · unlock/ })).toHaveLength(1);
  });
  it("saves an unsaved draft and its images before starting a clean topic", async () => {
    const ref = { name: "Draft reference", mimeType: "image/png", data: "aGVsbG8=", previewUrl: "data:image/png;base64,aGVsbG8=" };
    await saveReferences("editor-test", [ref]);
    await openEditor();
    fireEvent.change(screen.getAllByLabelText("Scene title")[0], { target: { value: "Unsaved change" } });
    fireEvent.click(screen.getByRole("button", { name: /New project/ }));
    await waitFor(() => expect((screen.getByLabelText(/What video do you want to make/) as HTMLTextAreaElement).value).toBe(""));
    const saved = JSON.parse(localStorage.getItem("mm-storyboard-saved-projects")!)[0];
    expect(saved.storyboard.scenes[0].title).toBe("Unsaved change");
    expect(await loadReferences(saved.id)).toEqual([ref]);
    // Recent projects now live in the Project Library instead of a persistent sidebar.
    fireEvent.click(screen.getByRole("button", { name: "Open library" }));
    fireEvent.click(screen.getByRole("button", { name: /^Coffee/ }));
    await waitFor(() => expect((screen.getAllByLabelText("Scene title")[0] as HTMLInputElement).value).toBe("Unsaved change"));
    expect(JSON.parse(localStorage.getItem("mm-storyboard-current")!).form.referenceNotes).toBe("");
  });
  it("keeps the current draft open when saving before a switch fails", async () => {
    await openEditor();
    const original = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
      if (key === "mm-storyboard-saved-projects") throw new DOMException("Storage full", "QuotaExceededError");
      return original.call(this, key, value);
    });
    fireEvent.click(screen.getByRole("button", { name: /New project/ }));
    await waitFor(() => expect(screen.getByText(/Could not save your draft/)).toBeTruthy());
    expect((screen.getAllByLabelText("Scene title")[0] as HTMLInputElement).value).toBe("one");
    expect(JSON.parse(localStorage.getItem("mm-storyboard-current")!).projectId).toBe("editor-test");
  });
  it("marks an unlocked approved scene as needing review", async () => {
    await openEditor();
    fireEvent.change(screen.getByLabelText("Review status scene 1"), { target: { value: "approved" } });
    fireEvent.click(screen.getAllByRole("button", { name: /Locked · unlock/ })[0]);
    expect((screen.getByLabelText("Review status scene 1") as HTMLSelectElement).value).toBe("review");
  });
  it("restores a version after editing and keeps the replaced board in history", async () => {
    await openEditor();
    // The restore action requires every scene unlocked; V2 shows one scene at a time.
    fireEvent.click(screen.getByRole("button", { name: "Select storyboard scene 2" }));
    fireEvent.click(screen.getByRole("button", { name: /Locked · unlock/ }));
    fireEvent.click(screen.getByRole("button", { name: "Select storyboard scene 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Save version" }));
    const title = screen.getAllByLabelText("Scene title")[0] as HTMLInputElement;
    fireEvent.change(title, { target: { value: "New title" } });
    const versions = screen.getByLabelText("Storyboard version") as HTMLSelectElement;
    const saved = Array.from(versions.options).find((option) => option.text.includes("Saved version"))!;
    fireEvent.change(versions, { target: { value: saved.value } });
    fireEvent.click(screen.getByRole("button", { name: "Restore version" }));
    expect((screen.getAllByLabelText("Scene title")[0] as HTMLInputElement).value).toBe("one");
    expect(Array.from(versions.options).some((option) => option.text.includes("Before restoring"))).toBe(true);
  });
  it("regenerates only selected unlocked prompts and preserves locked content", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input) === "/api/gemini/status") return new Response(JSON.stringify({ configured: true, defaultModel: DEFAULT_GEMINI_MODEL, imageModel: "gemini-nano-banana-2.1" }), { status: 200, headers: { "Content-Type": "application/json" } });
      return new Response(JSON.stringify({ data: { scene: { title: "Repaired", flowPrompt: completeRegeneratedFlowPrompt, sfx: "Quiet ceramic cup movement", backgroundMusic: "Soft understated instrumental music", locked: false, id: "bad-id" } } }), { status: 200 });
    });
    await openEditor();
    fireEvent.click(screen.getByRole("button", { name: "Select unlocked" }));
    fireEvent.click(screen.getByRole("button", { name: "Regenerate selected prompts" }));
    await waitFor(() => expect((screen.getAllByLabelText("Scene title")[0] as HTMLInputElement).value).toBe("Repaired"));
    expect(fetchMock.mock.calls.filter(([url]) => String(url) !== "/api/gemini/status")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Select storyboard scene 2" }));
    expect((screen.getByLabelText("Scene title") as HTMLInputElement).value).toBe("two");
    expect((screen.getByLabelText("Scene title") as HTMLInputElement).disabled).toBe(true);
    expect(JSON.parse(localStorage.getItem("mm-storyboard-current")!).storyboard.scenes[0].id).toBe("one");
  });
  it("generates only missing prompts without rebuilding completed scenes", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input) === "/api/gemini/status") return new Response(JSON.stringify({ configured: true, defaultModel: DEFAULT_GEMINI_MODEL, imageModel: "gemini-nano-banana-2.1" }), { status: 200, headers: { "Content-Type": "application/json" } });
      return new Response(JSON.stringify({ data: { scene: { title: "Completed scene", objective: "Show May lifting the cup", visualDescription: "May sits at a wooden table in a sunlit cafe", shotSize: "Medium close-up", cameraMovement: "Slow push-in", lighting: "Warm daylight", mood: "Calm and welcoming", action: "May lifts a ceramic cup", flowPrompt: completeRegeneratedFlowPrompt, audioNotes: "Quiet cafe ambience", negativePrompt: "No text, logos, flicker or extra hands", openingFrame: "The cup rests on the table", finalFrame: "May holds the cup at chest height", sfx: "Quiet ceramic cup movement", backgroundMusic: "Soft understated instrumental music" } } }), { status: 200 });
    });
    await openEditor();
    fireEvent.click(screen.getByRole("button", { name: "Add scene" }));
    fireEvent.click(screen.getByRole("button", { name: "Generate missing prompts" }));
    await waitFor(() => expect(screen.getByText("1 scene(s) updated; 0 failed. Locked scenes were preserved.")).toBeTruthy());
    expect(fetchMock.mock.calls.filter(([url]) => String(url) !== "/api/gemini/status")).toHaveLength(1);
    expect((screen.getAllByLabelText(/Google Flow prompt/)[0] as HTMLTextAreaElement).value).toBe(scene("one").flowPrompt);
  });
  it("adds a blank scene, moves and deletes it, and applies presets without replacing the topic", async () => {
    await openEditor();
    fireEvent.click(screen.getByRole("button", { name: "Add scene" }));
    expect(screen.getAllByRole("button", { name: /Select storyboard scene/ })).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Select storyboard scene 3" }));
    fireEvent.click(screen.getByRole("button", { name: "Move scene 3 up" }));
    expect((screen.getByLabelText("Scene title") as HTMLInputElement).value).toBe("New scene");
    fireEvent.click(screen.getByRole("button", { name: "Delete scene 2" }));
    const confirmDialog = screen.getByRole("alertdialog");
    fireEvent.click(within(confirmDialog).getByRole("button", { name: "Cancel" }));
    expect(screen.getAllByRole("button", { name: /Select storyboard scene/ })).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Delete scene 2" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Confirm delete" }));
    expect(screen.getAllByRole("button", { name: /Select storyboard scene/ })).toHaveLength(2);
    // 1-Click Undo restores the deleted scene cleanly even if Scene 3 is locked
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getAllByRole("button", { name: /Select storyboard scene/ })).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: /Video brief/ }));
    fireEvent.click(screen.getByRole("button", { name: /Production settings/ }));
    fireEvent.change(screen.getByLabelText("Preset name"), { target: { value: "My preset" } });
    fireEvent.click(screen.getByRole("button", { name: "Save preset" }));
    const preset = JSON.parse(localStorage.getItem("mm-storyboard-presets")!)[0];
    expect(preset.settings.topic).toBeUndefined(); expect(preset.settings.referenceImages).toBeUndefined();
    fireEvent.change(screen.getByLabelText(/What video do you want to make/), { target: { value: "Tea" } });
    fireEvent.change(screen.getByLabelText("Production preset"), { target: { value: preset.id } });
    expect((screen.getByLabelText(/What video do you want to make/) as HTMLTextAreaElement).value).toBe("Tea");
  });
});


describe("Gemini JSON generation", () => {
  it("routes JSON generation through the server endpoint and surfaces output-limit errors", async () => {
    const request = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({
        error: "Gemini reached the output token limit (65,536 tokens) before finishing the JSON.",
      }), { status: 502 }),
    );
    await expect(generateJson("gemini-test-flash", "Return a complete storyboard JSON object")).rejects.toThrow(/output token limit/i);
    expect(String(request.mock.calls[0][0])).toBe("/api/gemini/generate-json");
    const body = JSON.parse(String(request.mock.calls[0][1]?.body));
    expect(body.model).toBe("gemini-test-flash");
  });

  it("surfaces incomplete JSON errors from the server endpoint", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "Gemini returned incomplete JSON, so the prompt package was not accepted." }), { status: 502 }),
    );
    await expect(generateJson("gemini-test-flash", "Return JSON")).rejects.toThrow(/incomplete JSON/i);
  });
});

describe("Gemini model discovery", () => {
  const model = (id: string) => ({ id, displayName: id });
  it("loads models from /api/gemini/models without browser API keys", async () => {
    const request = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ models: [model("gemini-test-flash"), model("gemini-test-pro")] })));
    expect((await listGeminiModels()).map((item) => item.id)).toEqual(["gemini-test-flash", "gemini-test-pro"]);
    expect(String(request.mock.calls[0][0])).toBe("/api/gemini/models");
  });
  it("checks live generation access and recognizes quota limits via /api/gemini/probe", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ modelId: "gemini-test-flash", displayName: "gemini-test-flash", status: "ready", message: "Live text-generation test succeeded.", durationMs: 10 })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ modelId: "gemini-test-pro", displayName: "gemini-test-pro", status: "quota", message: "Quota exceeded", durationMs: 12 })));
    const ready = await probeGeminiModel("gemini-test-flash");
    const quota = await probeGeminiModel("gemini-test-pro");
    expect(ready.status).toBe("ready");
    expect(ready.message).toContain("Live text-generation test succeeded");
    expect(quota.status).toBe("quota");
    expect(quota.message).toContain("Quota");
  });
  it("surfaces server errors and empty compatible lists", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "Server key missing" }), { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ models: [] })));
    await expect(listGeminiModels()).rejects.toThrow("Server key missing");
    await expect(listGeminiModels()).rejects.toThrow("No compatible");
  });
  it("lets users choose a discovered model and saves it without typing an ID", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ models: [model("gemini-test-flash"), model("gemini-test-pro")] })));
    render(<App />);
    fireEvent.click(screen.getAllByRole("button", { name: "Settings" })[0]);
    await waitFor(() => expect(screen.getByRole("option", { name: /gemini-test-pro/ })).toBeTruthy(), { timeout: 3000 });
    fireEvent.change(screen.getByLabelText(/Gemini API model/), { target: { value: "gemini-test-pro" } });
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
    expect(localStorage.getItem("mm-storyboard-gemini-model")).toBe("gemini-test-pro");
    fireEvent.click(screen.getAllByRole("button", { name: "Settings" })[0]);
    await waitFor(() => expect(screen.getByRole("option", { name: /gemini-test-flash/ })).toBeTruthy(), { timeout: 3000 });
    fireEvent.change(screen.getByLabelText(/Gemini API model/), { target: { value: "gemini-test-flash" } });
    fireEvent.click(screen.getByRole("button", { name: "Close settings" }));
    expect(localStorage.getItem("mm-storyboard-gemini-model")).toBe("gemini-test-pro");
  });
  it("switches to OpenRouter default automatically and lets users pick OpenRouter models cleanly", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input) === "/api/gemini/status") {
        return new Response(JSON.stringify({
          configured: true,
          geminiConfigured: false,
          radiumConfigured: false,
          openrouterConfigured: true,
          defaultModel: "openrouter:google/gemini-2.5-flash",
          imageModel: "gemini-nano-banana-2.1",
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (String(input) === "/api/gemini/models") {
        return new Response(JSON.stringify({
          models: [
            { id: "openrouter:google/gemini-2.5-flash", displayName: "OpenRouter · Gemini 2.5 Flash", provider: "openrouter" },
            { id: "openrouter:openai/gpt-4o-mini", displayName: "OpenRouter · GPT-4o Mini", provider: "openrouter" },
          ],
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return new Response("Not found", { status: 404 });
    });
    render(<App />);
    const quickSelect = screen.getByLabelText("Quick prompt model") as HTMLSelectElement;
    await waitFor(() => expect(quickSelect.value).toBe("openrouter:google/gemini-2.5-flash"));
    fireEvent.click(screen.getAllByRole("button", { name: "Settings" })[0]);
    await waitFor(() => expect(screen.getByRole("option", { name: /OpenRouter · GPT-4o Mini/ })).toBeTruthy(), { timeout: 3000 });
    fireEvent.click(screen.getByRole("button", { name: /OpenRouter · GPT-4o Mini/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
    expect(localStorage.getItem("mm-storyboard-gemini-model")).toBe("openrouter:openai/gpt-4o-mini");
  });
});



describe("screenplay approval workflow", () => {
  const reply = (data: unknown) => new Response(JSON.stringify({ data }));
  const fullScreenplay = (tag = "") => [
    "၁။ INT. BEDROOM - DAY",
    "မေမီသည် စာအုပ်များကို တစ်အုပ်ချင်းလှန်ဖတ်ပြီး မနေ့ကမှတ်ထားသော စာကြောင်းကို ပြန်ရှာသည်။ သူမမျက်နှာပေါ်က စိုးရိမ်မှုကို မြင်ရပြီး ခဲတံဖြင့် အရေးကြီးသော စကားလုံးများကို အောက်မျဉ်းသားလိုက်သည်။ " + tag,
    "မေမီ: ဒီလောက်ကြိုးစားတာတောင် ဘာလို့ အလွယ်တကူ မေ့နေရတာလဲ။",
    "SFX: စာမျက်နှာလှန်သံနှင့် ခဲတံစားပွဲပေါ်တင်သံ။",
    "၂။ INT. BEDROOM - LATER",
    "မေမီသည် ရှုပ်နေသော စာအုပ်များကို ဘေးဖယ်ပြီး မှတ်စုကတ်လေးများကို အစီအစဉ်တကျချထားသည်။ သူမက မေးခွန်းတစ်ခုကို ဖတ်ပြီး အဖြေကို မကြည့်ဘဲ ကိုယ်တိုင်ပြန်စဉ်းစားကာ မှန်ကန်သောကတ်ကို ရွေးလိုက်သည်။",
    "မေမီ: အဖြေကို ဖုံးထားပြီး ကိုယ်တိုင်ပြန်မှတ်ကြည့်ရမယ်။",
    "SFX: ကတ်ပြားများကို စားပွဲပေါ်ရွှေ့သံ။",
    "၃။ INT. BEDROOM - EVENING",
    "နံရံက နာရီလက်တံရွေ့နေစဉ် မေမီသည် ကတ်များကို နေ့စွဲအလိုက် ခွဲထားသည်။ သူမက ယနေ့၊ မနက်ဖြန်နှင့် နောက်ရက်များအတွက် ပြန်လည်လေ့ကျင့်မည့်အချိန်ကို မှတ်စုစာအုပ်ထဲ ရေးမှတ်လိုက်သည်။",
    "မေမီ: အချိန်ခွဲပြီး ပြန်လေ့ကျင့်ရင် ပိုမှတ်မိလာမှာပဲ။",
    "SFX: နာရီတိတ်တိတ်မြည်သံနှင့် စာရေးသံ။",
    "၄။ INT. EXAM ROOM - DAY",
    "စာမေးပွဲခန်းမထဲတွင် မေမီသည် မေးခွန်းကို တည်ငြိမ်စွာဖတ်ပြီး အဖြေကို အစဉ်လိုက်ရေးသည်။ သူမမျက်နှာမှ စိတ်ပူပန်မှု ပျောက်ကွယ်သွားပြီး နောက်ဆုံးစာကြောင်းကို စစ်ဆေးကာ ယုံကြည်မှုရှိစွာ ပြုံးလိုက်သည်။",
    "မေမီ: အခုတော့ မှတ်မိနေပြီ။ ပြန်လေ့ကျင့်ခဲ့တာ အကျိုးရှိတယ်။",
    "SFX: ခဲတံရေးသံရပ်သွားပြီး ခန်းမထဲ တိတ်ဆိတ်သွားသည်။",
  ].join("\n");
  it("waits for screenplay and reference approval, preserves edits and invalidates old prompts", async () => {
    const generationReplies: Array<(_url: RequestInfo | URL, init?: RequestInit) => Promise<Response>> = [
      async () => reply({ choices: [1, 2, 3].map(n => ({ title: "ဇာတ်လမ်း " + n, screenplay: fullScreenplay() })) }),
      async () => reply({ screenplay: fullScreenplay("ချောရေးမူ") }),
      async () => reply({
        references: [
          { id: "may", kind: "character", title: "MAY", description: "ဆံပင်တို၊ အပြာရောင်ဝတ်စုံ" },
          { id: "cafe", kind: "background", title: "ကော်ဖီဆိုင်", description: "သစ်သားစားပွဲနှင့် ပြတင်းပေါက်" },
        ],
        scenes: [1, 2, 3, 4].map(n => ({
          id: "shot-" + n, title: "ကော်ဖီသောက်ချိန် " + n, location: "ကော်ဖီဆိုင်",
          action: n === 1 ? "မေသည်ခွက်ကိုမလိုက်သည်" : "မေသည်ကတ်များကိုပြန်လေ့ကျင့်သည်",
          dialogue: n === 1 ? "မင်္ဂလာပါ" : "ပြန်လေ့ကျင့်မယ်",
          durationSeconds: 8, referenceIds: ["may", "cafe"],
        })),
      }),
      async (_url, init) => {
        const prompt = JSON.parse(String(init?.body)).prompt as string;
        const approved = JSON.parse(prompt.split("\n").at(-1)!);
        expect(prompt).toContain("အနီရောင်ဝတ်စုံ");
        return reply({ ...board(), scenes: approved.scenes.map((s: { id: string }) => ({ ...scene(s.id), action: "model changed action", voiceover: "model changed dialogue", durationSeconds: 99 })) });
      },
      async (_url, init) => {
        const prompt = JSON.parse(String(init?.body)).prompt as string;
        expect(prompt).toContain("ONE batch");
        const input = JSON.parse(prompt.split("\n").at(-1)!) as { references: Array<{ id: string; prompt: string }> };
        expect(input.references).toHaveLength(2);
        return reply({ references: input.references.map(ref => ({ id: ref.id, englishPrompt: "English prompt: " + ref.prompt })) });
      },
    ];
    let generationCallIndex = 0;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      if (String(url) === "/api/gemini/status") {
        return new Response(JSON.stringify({ configured: true, defaultModel: DEFAULT_GEMINI_MODEL, imageModel: "gemini-nano-banana-2.1" }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      const nextReply = generationReplies[generationCallIndex++];
      if (!nextReply) throw new Error("Unexpected fetch call: " + String(url));
      return nextReply(url, init);
    });
    const generationCalls = () => fetchMock.mock.calls.filter(([url]) => String(url) !== "/api/gemini/status");
    const app = render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "မြန်မာ" }));
    await waitFor(() => expect((screen.getByRole("button", { name: "မြန်မာဇာတ်ညွှန်း ၃ မျိုးရေးပေး" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.change(screen.getByLabelText(/ဘယ်လိုဗီဒီယို ဖန်တီးချင်ပါသလဲ/), { target: { value: "Coffee" } });
    fireEvent.click(screen.getByRole("button", { name: "မြန်မာဇာတ်ညွှန်း ၃ မျိုးရေးပေး" }));
    await waitFor(() => expect(screen.getAllByRole("button", { name: /ဇာတ်ညွှန်း [123] ရွေးမယ်/ })).toHaveLength(3));
    expect(generationCalls()).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "English prompt ပြောင်းမယ်" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "ဇာတ်ညွှန်း 2 ရွေးမယ်" }));
    fireEvent.change(screen.getByLabelText("မြန်မာဇာတ်ညွှန်း"), { target: { value: "မေကော်ဖီသောက်သည်။ User edit" } });
    expect(generationCalls()).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "ဇာတ်ညွှန်း ချောရေးပေး" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "ချောရေးမူကို လက်ခံမယ်" })).toBeTruthy());
    expect((screen.getByLabelText("မြန်မာဇာတ်ညွှန်း") as HTMLTextAreaElement).value).toBe("မေကော်ဖီသောက်သည်။ User edit");
    fireEvent.click(screen.getByRole("button", { name: "ချောရေးမူကို လက်ခံမယ်" }));
    fireEvent.click(screen.getByRole("button", { name: "ဇာတ်ညွှန်းအတည်ပြုပြီး Character / Background စာရင်းထုတ်မယ်" }));
    await waitFor(() => expect(screen.getByLabelText("Reference 1 ဖော်ပြချက်")).toBeTruthy());
    expect(generationCalls()).toHaveLength(3);
    expect(screen.getByRole("button", { name: "အတည်ပြုပြီး Scene prompts တစ်ခါတည်းထုတ်မယ်" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Reference 1 ဖော်ပြချက်"), { target: { value: "ဆံပင်တို၊ အနီရောင်ဝတ်စုံ" } });
    expect(generationCalls()).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "အတည်ပြုပြီး Scene prompts တစ်ခါတည်းထုတ်မယ်" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "English prompt ပြောင်းမယ်" })).toBeTruthy());
    expect(generationCalls()).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: /ဇာတ်ညွှန်းနှင့် Ref/ }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Reference အားလုံးကို English တစ်ခါတည်းပြောင်းမယ်" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Reference အားလုံးကို English တစ်ခါတည်းပြောင်းမယ်" }));
    await waitFor(() => expect(screen.getByText("Reference 2 ခုလုံးကို တစ်ခါတည်း English ပြောင်းပြီးပါပြီ။")).toBeTruthy());
    expect(generationCalls()).toHaveLength(5);
    expect(screen.getByText(/2 \/ 2 reference prompts English ပြောင်းပြီးပါပြီ/)).toBeTruthy();
    expect(screen.getAllByText("English Reference image prompt အပြည့်အစုံ")).toHaveLength(1);
    fireEvent.click(screen.getByRole("navigation", { name: "Reference library" }).querySelectorAll("button")[1]);
    expect(screen.getAllByText("English Reference image prompt အပြည့်အစုံ")).toHaveLength(1);
    fireEvent.click(screen.getByRole("navigation", { name: "Reference library" }).querySelectorAll("button")[0]);
    await waitFor(() => {
      const persisted = JSON.parse(localStorage.getItem("mm-storyboard-current") || "null");
      expect(persisted?.storyboard?.scenes?.length).toBe(4);
    });
    const saved = JSON.parse(localStorage.getItem("mm-storyboard-current")!);
    expect(saved.storyboard.scenes[0]).toMatchObject({ durationSeconds: 8, voiceover: "မင်္ဂလာပါ", action: "မေသည်ခွက်ကိုမလိုက်သည်" });
    expect(saved.storyboard.referencePlan[0].prompt).toContain("အနီရောင်");
    expect(saved.screenplay.choices[1].versions[0]).toContain("User edit");
    fireEvent.change(screen.getByLabelText("Reference 1 ဖော်ပြချက်"), { target: { value: "အဝါရောင်ဝတ်စုံ" } });
    expect(screen.getByRole("button", { name: "အတည်ပြုပြီး Scene prompts တစ်ခါတည်းထုတ်မယ်" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "၂။ ဇာတ်ညွှန်းပြင်" }));
    expect(screen.queryByRole("button", { name: "English prompt ပြောင်းမယ်" })).toBeNull();
    fireEvent.change(screen.getByLabelText("မြန်မာဇာတ်ညွှန်း"), { target: { value: "အသစ်ပြင်ထားသောဇာတ်လမ်း" } });
    expect(screen.queryByLabelText("Reference 1 ဖော်ပြချက်")).toBeNull();
    expect(generationCalls()).toHaveLength(5);
    app.unmount(); render(<App />);
    await waitFor(() => expect(screen.getByRole("button", { name: /ဇာတ်ညွှန်းနှင့် Ref/ })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /ဇာတ်ညွှန်းနှင့် Ref/ }));
    fireEvent.click(screen.getByRole("button", { name: "၂။ ဇာတ်ညွှန်းပြင်" }));
    await waitFor(() => expect((screen.getByLabelText("မြန်မာဇာတ်ညွှန်း") as HTMLTextAreaElement).value).toBe("အသစ်ပြင်ထားသောဇာတ်လမ်း"));
    expect(screen.queryByRole("button", { name: "English prompt ပြောင်းမယ်" })).toBeNull();
    expect(generationCalls()).toHaveLength(5);
  });
  it("calculates screenplay clip count from target runtime and validates under-length scripts", () => {
    expect(requiredScreenplaySceneCount({ targetDuration: 60, clipDuration: 8 })).toBe(8);
    expect(requiredScreenplaySceneCount({ targetDuration: 90, clipDuration: 8 })).toBe(12);
    expect(screenplayRequest({ ...form, targetDuration: 90, clipDuration: 8 })).toContain("EXACTLY 12 numbered scene headings");
    const short = "၁။ INT. ROOM - DAY\\nမေမီသည် စာအုပ်ကိုဖတ်ပြီး မှတ်စုများကို စားပွဲပေါ်တွင် စီထားသည်။ သူမက ခေါင်းညိတ်ပြီး အဖြေကို ပြန်ပြောသည်။ ဒီနေ့မှာ ပြန်လေ့ကျင့်ဖို့ ဆုံးဖြတ်လိုက်သည်။";
    expect(screenplaySceneCount(short)).toBe(1);
    expect(screenplayCompletenessIssues(short, { targetDuration: 90, clipDuration: 8 })[0]).toContain("exactly 12 numbered clip-scenes");
  });
  it("imports an existing screenplay and keeps its own scene count for inventory", () => {
    const imported = normalizeExistingScreenplay(
      "INT. GAMING ROOM - DAY\nကိုမင်းမင်းက အရေးကြီးစာတမ်းကို အာရုံစိုက်ပြီး ကွန်ပျူတာရှေ့တွင် ရေးသားနေသည်။\n\nEXT. STREET - DAY\nသူက အပြင်သို့ထွက်လာပြီး ဖုန်းကိုကြည့်ကာ ဆုံးဖြတ်ချက်တစ်ခုချသည်။"
    );
    expect(screenplaySceneCount(imported)).toBe(2);
    expect(imported).toContain("1. INT. GAMING ROOM - DAY");
    expect(imported).toContain("2. EXT. STREET - DAY");
    const workflow: ScreenplayWorkflow = {
      choices: [{ id: "existing", title: "My screenplay", screenplay: imported, versions: [], sourceType: "existing" }],
      selectedId: "existing",
    };
    const prompt = inventoryRequest(workflow, { ...form, targetDuration: 90 });
    expect(prompt).toContain("EXACTLY 2 inventory scenes");
    expect(prompt).toContain("EXISTING screenplay");
    expect(prompt).toContain("Preserve its scene count and order exactly");
    expect(prompt).not.toContain("EXACTLY 12 inventory scenes");
  });

  it("continues from a screenplay pasted by the user without generating a replacement", async () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "မြန်မာ" }));
    fireEvent.click(screen.getByText("Screenplay ရေးပြီးသားရှိလား?"));
    const draft = "INT. GAMING ROOM - DAY\nကိုမင်းမင်းက ကွန်ပျူတာရှေ့မှာ အရေးကြီးစာတမ်းကို ရေးသားနေသည်။\n\nEXT. STREET - DAY\nကိုမင်းမင်းသည် အပြင်သို့ထွက်လာပြီး ဖုန်းကိုကြည့်ကာ နောက်တစ်ဆင့်ကို ဆုံးဖြတ်သည်။";
    const inputLabel = "ရှိပြီးသား screenplay ကို ဒီမှာ paste လုပ်ပါ";
    await waitFor(() => expect((screen.getByLabelText(inputLabel) as HTMLTextAreaElement).disabled).toBe(false));
    fireEvent.change(screen.getByLabelText(inputLabel), { target: { value: draft } });
    const continueButton = screen.getByRole("button", { name: "ရှိပြီးသား Screenplay မှ ဆက်လုပ်မယ်" }) as HTMLButtonElement;
    await waitFor(() => expect(continueButton.disabled).toBe(false));
    fireEvent.click(continueButton);
    await waitFor(() => expect(screen.getByLabelText("မြန်မာဇာတ်ညွှန်း")).toBeTruthy());
    const imported = screen.getByLabelText("မြန်မာဇာတ်ညွှန်း") as HTMLTextAreaElement;
    expect(imported.value).toContain("1. INT. GAMING ROOM - DAY");
    expect(imported.value).toContain("2. EXT. STREET - DAY");
    fireEvent.click(screen.getByRole("button", { name: "၁။ ဇာတ်လမ်းရွေး" }));
    expect(screen.getByText(/2 \(မူရင်း screenplay\)/)).toBeTruthy();
  });

  it("normalizes Gemini screenplay arrays into valid screenplay strings", () => {
    const lineArray = screenplayChoicesSchema.parse({
      choices: [1, 2, 3].map((n) => ({
        title: "Draft " + n,
        screenplay: [
          "၁။ INT. BEDROOM - DAY",
          "မေမီသည် စာအုပ်ကိုဖွင့်ပြီး စိတ်ဝင်စားစွာ ဖတ်သည်။",
          "မေမီ: ဒီနေ့ ပြန်လေ့ကျင့်မယ်။",
          "၂။ INT. CLASSROOM - DAY",
          "မေမီသည် မေးခွန်းများကို ယုံကြည်မှုရှိရှိ ဖြေဆိုသည်။",
          "မေမီ: အဖြေကို မှတ်မိပြီ။",
        ],
      })),
    });
    expect(typeof lineArray.choices[0].screenplay).toBe("string");
    expect(screenplaySceneCount(lineArray.choices[0].screenplay)).toBe(2);
    expect(lineArray.choices[0].screenplay).toContain("မေမီ: ဒီနေ့ ပြန်လေ့ကျင့်မယ်။");

    const objectArray = screenplayChoicesSchema.parse({
      choices: [1, 2, 3].map((n) => ({
        title: "Structured " + n,
        screenplay: [
          { sceneNumber: 1, location: "INT. BEDROOM - DAY", action: "မေမီသည် စာအုပ်ကိုဖွင့်သည်။", dialogue: "ဒီနေ့ ပြန်လေ့ကျင့်မယ်။" },
          { sceneNumber: 2, location: "INT. CLASSROOM - DAY", action: "မေမီသည် စာမေးပွဲကို ဖြေဆိုသည်။", dialogue: [{ speaker: "မေမီ", line: "အဖြေကို မှတ်မိပြီ။" }] },
        ],
      })),
    });
    expect(screenplaySceneCount(objectArray.choices[0].screenplay)).toBe(2);
    expect(objectArray.choices[0].screenplay).toContain("1. INT. BEDROOM - DAY");
    expect(objectArray.choices[0].screenplay).toContain("မေမီ: အဖြေကို မှတ်မိပြီ။");
  });
  it("limits generated scene references to three unique IDs and reports scenes needing review", () => {
    const inventory = {
      references: [
        { id: "may", kind: "character", title: "May", description: "Main character" },
        { id: "cafe", kind: "background", title: "Cafe", description: "Cafe interior" },
        { id: "cup", kind: "prop", title: "Cup", description: "Ceramic cup" },
        { id: "sign", kind: "prop", title: "Sign", description: "Wall sign" },
      ],
      scenes: [
        { id: "one", title: "Cafe", location: "Cafe", action: "May drinks tea", dialogue: "", durationSeconds: 8, referenceIds: ["may", "cafe", "cup", "sign", "cafe"] },
        { id: "two", title: "Close-up", location: "Cafe", action: "A cup on a table", dialogue: "", durationSeconds: 8, referenceIds: ["cup", "cafe"] },
      ],
    };
    const normalized = normalizeInventoryReferenceIds(inventory);
    expect(normalized.trimmedSceneNumbers).toEqual([1]);
    expect((normalized.value as typeof inventory).scenes[0].referenceIds).toEqual(["may", "cafe", "cup"]);
    expect((normalized.value as typeof inventory).scenes[1].referenceIds).toEqual(["cup", "cafe"]);
    expect(scriptInventorySchema.safeParse(normalized.value).success).toBe(true);
  });

  it("requires at least one complete screenplay choice and rejects empty choices", () => {
    expect(() => screenplayWorkflowSchema.parse({ choices: [], selectedId: "" })).toThrow();
    expect(() => screenplayChoicesSchema.parse({ choices: [] })).toThrow();
    expect(screenplayChoicesSchema.parse({ choices: [1, 2].map(n => ({ title: String(n), screenplay: "Draft" })) }).choices).toHaveLength(2);
    expect(() => scriptInventorySchema.parse({ references: [], scenes: [{ id: "s", title: "Shot", location: "Park", action: "Walk", dialogue: "", durationSeconds: 8, referenceIds: ["unknown"] }] })).toThrow();
  });
});

describe("automatic character and background production", () => {
  const planning = { assets: [
    { kind: "character", title: "May", prompt: "One full-body character portrait, consistent clothes, plain backdrop", sceneIds: ["one"] },
    { kind: "background", title: "Cafe", prompt: "A warm cafe background plate, no people or text", sceneIds: ["one"] },
  ] };
  const textReply = (value: unknown) => new Response(JSON.stringify({ data: value }));
  it("rejects unknown scenes, missing backgrounds, and reference overload", () => {
    expect(() => validateReferencePlan({ assets: [{ ...planning.assets[1], sceneIds: ["wrong"] }] }, board())).toThrow("protected scene");
    expect(validateReferencePlan({ assets: [] }, board())).toEqual([]);
    expect(() => validateReferencePlan({ assets: [...planning.assets, ...planning.assets] }, board())).toThrow("at most three");
  });
  it("saves successes, retries only missing images, preserves locks, and packages scene files", async () => {
    let current = board();
    const project = "auto-assets-" + crypto.randomUUID();
    const fetchMock = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(textReply(planning))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: "aGVsbG8=", mimeType: "image/png" })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "Quota" }), { status: 429 }));
    const first = await prepareAutomaticAssets(current, form, project, "model", (value) => { current = value; }, () => {}, () => false);
    expect(first.failed).toHaveLength(1);
    expect(current.scenes[0].assetIds).toHaveLength(1);
    expect(current.scenes[1]).toEqual(board().scenes[1]);
    expect(current.referencePlan).toHaveLength(2);
    await expect(flowSceneBundle(current, (await readAssets()).filter((asset) => asset.projectId === project))).rejects.toThrow("Finish or retry");
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ data: "aGVsbG8=", mimeType: "image/png" })));
    await prepareAutomaticAssets(current, form, project, "model", (value) => { current = value; }, () => {}, () => false);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(current.scenes[0].assetIds).toHaveLength(2);
    const images = (await readAssets()).filter((asset) => asset.projectId === project);
    const zip = await JSZip.loadAsync(await flowSceneBundle(current, images));
    expect(await zip.file("scene-01/prompt.txt")!.async("string")).toContain("Visual references");
    expect(Object.keys(zip.files).filter((path) => path.endsWith(".png"))).toHaveLength(2);
    expect(await zip.file("scene-01/voiceover.txt")!.async("string")).toBe("Hello");
  });
});


it("prepares reusable Flow image prompts without calling the image API", async () => {
  const current = board();
  const value = { assets: [{ kind: "background", title: "Cafe", prompt: "Sunlit cafe with wooden tables, no people", sceneIds: ["one"] }] };
  const request = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ data: value })));
  const result = await prepareAutomaticAssets(current, form, "flow-only", "model", () => {}, () => {}, () => false, true);
  expect(request).toHaveBeenCalledTimes(1);
  expect(String(request.mock.calls[0][0])).not.toContain("generate-image");
  expect(result.board.scenes[0].assetIds).toBeUndefined();
  expect(referenceImagePrompt(result.board.referencePlan![0], form)).toContain("No people, characters or silhouettes");
  expect(referencePromptPack(result.board, form)).toContain("Use in scenes: 1 - one");
});


describe("complete manual Flow prompt package", () => {
  it("exports reference, opening image and video prompts without generated pictures", async () => {
    const current = board();
    current.referencePlan = [
      { id: "cast", kind: "character", title: "May", prompt: "Woman with short hair and a blue dress", sceneIds: ["one"] },
      { id: "product", kind: "prop", title: "Cup", prompt: "One red ceramic coffee cup with a round handle", sceneIds: ["one"] },
    ];
    expect(referenceCode(current.referencePlan[0], current)).toBe("C01");
    expect(referenceCode(current.referencePlan[1], current)).toBe("P01");
    expect(scenePreparationMode(current.scenes[0], current)).toBe("image-to-video");
    expect(scenePreparationMode(current.scenes[1], current)).toBe("text-to-video");
    expect(sceneImagePrompt(current.scenes[0], current, form)).toContain("blue dress");
    expect(sceneVideoPrompt(current.scenes[0], current)).toContain("red ceramic");
    expect(completePromptText(current, form)).toContain("SCENE IMAGE PROMPT:");
    const zip = await JSZip.loadAsync(await promptPackageZip(current, form));
    expect(zip.file("references/C01.txt")).toBeTruthy();
    expect(zip.file("references/P01.txt")).toBeTruthy();
    expect(await zip.file("scene-01/instructions.txt")!.async("string")).toContain("C01");
    expect(await zip.file("scene-02/instructions.txt")!.async("string")).toContain("optional");
    expect(zip.file("scene-01/scene-image-prompt.txt")).toBeTruthy();
    expect(zip.file("scene-01/video-prompt.txt")).toBeTruthy();
    expect(scenePreparationMode({ ...current.scenes[0], preparationMode: "text-to-video" }, current)).toBe("text-to-video");
  });
});


it("rechecks characters in scenes already covered by backgrounds without changing locks or images", async () => {
  const current = board();
  current.scenes[0].assetIds = ["saved-image"];
  current.referencePlan = [{ id: "location", kind: "background", title: "Cafe", prompt: "Sunlit cafe with wooden tables, no people", sceneIds: ["one", "two"] }];
  const assets = [
    { kind: "character", title: "May", prompt: "Woman with short hair and a blue dress, neutral backdrop", sceneIds: ["one", "two"] },
    { kind: "background", title: "Cafe", prompt: "A replacement description must not overwrite saved prompts", sceneIds: ["one"] },
  ];
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ data: { assets } })));
  const first = await prepareAutomaticAssets(current, form, "recheck", "model", () => {}, () => {}, () => false, true);
  expect(first.board.referencePlan).toHaveLength(2);
  expect(first.board.referencePlan![0]).toEqual(current.referencePlan[0]);
  expect(first.board.scenes).toEqual(current.scenes);
  const second = await prepareAutomaticAssets(first.board, form, "recheck", "model", () => {}, () => {}, () => false, true);
  expect(second.board.referencePlan).toEqual(first.board.referencePlan);
  expect(request).toHaveBeenCalledTimes(2);
});


describe("multi-view Flow reference sheets", () => {
  it("creates labeled 16:9 character turnarounds and four-angle backgrounds", async () => {
    const current = board();
    current.referencePlan = [
      { id: "leo", kind: "character", title: "Leo", prompt: "Boy with curly brown hair, blue shirt and red shoes", sceneIds: ["one"] },
      { id: "park", kind: "background", title: "Park", prompt: "A park with an oak tree beside a wooden bench", sceneIds: ["one"] },
    ];
    const animated = { ...form, visualStyle: "3D animation" as const };
    const character = referenceImagePrompt(current.referencePlan[0], animated);
    expect(character).toContain("3D Pixar/Disney animation style");
    expect(character).toContain("Aspect ratio: 16:9");
    expect(character).toContain("front view, 3/4 view, side view, and back view");
    expect(character).toContain("happy, surprised, thoughtful, and neutral");
    expect(character).toContain('"Name: Leo"');
    expect(character).toContain("bold black text on a yellow");
    expect(character).not.toContain("NO TEXT IN THE IMAGE");
    const background = referenceImagePrompt(current.referencePlan[1], animated);
    expect(background).toContain("2x2 grid");
    expect(background).toContain("D / LEFT VIEW");
    expect(background).toContain("No people, characters or silhouettes");
    expect(background).not.toContain("--ar");
    expect(sceneVideoPrompt(current.scenes[0], current)).toContain("B01 (Park) angle key");
    expect(sceneImagePrompt(current.scenes[0], current, animated)).toContain("never a turnaround, grid, name tag");
    const zip = await JSZip.loadAsync(await promptPackageZip(current, animated));
    expect(await zip.file("references/C01.txt")!.async("string")).toContain(character);
    expect(await zip.file("references/B01.txt")!.async("string")).toContain(background);
    expect(referenceImagePrompt(current.referencePlan[0], form)).toContain("Cinematic live action");
  });
});



it("provides complete Myanmar and English versions of reusable asset prompts", () => {
  const current = board();
  current.promptLanguage = "my";
  current.logline = "ကော်ဖီအကြောင်း ဇာတ်လမ်း";
  current.visualBible = "နွေးထွေးသော အလင်းရောင်နှင့် သစ်သားစားပွဲ";
  current.referencePlan = [{ id: "my-character", kind: "character", title: "မေ", prompt: "ဆံပင်တို၊ အပြာရောင်ဝတ်စုံနှင့် ဖော်ရွေသောမျက်နှာ", sceneIds: ["one"] }];
  current.scenes[0] = { ...current.scenes[0], title: "ကော်ဖီခွက်", flowPrompt: "00:00-00:08\nမေက ကော်ဖီခွက်ကို ဖြည်းဖြည်းကိုင်လိုက်သည်။", openingFrame: "စားပွဲပေါ်က ကော်ဖီခွက်" };
  const myPrompt = completePromptTextMyanmar(current, form);
  expect(myPrompt).toContain("မြန်မာဗားရှင်း");
  expect(myPrompt).toContain("ကော်ဖီအကြောင်း ဇာတ်လမ်း");
  expect(myPrompt).toContain("ဆံပင်တို");
  expect(referenceImagePromptMyanmar(current.referencePlan[0], form)).toContain("ဇာတ်ကောင် reference sheet");
  const english = structuredClone(current);
  english.promptLanguage = undefined;
  english.logline = "A coffee story";
  english.visualBible = "Warm lighting and a wooden table";
  english.referencePlan![0].prompt = "Short hair, blue outfit and a friendly face";
  english.scenes[0].flowPrompt = "00:00-00:08\nMay gently picks up the coffee cup.";
  const bilingual = completePromptTextBilingual(current, form, english);
  expect(bilingual).toContain("MYANMAR VERSION");
  expect(bilingual).toContain("ENGLISH VERSION");
  expect(bilingual).toContain("A coffee story");
  expect(bilingual).toContain("May gently picks up the coffee cup.");
});

it("translates asset descriptions into saved Burmese and English variants", async () => {
  const mock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
    data: { myanmar: "အပြာရောင်ဝတ်စုံဝတ်ထားသော ဆံပင်တိုမိန်းကလေး", english: "A short-haired girl wearing a blue dress" },
  })));
  await expect(translateAssetDescriptionBilingual("gemini-test", "အပြာရောင်ဝတ်စုံဝတ်ထားသော ဆံပင်တိုမိန်းကလေး")).resolves.toEqual({
    myanmar: "အပြာရောင်ဝတ်စုံဝတ်ထားသော ဆံပင်တိုမိန်းကလေး",
    english: "A short-haired girl wearing a blue dress",
  });
  expect(String(mock.mock.calls[0][0])).toBe("/api/gemini/generate-json");
  expect(JSON.parse(String(mock.mock.calls[0][1]?.body)).model).toBe("gemini-test");
  mock.mockRestore();
});

it("packages Burmese steps, named angles, audio and continuation start frames", async () => {
  const current = board();
  current.scenes[0].handoff = "CONTINUATION";
  current.scenes[1].backgroundAngle = "C";
  current.scenes[1].sfx = "Footsteps";
  current.scenes[1].backgroundMusic = "Soft piano";
  current.referencePlan = [{ id: "park", kind: "background", title: "Park", prompt: "A green park with one bench and a stone path", sceneIds: ["two"] }];
  expect(sceneBackground(current.scenes[1], current)).toContain("B01 — Park — C / back");
  expect(sceneVideoPrompt(current.scenes[1], current)).toContain("actual final frame of the preceding clip");
  expect(sceneVideoPrompt(current.scenes[1], current)).toContain("0:00–0:02");
  expect(sceneVideoPrompt(current.scenes[1], current)).toContain("0:02–0:05");
  expect(sceneVideoPrompt(current.scenes[1], current)).toContain("0:05–0:08");
  expect(sceneInstructions(current.scenes[1], current)).toContain("Scene 1 clip");
  expect(sceneVideoPrompt(current.scenes[0], current)).not.toContain("actual final frame of the preceding clip");
  const zip = await JSZip.loadAsync(await promptPackageZip(current, form));
  expect(await zip.file("START-HERE-MM.txt")!.async("string")).toContain("Flow မှာလုပ်ရန်");
  expect(await zip.file("scene-02/audio.txt")!.async("string")).toBe("SFX: Footsteps\nBackground Music: None (strictly no background music or instrumental score)");
  expect(zip.file("scene-02/caption.txt")).toBeTruthy();
  current.scenes[0].handoff = "CUT";
  expect(sceneVideoPrompt(current.scenes[1], current)).not.toContain("actual final frame of the preceding clip");
});


it("includes existing visual details and constraints in the copied/exported video prompt", async () => {
  const current = board();
  current.visualBible = "Warm hand-painted ceramic textures";
  current.continuityRules = ["Keep the cup in the right hand"];
  const shot = current.scenes[0];
  shot.lighting = "Soft window key from camera left";
  shot.negativePrompt = "No duplicate cup";
  const prompt = sceneVideoPrompt(shot, current, form);
  for (const detail of [shot.openingFrame, shot.visualDescription, shot.shotSize, shot.lighting, current.visualBible, current.continuityRules[0], shot.negativePrompt]) expect(prompt).toContain(detail);
  expect(prompt).toContain("DURATION: 8 seconds");
  expect(prompt).toContain("ASPECT RATIO: 9:16");
  const zip = await JSZip.loadAsync(await promptPackageZip(current, form));
  expect(await zip.file("scene-01/video-prompt.txt")!.async("string")).toBe(prompt);
});


it("renders model settings without any browser API key input and still saves offline", () => {
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Offline"));
  render(<App />);
  fireEvent.click(screen.getAllByRole("button", { name: "Settings" })[0]);
  expect(screen.queryByLabelText(/Gemini API key/)).toBeNull();
  expect((screen.getByRole("button", { name: "Save settings" }) as HTMLButtonElement).disabled).toBe(false);
});

it("reports blocked model storage instead of silently failing on save", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url === "/api/gemini/status") return new Response(JSON.stringify({ configured: true, defaultModel: DEFAULT_GEMINI_MODEL }));
    return new Response(JSON.stringify({
      models: [{ id: "gemini-test-flash", displayName: "Gemini Test Flash" }],
    }));
  });
  render(<App />);
  fireEvent.click(screen.getAllByRole("button", { name: "Settings" })[0]);
  await waitFor(() => expect(screen.getByRole("option", { name: /gemini-test-flash/ })).toBeTruthy(), { timeout: 3000 });
  const original = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
    if (key === "mm-storyboard-gemini-model") throw new Error("Blocked");
    return original.call(this, key, value);
  });
  fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
  expect(screen.getByText(/Model setting could not be saved/)).toBeTruthy();
});


it("keeps Burmese drafts and translated English separate, invalidates exports after editing", () => {
  const draft = board(); draft.promptLanguage = "my";
  draft.scenes[0].flowPrompt = "မေသည် ကော်ဖီခွက်ကို ကိုင်လိုက်သည်";
  const raw = structuredClone(draft); raw.scenes[0].flowPrompt = "May picks up her coffee cup";
  raw.scenes[0].durationSeconds = 99; raw.scenes[0].voiceover = "Changed speech";
  const english = validateTranslation(raw, draft);
  expect(english.scenes[0].durationSeconds).toBe(8);
  expect(english.scenes[0].voiceover).toBe(draft.scenes[0].voiceover);
  draft.englishSource = draftSource(draft, form); draft.englishJson = JSON.stringify(english);
  expect(translatedBoard(draft, form)?.scenes[0].flowPrompt).toBe("May picks up her coffee cup");
  expect(draft.scenes[0].flowPrompt).toContain("မေသည်");
  const onTranslate = vi.fn(); const onChange = vi.fn();
  const ui = render(<BurmeseDraftEditor board={draft} form={form} busy={false} onChange={onChange} onTranslate={onTranslate} onSave={() => {}} onRetryReferences={() => {}} />);
  expect((screen.getByRole("button", { name: "English ZIP သိမ်းမယ်" }) as HTMLButtonElement).disabled).toBe(false);
  draft.scenes[0].action = "New edited action";
  expect(translatedBoard(draft, form)).toBeNull();
  ui.rerender(<BurmeseDraftEditor board={draft} form={form} busy={false} onChange={onChange} onTranslate={onTranslate} onSave={() => {}} onRetryReferences={() => {}} />);
  expect(screen.getByText(/English ပြန်ပြောင်းရန်လိုသည်/)).toBeTruthy();
  expect((screen.getByRole("button", { name: "English ZIP သိမ်းမယ်" }) as HTMLButtonElement).disabled).toBe(true);
  expect(onTranslate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "English prompt ပြောင်းမယ်" }));
  expect(onTranslate).toHaveBeenCalledOnce();
  raw.scenes.pop(); expect(() => validateTranslation(raw, draft)).toThrow(/scene IDs/);
});


it("preserves exact Burmese spoken dialogue in translated English animation prompt exports", () => {
  const draft = board();
  draft.promptLanguage = "my";
  draft.scenes[0].voiceover = 'မြမြ: "ဘိုဘိုရေ မြန်မြန်လုပ်၊ ကားထွက်တော့မယ်။"';
  const full = materializeFullPrompts(draft, form);
  const raw = structuredClone(full);
  raw.scenes[0].fullVideoPrompt = [
    "Animate the supplied opening image into an eight-second film.",
    "0:00–0:03\nBobo arrives.",
    "DIALOGUE:\nMohmoh: Hurry up, the bus is leaving.",
    "ENDING FRAME:\nBobo holds the ticket.",
  ].join("\n\n");
  const output = validateTranslation(raw, full);
  const video = sceneVideoPrompt(output.scenes[0], output);
  expect(video).toContain(draft.scenes[0].voiceover);
  expect(video).not.toContain("Hurry up, the bus is leaving.");
  expect(video).toContain("ENDING FRAME:\nBobo holds the ticket.");
  expect(output.scenes[0].voiceover).toBe(draft.scenes[0].voiceover);
});

it("persists screenplay approvals through ZIP and rejects unapproved scene generation", async () => {
  const workflow: ScreenplayWorkflow = { choices: [{ id: "choice", title: "Coffee", screenplay: "မေကော်ဖီသောက်သည်", versions: ["မူဟောင်း"] }], selectedId: "choice" };
  workflow.approvedScript = scriptSource(workflow, form);
  workflow.inventory = { source: scriptSource(workflow, form), references: [], scenes: [{ id: "one", title: "Coffee", location: "Cafe", action: "Drink", dialogue: "Hello", durationSeconds: 8, referenceIds: [] }] };
  expect(() => bindApprovedBoard(board(), workflow, form)).toThrow("Approve");
  workflow.approvedInventory = inventorySource(workflow, form);
  const output = bindApprovedBoard({ ...board(), scenes: [scene("one")] }, workflow, form);
  const project = { id: "screenplay-project", title: "Coffee", savedAt: "2026-10-22", form, concepts: [], selectedConceptId: "", storyboard: output, screenplay: workflow };
  const archive = await readArchive(new File([await createArchive({ format: "mm-storyboard", version: 1, project, references: [], assets: [], presets: [] })], "screenplay.zip"));
  expect(inventoryApproved(archive.project.screenplay!, form)).toBe(true);
  expect(pipelineCurrent(archive.project.screenplay, form, archive.project.storyboard)).toBe(true);
  expect(archive.project.screenplay?.choices[0].versions).toEqual(["မူဟောင်း"]);
  expect(pipelineCurrent(workflow, { ...form, targetDuration: 30 }, output)).toBe(false);
  expect(() => bindApprovedBoard({ ...board(), scenes: [scene("wrong")] }, workflow, form)).toThrow("changed");
});


it("shows the entire Burmese package before translation and exports translated prompts verbatim", async () => {
  const draft = board(); draft.promptLanguage = "my";
  draft.referencePlan = [{ id: "may", kind: "character", title: "MAY", prompt: "အင်္ကျီအနီဝတ်ထားသည်", sceneIds: ["one"] }, { id: "cafe", kind: "background", title: "ဆိုင်", prompt: "သစ်သားစားပွဲ", sceneIds: ["one"] }];
  const full = materializeFullPrompts(draft, form);
  expect(full.referencePlan![0].fullPrompt).toContain("Name: MAY");
  expect(full.referencePlan![0].fullPrompt).toContain("အမူအရာလေးမျိုး");
  expect(full.referencePlan![0].fullPrompt).toContain("English / Latin letters");
  expect(full.referencePlan![1].fullPrompt).toContain("2×2");
  expect(full.scenes[0].fullImagePrompt).toContain("9:16");
  expect(full.scenes[0].fullVideoPrompt).toContain("SFX:");
  const raw = structuredClone(full);
  raw.referencePlan![0].fullPrompt = "Approved complete character sheet translation.";
  raw.scenes[0].fullImagePrompt = "Approved complete opening image translation.";
  raw.scenes[0].fullVideoPrompt = "Approved complete video translation.";
  const english = validateTranslation(raw, full);
  expect(referenceImagePrompt(english.referencePlan![0], form)).toBe(raw.referencePlan![0].fullPrompt);
  expect(sceneImagePrompt(english.scenes[0], english, form)).toBe(raw.scenes[0].fullImagePrompt);
  expect(sceneVideoPrompt(english.scenes[0], english)).toBe(raw.scenes[0].fullVideoPrompt);
  const zip = await JSZip.loadAsync(await new Promise<ArrayBuffer>((resolve, reject) => { const reader = new FileReader(); void promptPackageZip(english, form).then(blob => { reader.onload = () => resolve(reader.result as ArrayBuffer); reader.onerror = reject; reader.readAsArrayBuffer(blob); }); }));
  expect(await zip.file("scene-01/video-prompt.txt")!.async("string")).toBe(raw.scenes[0].fullVideoPrompt);
  delete raw.scenes[0].fullImagePrompt;
  expect(() => validateTranslation(raw, full)).toThrow("blank");
});

it("retains edited full prompts, blocks stale translation, and survives archive round trips", async () => {
  const full = materializeFullPrompts(board(), form);
  full.scenes[0].fullVideoPrompt = "ကိုယ်တိုင်ပြင်ထားသော video prompt";
  full.scenes[0].action = "အသစ်ပြင်ထားသောလှုပ်ရှားမှု";
  expect(fullPromptsReady(full, form)).toBe(false);
  expect(() => materializeFullPrompts(full, form)).toThrow();
  expect(full.scenes[0].fullVideoPrompt).toBe("ကိုယ်တိုင်ပြင်ထားသော video prompt");
  full.scenes[0].fullPromptSource = scenePromptSource(full.scenes[0], full, form);
  expect(fullPromptsReady(full, form)).toBe(true);
  const project = { id: "full-prompts", title: "Coffee", savedAt: "2026-10-23", form, concepts: [], selectedConceptId: "", storyboard: full };
  const archive = await readArchive(new File([await createArchive({ format: "mm-storyboard", version: 1, project, references: [], assets: [], presets: [] })], "full.zip"));
  expect(fullPromptsReady(archive.project.storyboard!, form)).toBe(true);
  expect(archive.project.storyboard!.scenes[0].fullVideoPrompt).toBe(full.scenes[0].fullVideoPrompt);
  expect(fullPromptsReady(full, { ...form, aspectRatio: "16:9" })).toBe(false);
});

it("edits full Burmese prompts without API calls and invalidates prior English", () => {
  const full = materializeFullPrompts({ ...board(), promptLanguage: "my" }, form);
  full.englishJson = JSON.stringify(validateTranslation(structuredClone(full), full));
  full.englishSource = draftSource(full, form);
  const change = vi.fn(); const translate = vi.fn();
  render(<BurmeseDraftEditor board={full} form={form} busy={false} onChange={change} onTranslate={translate} onSave={() => {}} onRetryReferences={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "Prompt အပြည့်အစုံ" }));
  fireEvent.change(screen.getAllByLabelText("Video prompt အပြည့်အစုံ")[0], { target: { value: "အသစ်ပြင်ထားသည်" } });
  const updated = change.mock.calls[0][0];
  expect(updated.scenes[0].fullVideoPrompt).toBe("အသစ်ပြင်ထားသည်");
  expect(translatedBoard(updated, form)).toBeNull();
  expect(translate).not.toHaveBeenCalled();
});

it("preserves approved full reference prompts in the scene package", () => {
  const workflow: ScreenplayWorkflow = { choices: [{ id: "choice", title: "Coffee", screenplay: "မေ", versions: [] }], selectedId: "choice" };
  workflow.approvedScript = scriptSource(workflow, form);
  const ref = { id: "may", kind: "character" as const, title: "မေ", description: "အင်္ကျီအနီ", fullPrompt: "ပြင်ထားသော reference sheet prompt", fullPromptSource: "" };
  ref.fullPromptSource = referencePromptSource({ ...ref, prompt: ref.description }, form);
  workflow.inventory = { source: scriptSource(workflow, form), references: [ref], scenes: [{ id: "one", title: "Coffee", location: "Cafe", action: "Drink", dialogue: "Hello", durationSeconds: 8, referenceIds: [ref.id] }] };
  workflow.approvedInventory = inventorySource(workflow, form);
  const output = bindApprovedBoard({ ...board(), scenes: [scene("one")] }, workflow, form);
  expect(output.referencePlan![0].fullPrompt).toBe(ref.fullPrompt);
  expect(fullPromptsReady(output, form)).toBe(true);
});

it("excludes shots from storyboard translation prompts, preserves existing shots, and normalizes promptLanguage", async () => {
  const draft = board();
  draft.promptLanguage = "my";
  draft.scenes[0].shots = [{
    id: "shot-1", shotNumber: 1, title: "မေကော်ဖီယူသည်", purpose: "အဖွင့်ရိုက်ကွက်",
    shotSize: "Medium", cameraMovement: "Static", action: "ခွက်ကိုင်သည်", durationSeconds: 8,
    openingFrame: "စားပွဲပေါ်ကခွက်", finalFrame: "ခွက်ကိုကိုင်ထားသည်",
    imagePrompt: "GENERATE THE STORYBOARD IMAGE NOW. NO TEXT IN THE IMAGE.",
    flowPrompt: "NO TEXT IN THE IMAGE. မေခွက်ကိုင်သည်", referenceAssets: [],
    negativePrompt: "No text", voiceover: "", audioNotes: "Quiet", sfx: "Cup", backgroundMusic: "Soft",
    promptLanguage: "my",
  }];

  const request = translationPrompt(draft);
  const payload = JSON.parse(request.slice(request.indexOf("\n") + 1));
  expect(payload.promptLanguage).toBeUndefined();
  expect(payload.scenes[0].shots).toBeUndefined();

  const raw: Record<string, unknown> = structuredClone(draft);
  raw.promptLanguage = "en";
  (raw.scenes as Array<Record<string, unknown>>)[0].flowPrompt = "NO TEXT IN THE IMAGE. May picks up the cup.";
  ((raw.scenes as Array<Record<string, unknown>>)[0].shots as Array<Record<string, unknown>>)[0].promptLanguage = "en";

  const english = validateTranslation(raw, draft);
  expect(english.promptLanguage).toBeUndefined();
  expect(english.scenes[0].flowPrompt).toBe("NO TEXT IN THE IMAGE. May picks up the cup.");
  expect(english.scenes[0].shots).toEqual(draft.scenes[0].shots);
  expect(english.scenes[0].shots?.[0].promptLanguage).toBe("my");

  // Also verify archive import normalizes non-"my" promptLanguage values on board and shots.
  const zip = new JSZip();
  const archivePayload = {
    format: "mm-storyboard",
    version: 1,
    project: {
      id: "lang-norm", title: "Coffee", savedAt: "2026-11-23", form, concepts: [], selectedConceptId: "",
      storyboard: {
        ...draft,
        promptLanguage: "en",
        scenes: draft.scenes.map((item, idx) => idx === 0
          ? { ...item, shots: [{ ...item.shots![0], promptLanguage: null }] }
          : item),
      },
    },
    references: [],
    assets: [],
    presets: [],
  };
  zip.file("project.json", JSON.stringify(archivePayload));
  const restored = await readArchive(new File([await zip.generateAsync({ type: "blob" })], "normalized.zip"));
  expect(restored.project.storyboard?.promptLanguage).toBeUndefined();
  expect(restored.project.storyboard?.scenes[0].shots?.[0].promptLanguage).toBeUndefined();
});

it("chains adjacent scenes in prompts and supports one-click bridge linking in BurmeseDraftEditor", () => {
  const draft = board();
  draft.promptLanguage = "my";
  draft.scenes[0].finalFrame = "မေသည် ကော်ဖီခွက်ကို လက်နှစ်ဖက်ဖြင့် ကိုင်ထားသည်";
  draft.scenes[0].handoff = "CUT";
  draft.scenes[0].transition = "Match-on-action cut";
  draft.scenes[1].locked = false;
  draft.scenes[1].openingFrame = "မေသည် ပြတင်းပေါက်ဘေးတွင် ထိုင်နေသည်";
  draft.referencePlan = [
    { id: "cafe", kind: "background", title: "Cafe", prompt: "Warm wooden cafe", sceneIds: ["one", "two"] },
  ];

  // Same-location CUT carries continuity bridge into Scene 2's image and video prompts.
  expect(sceneImagePrompt(draft.scenes[1], draft, form)).toContain("Same-location cut from Scene 1");
  expect(sceneVideoPrompt(draft.scenes[1], draft)).toContain("SCENE CONTINUITY BRIDGE (INCOMING):");
  expect(sceneInstructions(draft.scenes[0], draft)).toContain("Next scene handoff (to Scene 2): CUT (Match-on-action cut)");

  // In BurmeseDraftEditor, clicking the bridge button links Scene 1's final frame to Scene 2's opening frame as CONTINUATION.
  const onChange = vi.fn();
  render(<BurmeseDraftEditor board={draft} form={form} busy={false} onChange={onChange} onTranslate={() => {}} onSave={() => {}} onRetryReferences={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "ဒီအဆုံးပုံဖြင့် နောက် Scene အစပုံချိတ်မယ်" }));
  const updated = onChange.mock.calls[0][0] as Storyboard;
  expect(updated.scenes[0].handoff).toBe("CONTINUATION");
  expect(updated.scenes[1].openingFrame).toBe(draft.scenes[0].finalFrame);
  expect(sceneVideoPrompt(updated.scenes[0], updated)).toContain("Continuous handoff into Scene 2");
  expect(sceneVideoPrompt(updated.scenes[1], updated)).toContain("Continuous handoff from Scene 1");
});

it("migrates legacy unsupported gemini-3.8-flash in localStorage and persists fallback models", () => {
  localStorage.setItem("mm-storyboard-gemini-model", "gemini-3.8-flash");
  render(<App />);
  expect(localStorage.getItem("mm-storyboard-gemini-model")).toBe(DEFAULT_GEMINI_MODEL);

  window.dispatchEvent(new CustomEvent("gemini-model-fallback", { detail: "gemini-2.5-flash" }));
  expect(localStorage.getItem("mm-storyboard-gemini-model")).toBe("gemini-2.5-flash");
});

it("exports bilingual Myanmar + English prompts in Flow ZIP and uses translated still prompts in Quick Copy", async () => {
  const draft = board();
  draft.promptLanguage = "my";
  draft.logline = "ကော်ဖီဆိုင်ထဲက နံနက်ခင်းဇာတ်လမ်း";
  draft.referencePlan = [{ id: "may", kind: "character", title: "MAY", prompt: "အင်္ကျီအနီဝတ်ထားသောမိန်းကလေး", sceneIds: ["one"] }];
  draft.scenes[0].title = "ကော်ဖီခွက်ကိုင်ခြင်း";
  draft.scenes[0].flowPrompt = "NO TEXT IN THE IMAGE. မေက ကော်ဖီခွက်ကို ဖြည်းဖြည်းယူသည်";
  const burmeseShot = {
    id: "shot-1", shotNumber: 1, title: "ကော်ဖီခွက်အဖွင့်", purpose: "အဖွင့်ပြကွက်",
    shotSize: "Close up", cameraMovement: "Static", action: "မေက ကော်ဖီခွက်ကို ကိုင်သည်", durationSeconds: 8,
    openingFrame: "စားပွဲပေါ်က ကော်ဖီခွက်", finalFrame: "မေလက်ထဲက ကော်ဖီခွက်",
    imagePrompt: "GENERATE THE STORYBOARD IMAGE NOW. NO TEXT IN THE IMAGE. စားပွဲပေါ်က ကော်ဖီခွက်။",
    flowPrompt: "NO TEXT IN THE IMAGE. (00:00-00:08) မေက ကော်ဖီခွက်ကို ဖြည်းဖြည်းယူသည်။",
    referenceAssets: ["MAY"], negativePrompt: "No text", voiceover: "မင်္ဂလာပါ", audioNotes: "Quiet", sfx: "Cup clink", backgroundMusic: "Soft piano",
    promptLanguage: "my" as const,
  };
  const englishShotInput = {
    ...burmeseShot,
    title: "Opening cup grab", purpose: "Establish morning mood", action: "May lifts the coffee cup",
    openingFrame: "Coffee cup resting on the wooden table", finalFrame: "May holding the warm coffee cup",
    imagePrompt: "GENERATE THE STORYBOARD IMAGE NOW. NO TEXT IN THE IMAGE. English opening still of the coffee cup.",
    flowPrompt: "NO TEXT IN THE IMAGE. (00:00-00:08) May gently lifts the coffee cup in warm morning light.",
  };
  const full = materializeFullPrompts(draft, form);
  full.scenes[0].shots = [validateShotTranslation(englishShotInput, {
    ...burmeseShot,
    sourceSnapshot: shotSourceSnapshot(burmeseShot, full.scenes[0], full, form),
  })];
  const rawEnglish = structuredClone(full);
  rawEnglish.logline = "A warm morning story in a coffee shop";
  rawEnglish.referencePlan![0].prompt = "Young woman wearing a red jacket";
  rawEnglish.referencePlan![0].fullPrompt = "ENGLISH CHARACTER SHEET FOR MAY.";
  rawEnglish.scenes[0].fullImagePrompt = "ENGLISH OPENING IMAGE PROMPT FOR SCENE 1.";
  rawEnglish.scenes[0].fullVideoPrompt = "ENGLISH VIDEO PROMPT FOR SCENE 1.";
  const englishBoard = validateTranslation(rawEnglish, full);
  full.englishJson = JSON.stringify(englishBoard);
  full.englishSource = draftSource(full, form);

  // completePromptTextForExport always emits bilingual Myanmar + English when translated.
  const combined = completePromptTextForExport(full, form);
  expect(combined).toContain("MYANMAR VERSION");
  expect(combined).toContain("ENGLISH VERSION");
  expect(combined).toContain("ကော်ဖီဆိုင်ထဲက နံနက်ခင်းဇာတ်လမ်း");
  expect(combined).toContain("ENGLISH VIDEO PROMPT FOR SCENE 1.");

  // promptPackageZip includes English primary files alongside Myanmar -my.txt files and translated shots.
  const zip = await JSZip.loadAsync(await promptPackageZip(full, form));
  const completeInZip = await zip.file("complete-prompts.txt")!.async("string");
  expect(completeInZip).toContain("MYANMAR VERSION");
  expect(completeInZip).toContain("ENGLISH VERSION");
  expect(await zip.file("complete-prompts-en.txt")!.async("string")).toContain("ENGLISH VIDEO PROMPT FOR SCENE 1.");
  expect(await zip.file("complete-prompts-my.txt")!.async("string")).toContain("ကော်ဖီဆိုင်ထဲက နံနက်ခင်းဇာတ်လမ်း");
  expect(await zip.file("references/C01.txt")!.async("string")).toContain("ENGLISH CHARACTER SHEET FOR MAY.");
  expect(await zip.file("references/C01-my.txt")!.async("string")).toContain("အင်္ကျီအနီဝတ်ထားသောမိန်းကလေး");
  expect(await zip.file("scene-01/scene-image-prompt.txt")!.async("string")).toBe("ENGLISH OPENING IMAGE PROMPT FOR SCENE 1.");
  expect(await zip.file("scene-01/scene-image-prompt-my.txt")!.async("string")).toBe(full.scenes[0].fullImagePrompt);
  expect(await zip.file("scene-01/video-prompt.txt")!.async("string")).toBe("ENGLISH VIDEO PROMPT FOR SCENE 1.");
  expect(await zip.file("scene-01/video-prompt-my.txt")!.async("string")).toBe(full.scenes[0].fullVideoPrompt);
  expect(await zip.file("scene-01/shots/shot-01-image-prompt.txt")!.async("string")).toBe(englishShotInput.imagePrompt);
  expect(await zip.file("scene-01/shots/shot-01-video-prompt.txt")!.async("string")).toBe(englishShotInput.flowPrompt);
  expect(await zip.file("scene-01/shots/shot-01-image-prompt-my.txt")!.async("string")).toBe(burmeseShot.imagePrompt);
  expect(await zip.file("scene-01/shots/shot-01-video-prompt-my.txt")!.async("string")).toBe(burmeseShot.flowPrompt);
  const shotDetails = await zip.file("scene-01/shots/shot-01-details.txt")!.async("string");
  expect(shotDetails).toContain("Prompt language: ENGLISH");
  expect(shotDetails).toContain("Source review: Current");
  expect(shotDetails).toContain(englishShotInput.flowPrompt);
  expect(shotDetails).toContain("BURMESE DRAFT");
  expect(shotDetails).toContain(burmeseShot.flowPrompt);

  // ShotBreakdownStudio Quick Copy "Still prompt" copies the translated English still prompt.
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  render(<ShotBreakdownStudio board={full} form={form} assets={[]} model="gemini-test" busy={false} onChange={() => {}} onBusy={() => {}} onError={() => {}} onDownloadZip={() => {}} onSave={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "Still prompt" }));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(englishShotInput.imagePrompt));
});

it("regenerates unlocked scenes without selectedConcept and omits legacy concept cards UI", async () => {
  const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    if (String(input) === "/api/gemini/status") {
      return new Response(JSON.stringify({ configured: true, defaultModel: DEFAULT_GEMINI_MODEL, imageModel: "gemini-nano-banana-2.1" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify({
      data: {
        scene: {
          title: "Screenplay repaired",
          flowPrompt: completeRegeneratedFlowPrompt,
          sfx: "Quiet ceramic cup movement",
          backgroundMusic: "Soft understated instrumental music",
        },
      },
    }), { status: 200 });
  });
  localStorage.setItem("mm-storyboard-current", JSON.stringify({
    projectId: "no-concept-project",
    form,
    concepts: [concept],
    selectedConceptId: "",
    storyboard: board(),
    history: [],
  }));
  render(<App />);
  await waitFor(() => expect(screen.getAllByLabelText("Scene title")).toHaveLength(1));
  await waitFor(() => expect((screen.getByText("New project", { exact: false }).closest("button") as HTMLButtonElement).disabled).toBe(false));
  expect(screen.queryByText("Choose your creative direction")).toBeNull();
  expect(screen.queryByRole("button", { name: /Build this storyboard/i })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Select unlocked" }));
  fireEvent.click(screen.getByRole("button", { name: "Regenerate selected prompts" }));
  await waitFor(() => expect((screen.getAllByLabelText("Scene title")[0] as HTMLInputElement).value).toBe("Screenplay repaired"));
  expect(fetchMock.mock.calls.filter(([url]) => String(url) !== "/api/gemini/status")).toHaveLength(1);
});

it("recovers from stale tabs, replaced reference IDs, and stale storyboard pipelines without blank screens", async () => {
  const workflow: ScreenplayWorkflow = {
    choices: [{ id: "c1", title: "Coffee", screenplay: "၁။ မေကော်ဖီဆိုင်ထဲဝင်သည်\n၂။ မေကော်ဖီသောက်သည်", versions: [], sourceType: "existing" }],
    selectedId: "c1",
  };
  workflow.approvedScript = scriptSource(workflow, form);
  workflow.inventory = {
    source: scriptSource(workflow, form),
    references: [
      { id: "ref-1", kind: "character", title: "MAY", description: "အင်္ကျီအနီ" },
      { id: "ref-2", kind: "background", title: "Cafe", description: "သစ်သားစားပွဲ" },
    ],
    scenes: [{ id: "s1", title: "Scene 1", location: "Cafe", action: "Drink", dialogue: "Hi", durationSeconds: 8, referenceIds: ["ref-1", "ref-2"] }],
  };

  const { rerender } = render(
    <ScreenplayStudio value={workflow} form={form} board={null} busy={false} model="gemini-test" onChange={() => {}} onBoard={() => {}} onBusy={() => {}} onError={() => {}} />,
  );
  // Flow reference upload box was removed cleanly.
  expect(screen.queryByText(/Flow မှာထုတ်ထားသော reference ပုံတွဲရန်/)).toBeNull();
  // Select the 2nd reference, then replace inventory with brand-new reference IDs -> should show new ref card, not blank.
  fireEvent.click(screen.getByRole("button", { name: /Cafe/ }));
  expect((screen.getByLabelText("Reference 2 ဖော်ပြချက်") as HTMLTextAreaElement).value).toBe("သစ်သားစားပွဲ");

  const replacedInventoryWorkflow: ScreenplayWorkflow = {
    ...workflow,
    inventory: {
      ...workflow.inventory,
      references: [{ id: "ref-fresh", kind: "character", title: "LEO", description: "အင်္ကျီအပြာ" }],
    },
  };
  rerender(
    <ScreenplayStudio value={replacedInventoryWorkflow} form={form} board={null} busy={false} model="gemini-test" onChange={() => {}} onBoard={() => {}} onBusy={() => {}} onError={() => {}} />,
  );
  expect(screen.getByDisplayValue("LEO")).toBeTruthy();

  // Invalidate inventory by editing the form (targetDuration changed) while still on References tab -> falls back to Script tab instead of blank.
  rerender(
    <ScreenplayStudio value={replacedInventoryWorkflow} form={{ ...form, targetDuration: 45 }} board={null} busy={false} model="gemini-test" onChange={() => {}} onBoard={() => {}} onBusy={() => {}} onError={() => {}} />,
  );
  expect(screen.getByText(/ရွေးထားသောဇာတ်ညွှန်းကို ပြင်/)).toBeTruthy();

  // Rebuilding with fresh unchosen screenplays (no selectedId, no inventory) falls back to Concepts tab instead of blank.
  const freshChoices: ScreenplayWorkflow = {
    choices: [{ id: "c-new", title: "Fresh Story", screenplay: "၁။ ဇာတ်လမ်းအသစ်", versions: [] }],
    selectedId: "",
  };
  rerender(
    <ScreenplayStudio value={freshChoices} form={form} board={null} busy={false} model="gemini-test" onChange={() => {}} onBoard={() => {}} onBusy={() => {}} onError={() => {}} />,
  );
  expect(screen.getByText(/1\. Fresh Story/)).toBeTruthy();
  cleanup();

  // Restoring a project whose storyboard is stale relative to its screenplay lands on Screenplay stage, never blank Storyboard.
  localStorage.setItem("mm-storyboard-current", JSON.stringify({
    projectId: "stale-board-project",
    form,
    concepts: [],
    selectedConceptId: "",
    screenplay: workflow,
    storyboard: { ...board(), promptLanguage: "my", pipelineSource: "outdated-source" },
    history: [],
  }));
  render(<App />);
  await waitFor(() => expect(screen.getByRole("navigation", { name: "Script production workspace" })).toBeTruthy());
});

it("does not abort a newly started ComfyUI render when clearing a prior merged video URL, and still aborts on unmount", async () => {
  const workflowConfig = {
    endpoint: "http://127.0.0.1:8188",
    workflowName: "video.json",
    workflow: { "1": { class_type: "CLIPTextEncode", inputs: { text: "" } } },
    promptNodeId: "1",
    promptInputName: "text",
    negativeNodeId: "",
    negativeInputName: "text",
  };
  localStorage.setItem("mm-storyboard-comfyui-config", JSON.stringify(workflowConfig));

  const createObjectURL = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:merged-clip-1");
  const revokeObjectURL = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

  let promptCounter = 0;
  let postMergeSignal: AbortSignal | null = null;
  let holdFourthRender = false;
  let unmountSignal: AbortSignal | null = null;

  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/prompt")) {
      promptCounter += 1;
      if (promptCounter === 3) {
        postMergeSignal = init?.signal ?? null;
        // Yield a macrotask so React commits setMergedUrl("") and runs its effect cleanup before the request completes.
        await new Promise((resolve) => setTimeout(resolve, 10));
        if (init?.signal?.aborted) {
          throw new Error("Generation cancelled.");
        }
      }
      if (holdFourthRender) {
        unmountSignal = init?.signal ?? null;
        await new Promise<void>((resolve) => {
          init?.signal?.addEventListener("abort", () => resolve(), { once: true });
        });
        throw new Error("Generation cancelled.");
      }
      return new Response(JSON.stringify({ prompt_id: `job-${promptCounter}` }), { status: 200 });
    }
    if (url.includes("/history/job-")) {
      const id = url.split("/history/")[1];
      return new Response(JSON.stringify({
        [id]: { outputs: { "9": { videos: [{ filename: `${id}.mp4`, subfolder: "", type: "output" }] } } },
      }), { status: 200 });
    }
    if (url.includes("/view?")) {
      return new Response(new Uint8Array([0, 1, 2, 3]), { status: 200 });
    }
    return new Response("Not found", { status: 404 });
  });

  const unlockedBoard = { ...board(), scenes: [scene("one", false), scene("two", false)] };
  const { unmount } = render(<ComfyUIStudio scenes={unlockedBoard.scenes} storyboard={unlockedBoard} onBusyChange={() => {}} />);

  // 1. Render two clips and merge them so mergedUrl is populated.
  fireEvent.click(screen.getByRole("button", { name: /Generate unlocked scenes/i }));
  await waitFor(() => expect(screen.getByRole("button", { name: /Merge video clips/i })).toBeTruthy());
  fireEvent.click(screen.getByRole("button", { name: /Merge video clips/i }));
  await waitFor(() => expect(screen.getByRole("button", { name: /Download final MP4/i })).toBeTruthy());
  expect(createObjectURL).toHaveBeenCalledTimes(1);

  // 2. Start a new render while mergedUrl is active -> prior blob URL should be revoked, new AbortController must NOT be aborted.
  fireEvent.click(screen.getByRole("button", { name: /Render scene/i }));
  await waitFor(() => expect(screen.getByText(/Scene 1 finished/i)).toBeTruthy());
  expect(revokeObjectURL).toHaveBeenCalledWith("blob:merged-clip-1");
  expect(postMergeSignal).not.toBeNull();
  expect((postMergeSignal as unknown as AbortSignal).aborted).toBe(false);

  // 3. Unmounting during an active render still aborts the in-flight request.
  holdFourthRender = true;
  fireEvent.click(screen.getByRole("button", { name: /Render scene/i }));
  await waitFor(() => expect(unmountSignal).not.toBeNull());
  expect((unmountSignal as unknown as AbortSignal).aborted).toBe(false);
  unmount();
  expect((unmountSignal as unknown as AbortSignal).aborted).toBe(true);
});

it("validates file size and resizes Video Brief reference images locally on upload", async () => {
  const drawImage = vi.fn();
  const fillRect = vi.fn();
  const mockCtx = { fillStyle: "", fillRect, drawImage } as unknown as CanvasRenderingContext2D;
  const origCreate = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
    const el = origCreate(tag);
    if (tag === "canvas") {
      vi.spyOn(el as HTMLCanvasElement, "getContext").mockReturnValue(mockCtx);
      vi.spyOn(el as HTMLCanvasElement, "toDataURL").mockReturnValue("data:image/jpeg;base64,c21hbGw=");
    }
    return el;
  });
  const OriginalImage = globalThis.Image;
  class MockImage {
    naturalWidth = 2560;
    naturalHeight = 1440;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(_value: string) {
      queueMicrotask(() => this.onload?.());
    }
  }
  vi.stubGlobal("Image", MockImage);
  try {
    render(<App />);
    await waitFor(() => expect((screen.getByText("New project", { exact: false }).closest("button") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: /Production settings/i }));
    const input = document.querySelector('label.upload-button input[type="file"][accept="image/*"]') as HTMLInputElement;
    expect(input).toBeTruthy();

    // Oversized image (>10 MB) is rejected with clear error and not attached.
    const huge = new File([new Uint8Array(10 * 1024 * 1024 + 10)], "giant.png", { type: "image/png" });
    fireEvent.change(input, { target: { files: [huge] } });
    await waitFor(() => expect(screen.getByText(/giant\.png is larger than 10 MB/i)).toBeTruthy());
    expect(screen.queryByAltText("giant.png")).toBeNull();

    // Valid large-dimension image is resized to 1280x720 JPEG and attached cleanly.
    const valid = new File([new Uint8Array([1, 2, 3, 4])], "scene-ref.png", { type: "image/png" });
    fireEvent.change(input, { target: { files: [valid] } });
    await waitFor(() => expect(screen.getByAltText("scene-ref.png")).toBeTruthy());
    expect((screen.getByAltText("scene-ref.png") as HTMLImageElement).getAttribute("src")).toBe("data:image/jpeg;base64,c21hbGw=");
    expect(drawImage).toHaveBeenCalledWith(expect.any(MockImage), 0, 0, 1280, 720);
  } finally {
    vi.stubGlobal("Image", OriginalImage);
  }
});

it("aborts in-flight Gemini model probing when Settings is closed or Refresh models is clicked", async () => {
  const probeCalls: Array<{ model: string; signal: AbortSignal | null }> = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url === "/api/gemini/models") {
      return new Response(JSON.stringify({
        models: [
          { id: "gemini-4-hydrogen", displayName: "Gemini 4 Flash" },
          { id: "gemini-2.5-flash", displayName: "Gemini 2.5 Flash" },
          { id: "gemini-2.5-pro", displayName: "Gemini 2.5 Pro" },
        ],
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (url === "/api/gemini/probe") {
      const body = JSON.parse(String(init?.body ?? "{}")) as { model?: string };
      const signal = init?.signal ?? null;
      probeCalls.push({ model: body.model ?? "", signal });
      return await new Promise<Response>((_resolve, reject) => {
        signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
      });
    }
    return new Response("Not found", { status: 404 });
  });

  render(<App />);
  await waitFor(() => expect((screen.getByText("New project", { exact: false }).closest("button") as HTMLButtonElement).disabled).toBe(false));

  // Open Settings, wait for models to load, and start probing.
  fireEvent.click(screen.getByTitle("Gemini model settings"));
  await waitFor(() => expect((screen.getByRole("button", { name: /Check which models work/i }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole("button", { name: /Check which models work/i }));
  await waitFor(() => expect(probeCalls).toHaveLength(1));
  expect(probeCalls[0].model).toBe("gemini-4-hydrogen");
  expect(probeCalls[0].signal?.aborted).toBe(false);

  // Closing Settings aborts the active probe immediately and never probes remaining models.
  fireEvent.click(screen.getByRole("button", { name: "Close settings" }));
  await waitFor(() => expect(probeCalls[0].signal?.aborted).toBe(true));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(probeCalls).toHaveLength(1);

  // Reopen Settings, start probing again, then click Refresh models -> active probe aborts immediately.
  fireEvent.click(screen.getByTitle("Gemini model settings"));
  await waitFor(() => expect((screen.getByRole("button", { name: /Check which models work/i }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole("button", { name: /Check which models work/i }));
  await waitFor(() => expect(probeCalls).toHaveLength(2));
  expect(probeCalls[1].signal?.aborted).toBe(false);

  fireEvent.click(screen.getByRole("button", { name: /Refresh models/i }));
  await waitFor(() => expect(probeCalls[1].signal?.aborted).toBe(true));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(probeCalls).toHaveLength(2);
});

it("cleans up orphaned IndexedDB references and unshared assets when deleting a saved project while preserving shared and active images", async () => {
  const refImg = (name: string) => ({ name, mimeType: "image/jpeg", data: "aGVsbG8=", previewUrl: "data:image/jpeg;base64,aGVsbG8=" });
  await saveReferences("active-project", [refImg("active.jpg")]);
  await saveReferences("deleted-project", [refImg("deleted.jpg")]);
  await saveReferences("other-project", [refImg("other.jpg")]);
  await writeAssets([
    { ...asset, id: "orphan-asset", projectId: "deleted-project", title: "Orphan" },
    { ...asset, id: "shared-asset", projectId: "deleted-project", title: "Shared" },
    { ...asset, id: "other-asset", projectId: "other-project", title: "Other" },
  ]);

  const activeBoard = { ...board(), scenes: [{ ...scene("one"), assetIds: ["shared-asset"] }] };
  localStorage.setItem("mm-storyboard-current", JSON.stringify({
    projectId: "active-project",
    form,
    concepts: [],
    selectedConceptId: "",
    storyboard: activeBoard,
    history: [],
  }));
  localStorage.setItem("mm-storyboard-saved-projects", JSON.stringify([
    { id: "deleted-project", title: "Old Project", savedAt: "2026-11-24T00:00:00Z", form, concepts: [], selectedConceptId: "", storyboard: board() },
    { id: "active-project", title: "Active Project", savedAt: "2026-11-24T01:00:00Z", form, concepts: [], selectedConceptId: "", storyboard: activeBoard },
    { id: "other-project", title: "Other Project", savedAt: "2026-11-24T02:00:00Z", form, concepts: [], selectedConceptId: "", storyboard: null },
  ]));

  render(<App />);
  await waitFor(() => expect((screen.getByText("New project", { exact: false }).closest("button") as HTMLButtonElement).disabled).toBe(false));

  fireEvent.click(screen.getByRole("button", { name: "Open library" }));
  const dialog = screen.getByRole("dialog", { name: "Your project library" });
  const deleteButtons = within(dialog).getAllByRole("button", { name: "Delete saved project" });
  // Delete "Old Project" (first item) -> requires inline confirm, then deletes its references and orphan-asset, keeps shared-asset and other-asset.
  fireEvent.click(deleteButtons[0]);
  fireEvent.click(within(dialog).getByRole("button", { name: "Confirm delete" }));

  await waitFor(async () => {
    expect(await loadReferences("deleted-project")).toEqual([]);
    const remainingIds = (await readAssets()).map((item) => item.id);
    expect(remainingIds).not.toContain("orphan-asset");
    expect(remainingIds).toContain("shared-asset");
    expect(remainingIds).toContain("other-asset");
  });
  expect(await loadReferences("active-project")).toHaveLength(1);
  expect(await loadReferences("other-project")).toHaveLength(1);

  // Deleting the currently open project from saved projects preserves its active references and assets.
  const remainingDeleteButtons = within(dialog).getAllByRole("button", { name: "Delete saved project" });
  fireEvent.click(remainingDeleteButtons[0]);
  fireEvent.click(within(dialog).getByRole("button", { name: "Confirm delete" }));
  await waitFor(() => expect(within(dialog).queryByText("Active Project")).toBeNull());
  expect(await loadReferences("active-project")).toHaveLength(1);
  expect((await readAssets()).map((item) => item.id)).toContain("shared-asset");
});

it("records coalesced Version History checkpoints when editing in BurmeseDraftEditor and restores earlier drafts", async () => {
  const burmeseBoard: Storyboard = {
    ...board(),
    promptLanguage: "my",
    logline: "မူရင်းဇာတ်လမ်းအကျဉ်း",
    scenes: [
      { ...scene("one", false), title: "မူရင်းအခန်း ၁" },
      { ...scene("two", false), title: "မူရင်းအခန်း ၂" },
    ],
  };
  localStorage.setItem("mm-storyboard-current", JSON.stringify({
    projectId: "burmese-history-project",
    form,
    concepts: [],
    selectedConceptId: "",
    storyboard: burmeseBoard,
    history: [],
  }));

  render(<App />);
  await waitFor(() => expect(screen.getByDisplayValue("မူရင်းအခန်း ၁")).toBeTruthy());
  await waitFor(() => expect((screen.getByText("New project", { exact: false }).closest("button") as HTMLButtonElement).disabled).toBe(false));

  // Two rapid edits in Scene 1 coalesce into a single checkpoint preserving "မူရင်းအခန်း ၁".
  const titleInput = screen.getByLabelText("Scene title") as HTMLTextAreaElement;
  fireEvent.change(titleInput, { target: { value: "ပြင်ထားသောအခန်း ၁" } });
  fireEvent.change(titleInput, { target: { value: "ပြင်ထားသောအခန်း ၁ (ထပ်ပြင်)" } });
  expect(titleInput.value).toBe("ပြင်ထားသောအခန်း ၁ (ထပ်ပြင်)");

  const versionSelect = screen.getByLabelText("Storyboard version") as HTMLSelectElement;
  // 1 placeholder option + 1 coalesced checkpoint option.
  expect(versionSelect.options).toHaveLength(2);
  expect(versionSelect.options[1].textContent).toContain("Before editing Burmese draft scene 1");

  // Editing Project Bible creates a separate checkpoint.
  fireEvent.click(screen.getByRole("button", { name: "Project bible" }));
  fireEvent.change(screen.getByDisplayValue("မူရင်းဇာတ်လမ်းအကျဉ်း"), { target: { value: "ဇာတ်လမ်းအကျဉ်းအသစ်" } });
  expect(versionSelect.options).toHaveLength(3);
  expect(versionSelect.options[1].textContent).toContain("Before editing Burmese draft");

  // Restoring the earliest checkpoint restores Scene 1's original Burmese title.
  const firstCheckpointId = versionSelect.options[2].value;
  fireEvent.change(versionSelect, { target: { value: firstCheckpointId } });
  fireEvent.click(screen.getByRole("button", { name: "Restore version" }));
  fireEvent.click(screen.getByRole("button", { name: "Scenes" }));
  await waitFor(() => expect((screen.getByLabelText("Scene title") as HTMLTextAreaElement).value).toBe("မူရင်းအခန်း ၁"));
});

it("wires the header Gemini status badge to live /api/gemini/status responses", async () => {
  const fetchSpy = vi.spyOn(globalThis, "fetch");

  // 1. Server reports configured: true -> "Gemini ready" with .online class.
  fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({
    configured: true,
    defaultModel: DEFAULT_GEMINI_MODEL,
    imageModel: "gemini-nano-banana-2.1",
  }), { status: 200, headers: { "Content-Type": "application/json" } }));
  const first = render(<App />);
  await waitFor(() => expect(screen.getByTitle("Gemini model settings").textContent).toBe("Gemini ready"));
  expect(screen.getByTitle("Gemini model settings").className).toContain("online");
  first.unmount();

  // 2. Server reports configured: false -> "Gemini key needed" with .offline class.
  fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({
    configured: false,
    defaultModel: DEFAULT_GEMINI_MODEL,
    imageModel: "gemini-nano-banana-2.1",
  }), { status: 200, headers: { "Content-Type": "application/json" } }));
  const second = render(<App />);
  await waitFor(() => expect(screen.getByTitle("Gemini model settings").textContent).toBe("Gemini key needed"));
  expect(screen.getByTitle("Gemini model settings").className).toContain("offline");
  second.unmount();

  // 3. Server unreachable -> "Gemini offline" with .offline class.
  fetchSpy.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  render(<App />);
  await waitFor(() => expect(screen.getByTitle("Gemini model settings").textContent).toBe("Gemini offline"));
  expect(screen.getByTitle("Gemini model settings").className).toContain("offline");
});

it("does not render Assets Library controls anywhere in the studio navigation or storyboard inspector", async () => {
  localStorage.setItem("mm-storyboard-current", JSON.stringify({
    projectId: "no-assets-library",
    form,
    concepts: [],
    selectedConceptId: "",
    storyboard: board(),
    history: [],
  }));

  render(<App />);
  await waitFor(() => expect((screen.getByText("New project", { exact: false }).closest("button") as HTMLButtonElement).disabled).toBe(false));

  expect(screen.queryByRole("button", { name: "Assets" })).toBeNull();
  expect(screen.queryByRole("button", { name: /Generate scene images/i })).toBeNull();
  expect(screen.queryByRole("button", { name: /Asset studio/i })).toBeNull();
  expect(screen.queryByRole("complementary", { name: "Scene inspector" })).toBeNull();
  expect(screen.queryByRole("button", { name: /Open Asset Library/i })).toBeNull();
  expect(screen.queryByText(/Add a character or location in Asset Studio/i)).toBeNull();
});

it("passes freshly regenerated Scene 1 state to Scene 2 during batch regenerate, clears stale full prompts, and links scenes from Storyboard bridge", async () => {
  const s1: Scene = {
    ...scene("s1", false),
    sceneNumber: 1,
    title: "Enter cafe",
    finalFrame: "Old Scene 1 ending",
    sfx: "Soft cafe door chime",
    backgroundMusic: "Warm acoustic guitar",
    fullVideoPrompt: "STALE_OLD_FULL_VIDEO_PROMPT",
    fullImagePrompt: "STALE_OLD_FULL_IMAGE_PROMPT",
    handoff: "CONTINUATION",
  };
  const s2: Scene = {
    ...scene("s2", false),
    sceneNumber: 2,
    title: "Order coffee",
    openingFrame: "Old Scene 2 opening",
    sfx: "Espresso steam hiss",
    backgroundMusic: "Warm acoustic guitar",
    flowPrompt: "NO TEXT IN THE IMAGE.\n(00:00-00:04) Old Scene 2 opening.\n(00:04-00:08) Barista nods.\nOpening frame: Old Scene 2 opening.\nFinal frame: Barista hands cup.",
    handoff: "CUT",
  };
  const twoSceneBoard: Storyboard = { ...board(), scenes: [s1, s2] };
  localStorage.setItem("mm-storyboard-current", JSON.stringify({
    projectId: "chain-batch-project",
    form,
    concepts: [],
    selectedConceptId: "",
    storyboard: twoSceneBoard,
    history: [],
  }));

  const promptsSent: string[] = [];
  const validLongPrompt = (opening: string, ending: string) =>
    "NO TEXT IN THE IMAGE. (00:00-00:04) " + opening + " with calm natural cinematic movement, clear posture, warm morning cafe sunlight streaming across the wooden counter and brick walls, consistent wardrobe and facial expression, steady medium composition without hard cuts, natural breathing, gentle dust motes floating in golden window light, realistic hand placement on the ceramic surface, shallow cinematic depth of field. (00:04-00:08) Slow gentle push-in continuing smoothly to " + ending + " while preserving hands, fingers, ceramic cup geometry, warm cafe background depth, ambient room tone, soft acoustic warmth, and steady lighting direction across the entire continuous frame from start to finish. Opening frame: " + opening + ". Final frame: " + ending + ".";

  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
    if (url.includes("/api/gemini/status")) {
      return new Response(JSON.stringify({ configured: true, defaultModel: DEFAULT_GEMINI_MODEL, imageModel: "gemini-nano-banana-2.1" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (url.includes("/api/gemini/generate-json")) {
      const body = JSON.parse(String(init?.body || "{}"));
      promptsSent.push(String(body.prompt || ""));
      const isFirst = promptsSent.length === 1;
      const updated = isFirst
        ? { ...s1, finalFrame: "FRESH_SCENE_1_ENDING_WITH_RED_CUP", flowPrompt: validLongPrompt("May enters cafe", "FRESH_SCENE_1_ENDING_WITH_RED_CUP"), handoff: "CONTINUATION" }
        : { ...s2, openingFrame: "FRESH_SCENE_1_ENDING_WITH_RED_CUP", finalFrame: "May sips coffee", flowPrompt: validLongPrompt("FRESH_SCENE_1_ENDING_WITH_RED_CUP", "May sips coffee"), handoff: "CUT" };
      return new Response(JSON.stringify({ data: { scene: updated } }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
  });

  render(<App />);
  await waitFor(() => expect(screen.getByDisplayValue("Enter cafe")).toBeTruthy());
  await waitFor(() => expect((screen.getByText("New project", { exact: false }).closest("button") as HTMLButtonElement).disabled).toBe(false));

  // Run batch regenerate across Scene 1 -> Scene 2.
  fireEvent.click(screen.getByRole("button", { name: "Improve all unlocked prompts" }));

  await waitFor(() => expect(promptsSent).toHaveLength(2));
  // Scene 2's repair prompt MUST see Scene 1's newly regenerated finalFrame, not the stale one.
  expect(promptsSent[1]).toContain("FRESH_SCENE_1_ENDING_WITH_RED_CUP");
  expect(promptsSent[1]).not.toContain("Old Scene 1 ending");

  // Stale fullVideoPrompt on Scene 1 must be cleared so Complete Flow prompt reflects the new regenerated prompt.
  await waitFor(() => expect((screen.getByLabelText("Complete Flow prompt 1") as HTMLTextAreaElement).value).toContain("FRESH_SCENE_1_ENDING_WITH_RED_CUP"));
  expect((screen.getByLabelText("Complete Flow prompt 1") as HTMLTextAreaElement).value).not.toContain("STALE_OLD_FULL_VIDEO_PROMPT");

  // Switch to Scene 2 and verify Storyboard Continuity Bridge links from Scene 1's final frame.
  fireEvent.click(screen.getByRole("button", { name: "Select storyboard scene 2" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Link from Scene 1 final frame" })).toBeTruthy());
  fireEvent.click(screen.getByRole("button", { name: "Link from Scene 1 final frame" }));
  await waitFor(() => expect(screen.getByText(/Scene 1 final frame linked to Scene 2 opening frame/i)).toBeTruthy());
});

it("skips re-translating already-translated Step 2 references, stops model checks on first ready model, and batches 3+ scene regeneration into 1 API call", async () => {
  const { collectPretranslatedReferences, referenceTranslationSource } = await import("./lib/draftTranslation");

  // 1. Verify pre-translated Step 2 references are omitted from Step 3 translation payload and merged back cleanly.
  const refItem = { id: "ref-may", kind: "character" as const, title: "MAY", description: "ဆံပင်ရှည်၊ အဖြူရောင်အင်္ကျီ" };
  const refSource = referenceTranslationSource(refItem, form);
  const screenplayWithEnglishRef = {
    choices: [{ id: "c1", title: "Coffee", screenplay: "၁။ မေကော်ဖီသောက်သည်", versions: [] }],
    selectedId: "c1",
    inventory: {
      source: "src",
      references: [{ ...refItem, englishDescription: "PRETRANSLATED_ENGLISH_MAY_SHEET", englishSource: refSource }],
      scenes: [{ id: "one", title: "Cup", location: "Cafe", action: "Lift cup", dialogue: "Hello", durationSeconds: 8, referenceIds: ["ref-may"] }],
    },
  };
  const draftBoard: Storyboard = materializeFullPrompts({
    ...board(),
    promptLanguage: "my",
    referencePlan: [{ id: "ref-may", kind: "character", title: "MAY", prompt: refItem.description, sceneIds: ["one"] }],
    scenes: [scene("one", false)],
  }, form);

  const pretranslated = collectPretranslatedReferences(draftBoard, screenplayWithEnglishRef, form);
  expect(pretranslated).toEqual({ "ref-may": "PRETRANSLATED_ENGLISH_MAY_SHEET" });
  const promptText = translationPrompt(draftBoard, pretranslated);
  expect(promptText).toContain("1 already-translated reference(s) were omitted");
  expect(promptText).toContain('"referencePlan":[]');

  const merged = validateTranslation({
    ...draftBoard,
    referencePlan: [],
    scenes: [{ ...draftBoard.scenes[0], title: "Cup EN", fullImagePrompt: "EN opening", fullVideoPrompt: "EN video" }],
  }, draftBoard, pretranslated);
  expect(merged.referencePlan?.[0].fullPrompt).toBe("PRETRANSLATED_ENGLISH_MAY_SHEET");

  // 2. Verify 3+ unlocked scenes regenerate in ONE batched API call + Settings check stops on first ready model.
  const validLongPrompt = (label: string) =>
    "NO TEXT IN THE IMAGE. (00:00-00:04) " + label + " opening beat with calm natural cinematic movement, clear posture, warm morning sunlight across the wooden table, consistent wardrobe and expression, steady medium framing, realistic hand placement on the ceramic cup, shallow cinematic depth of field. (00:04-00:08) Clean reaction cut to an intimate close-up completing " + label + " smoothly while preserving hands, fingers, ceramic cup geometry, warm cafe background depth, ambient room tone, and steady lighting direction across the frame. Opening frame: " + label + " start. Final frame: " + label + " end.";

  const s1 = { ...scene("s1", false), sceneNumber: 1, title: "Scene 1", sfx: "Ambient hum", backgroundMusic: "Soft guitar" };
  const s2 = { ...scene("s2", false), sceneNumber: 2, title: "Scene 2", sfx: "Cup clink", backgroundMusic: "Soft guitar" };
  const s3 = { ...scene("s3", false), sceneNumber: 3, title: "Scene 3", sfx: "Gentle laugh", backgroundMusic: "Soft guitar" };
  localStorage.setItem("mm-storyboard-current", JSON.stringify({
    projectId: "batch-3-scenes",
    form,
    concepts: [],
    selectedConceptId: "",
    storyboard: { ...board(), scenes: [s1, s2, s3] },
    history: [],
  }));

  const generateCalls: string[] = [];
  const probedModels: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
    if (url.includes("/api/gemini/status")) {
      return new Response(JSON.stringify({ configured: true, defaultModel: DEFAULT_GEMINI_MODEL, imageModel: "gemini-nano-banana-2.1" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (url.includes("/api/gemini/models")) {
      return new Response(JSON.stringify({
        models: [
          { id: "gemini-4-hydrogen", displayName: "Gemini 4 Flash" },
          { id: "gemini-2.5-flash", displayName: "Gemini 2.5 Flash" },
          { id: "gemini-2.5-pro", displayName: "Gemini 2.5 Pro" },
          { id: "gemini-2.0-flash", displayName: "Gemini 2.0 Flash" },
          { id: "gemini-1.5-pro", displayName: "Gemini 1.5 Pro" },
        ],
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (url.includes("/api/gemini/probe")) {
      const body = JSON.parse(String(init?.body || "{}")) as { model?: string };
      probedModels.push(body.model || "");
      return new Response(JSON.stringify({ modelId: body.model, displayName: body.model, status: "ready", message: "OK", durationMs: 12 }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (url.includes("/api/gemini/generate-json")) {
      generateCalls.push(String(init?.body || ""));
      return new Response(JSON.stringify({
        data: {
          scenes: [
            { ...s1, flowPrompt: validLongPrompt("BATCH_S1"), openingFrame: "BATCH_S1 start", finalFrame: "BATCH_S1 end" },
            { ...s2, flowPrompt: validLongPrompt("BATCH_S2"), openingFrame: "BATCH_S2 start", finalFrame: "BATCH_S2 end" },
            { ...s3, flowPrompt: validLongPrompt("BATCH_S3"), openingFrame: "BATCH_S3 start", finalFrame: "BATCH_S3 end" },
          ],
        },
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
  });

  render(<App />);
  await waitFor(() => expect(screen.getByDisplayValue("Scene 1")).toBeTruthy());
  await waitFor(() => expect((screen.getByText("New project", { exact: false }).closest("button") as HTMLButtonElement).disabled).toBe(false));

  // Verify clean 3-step primary navigation (Video brief, Screenplay / refs, Scene prompts) without extra Split shots clutter.
  const navButtons = screen.getByRole("navigation", { name: "Production stages" }).querySelectorAll("button");
  expect(navButtons).toHaveLength(3);
  expect(screen.queryByRole("button", { name: "Split shots" })).toBeNull();

  // Regenerate all 3 unlocked scenes -> must use ONE single batched generate-json API call.
  fireEvent.click(screen.getByRole("button", { name: "Improve all unlocked prompts" }));
  await waitFor(() => expect(screen.getByText(/3 scene\(s\) updated; 0 failed/i)).toBeTruthy());
  expect(generateCalls).toHaveLength(1);

  // Open Settings and check models -> stops after 1 probe because selected model is ready.
  fireEvent.click(screen.getByTitle("Gemini model settings"));
  await waitFor(() => expect((screen.getByRole("button", { name: /Check which models work/i }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole("button", { name: /Check which models work/i }));
  await waitFor(() => expect(screen.getByText(/stopped early to save API quota/i)).toBeTruthy());
  expect(probedModels).toEqual(["gemini-4-hydrogen"]);
});

it("switches the entire tool UI between English and Myanmar and persists selection", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ configured: true, defaultModel: DEFAULT_GEMINI_MODEL, imageModel: "gemini-nano-banana-2.1" }), { status: 200, headers: { "Content-Type": "application/json" } }),
  );
  const view = render(<App />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Write 3 Burmese screenplays" })).toBeTruthy());
  expect(screen.getByRole("button", { name: "EN" }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByRole("button", { name: "မြန်မာ" }).getAttribute("aria-pressed")).toBe("false");

  fireEvent.click(screen.getByRole("button", { name: "မြန်မာ" }));
  expect(screen.getByRole("button", { name: "မြန်မာဇာတ်ညွှန်း ၃ မျိုးရေးပေး" })).toBeTruthy();
  expect(screen.getByRole("button", { name: /ဗီဒီယိုအကျဉ်း/ })).toBeTruthy();
  expect(screen.getByRole("button", { name: /ပရောဂျက်အသစ်/ })).toBeTruthy();
  expect(localStorage.getItem("mm-storyboard-ui-lang")).toBe("my");

  // Reloading keeps Myanmar selected.
  view.unmount();
  render(<App />);
  await waitFor(() => expect(screen.getByRole("button", { name: "မြန်မာဇာတ်ညွှန်း ၃ မျိုးရေးပေး" })).toBeTruthy());
  expect(screen.getByRole("button", { name: "မြန်မာ" }).getAttribute("aria-pressed")).toBe("true");

  // Switching back to EN updates UI and localStorage.
  fireEvent.click(screen.getByRole("button", { name: "EN" }));
  expect(screen.getByRole("button", { name: "Write 3 Burmese screenplays" })).toBeTruthy();
  expect(localStorage.getItem("mm-storyboard-ui-lang")).toBe("en");
});


it("automatically merges consecutive scenes sharing background, framing, and narrative beat on generation and via workspace streamlining", async () => {
  const s1: Scene = {
    ...scene("sc-1", false),
    sceneNumber: 1,
    title: "Coffee pour",
    durationSeconds: 4,
    objective: "Show May enjoying morning coffee",
    visualDescription: "Warm sunlit wooden cafe counter",
    shotSize: "Medium close-up",
    cameraMovement: "Static",
    lighting: "Warm morning sunlight",
    backgroundAngle: "A",
    openingFrame: "May reaches for the cup",
    finalFrame: "May lifts the cup halfway",
    handoff: "CONTINUATION",
  };
  const s2: Scene = {
    ...s1,
    id: "sc-2",
    sceneNumber: 2,
    title: "Coffee pour continued",
    objective: "Continue May enjoying morning coffee",
    openingFrame: "May lifts the cup halfway",
    finalFrame: "May smiles with the cup",
    handoff: "CUT",
  };

  const mergeBoard: Storyboard = {
    ...board(),
    promptLanguage: "my",
    referencePlan: [
      { id: "bg-cafe", kind: "background", title: "Cafe", prompt: "Warm cafe", sceneIds: ["sc-1", "sc-2"] },
    ],
    scenes: [s1, s2],
  };

  localStorage.setItem("mm-storyboard-current", JSON.stringify({
    projectId: "merge-ui-test",
    form: { ...form, clipDuration: 4, targetDuration: 8 },
    concepts: [],
    selectedConceptId: "",
    storyboard: mergeBoard,
    history: [],
  }));

  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
    if (url.includes("/api/gemini/status")) {
      return new Response(JSON.stringify({ configured: true, defaultModel: DEFAULT_GEMINI_MODEL, imageModel: "gemini-nano-banana-2.1" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
  });

  render(<App />);
  await waitFor(() => expect((screen.getByText("New project", { exact: false }).closest("button") as HTMLButtonElement).disabled).toBe(false));
  const mergeBtn = screen.getByRole("button", { name: /Merge consecutive similar scenes \(2 → 1\)/ });
  fireEvent.click(mergeBtn);
  await waitFor(() => expect(screen.queryByRole("button", { name: /Merge consecutive similar scenes/ })).toBeNull());
  expect(screen.getAllByText("8s").length).toBeGreaterThan(0);
  expect(screen.getByRole("button", { name: /SCENE 01/i })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /SCENE 02/i })).toBeNull();

  cleanup();

  // Verify ScreenplayStudio automatically merges redundant consecutive scenes on Generate Scene Prompts
  const workflow: ScreenplayWorkflow = {
    choices: [{ id: "c1", title: "Coffee", screenplay: "၁။ မေ\n၂။ မေ", versions: [] }],
    selectedId: "c1",
  };
  const fourSecForm = { ...form, clipDuration: 4, targetDuration: 8 };
  workflow.approvedScript = scriptSource(workflow, fourSecForm);
  workflow.inventory = {
    source: scriptSource(workflow, fourSecForm),
    references: [{ id: "bg-cafe", kind: "background", title: "Cafe", description: "Warm cafe" }],
    scenes: [
      { id: "sc-1", title: "Coffee pour", location: "Cafe", action: "May holds cup", dialogue: "Good morning", durationSeconds: 4, referenceIds: ["bg-cafe"] },
      { id: "sc-2", title: "Coffee pour continued", location: "Cafe", action: "May holds cup", dialogue: "So fresh", durationSeconds: 4, referenceIds: ["bg-cafe"] },
    ],
  };
  workflow.approvedInventory = inventorySource(workflow, fourSecForm);

  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
    data: {
      ...mergeBoard,
      scenes: [s1, s2],
    },
  }), { status: 200, headers: { "Content-Type": "application/json" } }));

  const onBoard = vi.fn();
  render(<ScreenplayStudio value={workflow} form={fourSecForm} board={null} busy={false} model={DEFAULT_GEMINI_MODEL} uiLang="en" onChange={() => {}} onBoard={onBoard} onBusy={() => {}} onError={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "Generate Scene Prompts" }));
  await waitFor(() => expect(onBoard).toHaveBeenCalledOnce());
  const generated = onBoard.mock.calls[0][0] as Storyboard;
  expect(generated.scenes).toHaveLength(1);
  expect(generated.scenes[0].durationSeconds).toBe(8);
  expect(generated.scenes[0].voiceover).toContain("Good morning");
  expect(generated.scenes[0].voiceover).toContain("So fresh");
});

it("enforces scroll-stopping Scene 1 hooks across screenplay generation, repair, and storyboard prompts", () => {
  const prompt = screenplayRequest(form);
  expect(prompt).toContain("SCROLL-STOPPING SCENE 1 HOOK");
  expect(prompt).toContain("Choice 1 — Visual Contrast / In-Media-Res Hook");
  expect(prompt).toContain("Choice 2 — Curiosity Gap / Myth-Busting Hook");
  expect(prompt).toContain("Choice 3 — Relatable Conflict / Emotional Tension Hook");
  expect(prompt).toContain("NEVER open Scene 1 with a generic greeting");

  const repair = screenplayRepairRequest(form, [{ title: "Draft 1", screenplay: "၁။ မေ" }], [0]);
  expect(repair).toContain("scroll-stopping opening hook");

  const wf: ScreenplayWorkflow = {
    choices: [{ id: "c1", title: "Coffee", screenplay: "၁။ မေ", versions: [] }],
    selectedId: "c1",
  };
  wf.approvedScript = scriptSource(wf, form);
  wf.inventory = {
    source: scriptSource(wf, form),
    references: [],
    scenes: [{ id: "s1", title: "Hook", location: "Cafe", action: "Splash", dialogue: "Wait!", durationSeconds: 8, referenceIds: [] }],
  };
  wf.approvedInventory = inventorySource(wf, form);
  const scenePrompt = approvedSceneRequest(wf, form);
  expect(scenePrompt).toContain("Treat Scene 1 as the visual hook clip");
});

it("shows live working banner, header activity badge, elapsed timer, and active button text while generating screenplays", async () => {
  let resolveFetch: ((res: Response) => void) | undefined;
  vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
    const url = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
    if (url.includes("/api/gemini/status")) {
      return Promise.resolve(new Response(JSON.stringify({ configured: true, defaultModel: DEFAULT_GEMINI_MODEL, imageModel: "gemini-nano-banana-2.1" }), { status: 200, headers: { "Content-Type": "application/json" } }));
    }
    return new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });
  });

  render(<App />);
  await waitFor(() => expect((screen.getByText("Write 3 Burmese screenplays").closest("button") as HTMLButtonElement).disabled).toBe(false));

  const topicInput = screen.getByPlaceholderText("Describe your video topic...");
  fireEvent.change(topicInput, { target: { value: "Cozy morning coffee shop story" } });

  fireEvent.click(screen.getByRole("button", { name: "Write 3 Burmese screenplays" }));

  await waitFor(() => expect(screen.getByText("Writing 3 Burmese screenplays…")).toBeTruthy());
  expect(screen.getByText(/Working · \d+s/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Writing screenplays…" }).hasAttribute("disabled")).toBe(true);
  expect(document.querySelector(".working-alert")).toBeTruthy();
  expect(document.querySelector(".cinema-working-badge")).toBeTruthy();

  resolveFetch?.(new Response(JSON.stringify({ error: { message: "Test complete abort" } }), { status: 500, headers: { "Content-Type": "application/json" } }));

  await waitFor(() => expect(document.querySelector(".working-alert")).toBeNull());
  expect(document.querySelector(".cinema-working-badge")).toBeNull();
  expect(screen.getByRole("button", { name: "Write 3 Burmese screenplays" })).toBeTruthy();
});

it("shows active extracting state and clears cleanly in ScreenplayStudio when busy changes", async () => {
  let resolveExtract: ((res: Response) => void) | undefined;
  vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise<Response>((resolve) => {
    resolveExtract = resolve;
  }));

  const wf: ScreenplayWorkflow = {
    choices: [{ id: "c1", title: "Coffee", screenplay: "၁။ မေ\n၂။ မေ", versions: [] }],
    selectedId: "c1",
  };
  const fourSecForm = { ...form, clipDuration: 4, targetDuration: 8 };
  const onBusy = vi.fn();

  function Harness() {
    const [value, setValue] = React.useState(wf);
    const [busyTask, setBusyTask] = React.useState<string | null>(null);
    return (
      <ScreenplayStudio
        value={value}
        form={fourSecForm}
        board={null}
        busy={Boolean(busyTask)}
        busyTask={busyTask}
        model={DEFAULT_GEMINI_MODEL}
        uiLang="en"
        onChange={setValue}
        onBoard={() => {}}
        onBusy={(next) => { setBusyTask(next); onBusy(next); }}
        onError={() => {}}
      />
    );
  }

  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: "Approve script & extract references" }));

  await waitFor(() => expect(screen.getByRole("button", { name: "Extracting scenes & references…" })).toBeTruthy());
  expect(onBusy).toHaveBeenCalledWith("inventory");

  resolveExtract?.(new Response(JSON.stringify({ error: { message: "Done" } }), { status: 500, headers: { "Content-Type": "application/json" } }));
  await waitFor(() => expect(onBusy).toHaveBeenLastCalledWith(null));
});

it("offers 1-click switch to Gemini 3.5 Flash on timeout errors and notifies on automatic backup recovery", async () => {
  localStorage.setItem("mm-storyboard-gemini-model", "gemini-4-hydrogen");
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url === "/api/gemini/status") {
      return new Response(JSON.stringify({ configured: true, defaultModel: DEFAULT_GEMINI_MODEL, imageModel: "gemini-nano-banana-2.1" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify({
      error: "Gemini request timed out after 120s. Please try again or choose a faster model in Settings.",
    }), { status: 500, headers: { "Content-Type": "application/json" } });
  });

  render(<App />);
  await waitFor(() => expect((screen.getByText("New project", { exact: false }).closest("button") as HTMLButtonElement).disabled).toBe(false));

  fireEvent.change(screen.getByPlaceholderText("Describe your video topic..."), { target: { value: "Morning tea" } });
  fireEvent.click(screen.getByRole("button", { name: "Write 3 Burmese screenplays" }));

  const switchButton = await screen.findByRole("button", { name: "Switch to Gemini 3.5 Flash" });
  fireEvent.click(switchButton);

  expect(localStorage.getItem("mm-storyboard-gemini-model")).toBe("gemini-3.5-flash");
  expect(screen.getByText(/Switched to Gemini 3\.5 Flash/i)).toBeTruthy();

  window.dispatchEvent(new CustomEvent("gemini-model-recovered", {
    detail: { requestedModel: "gemini-4-hydrogen", modelUsed: "gemini-3.5-flash", reason: "timeout" },
  }));
  await waitFor(() => expect(screen.getByText(/gemini-4-hydrogen timed out, so the request completed automatically using gemini-3\.5-flash/i)).toBeTruthy());
});

it("generates both Burmese drafts and ready English Flow prompts in single API calls across extraction, scenes (including auto-merge), and B-Rolls", async () => {
  const { applyGeneratedBRollsToBoard } = await import("./lib/bRoll");
  const eightSecForm: VideoForm = { ...form, targetDuration: 16, clipDuration: 8 };
  const initialWorkflow: ScreenplayWorkflow = {
    choices: [{
      id: "choice-1",
      title: "Morning Coffee",
      screenplay: [
        "၁။ INT. CAFE - MORNING",
        "မေသည် ပြတင်းပေါက်ဘေးရှိ သစ်သားစားပွဲတွင် ကော်ဖီခွက်ကို မကိုင်လိုက်ပြီး မနက်ခင်းအလင်းရောင်ထဲတွင် ပြုံးနေသည်။ " + "ကော်ဖီနံ့သင်းပျံ့နေပြီး ဆိုင်ထဲတိတ်ဆိတ်အေးချမ်းနေသည်။",
        "မေ: မင်္ဂလာမနက်ခင်းပါ",
        "SFX: ခွက်သံ",
        "၂။ INT. STREET - DAY",
        "မေသည် ကော်ဖီဆိုင်အပြင်ဘက် လမ်းမပေါ်သို့ ထွက်လာပြီး နေရောင်ခြည်အောက်တွင် တက်ကြွစွာ လမ်းလျှောက်သွားသည်။ " + "မနက်ခင်းမြို့ပြမြင်ကွင်းက လန်းဆန်းတက်ကြွနေသည်။",
        "မေ: ဒီနေ့တော့ အလုပ်တွေ အောင်မြင်မှာပါ",
        "SFX: မြို့ပြအသံ",
      ].join("\n"),
      versions: [],
    }],
    selectedId: "choice-1",
  };

  let callCount = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    callCount++;
    if (callCount === 1) {
      // Single Step 2 inventory call returns Burmese + concise English reference descriptions
      return new Response(JSON.stringify({
        data: {
          references: [
            {
              id: "may",
              kind: "character",
              title: "MAY",
              description: "ဆံပင်ရှည် အနီရောင်ဂျာကင်ဝတ် မိန်းကလေး",
              englishDescription: "Young Burmese woman with shoulder-length black hair wearing a crimson jacket",
            },
            {
              id: "cafe",
              kind: "background",
              title: "ကော်ဖီဆိုင်",
              description: "ပြတင်းပေါက်ကျယ်နှင့် သစ်သားစားပွဲပါ ကော်ဖီဆိုင်",
              englishDescription: "Warm sunlit wooden cafe interior with wide glass window",
            },
          ],
          scenes: [
            { id: "sc-1", title: "မနက်ခင်းကော်ဖီ", location: "ကော်ဖီဆိုင်", action: "မေကော်ဖီခွက်ကိုမသည်", dialogue: "မင်္ဂလာမနက်ခင်းပါ", durationSeconds: 8, referenceIds: ["may", "cafe"] },
            { id: "sc-2", title: "လမ်းထွက်ခြင်း", location: "လမ်းမ", action: "မေလမ်းလျှောက်သွားသည်", dialogue: "ဒီနေ့တော့ အလုပ်တွေ အောင်မြင်မှာပါ", durationSeconds: 8, referenceIds: ["may"] },
          ],
        },
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    // Single Step 3 storyboard call returns Burmese + parallel *En fields
    const promptBody = JSON.parse(String(init?.body || "{}")) as { prompt: string };
    const inv = JSON.parse(promptBody.prompt.split("\n").at(-1)!);
    const [id1, id2] = inv.scenes.map((s: { id: string }) => s.id);
    const [refMay, refCafe] = inv.references.map((r: { id: string }) => r.id);
    return new Response(JSON.stringify({
      data: {
        projectTitle: "မနက်ခင်းကော်ဖီ",
        projectTitleEn: "Morning Coffee",
        logline: "မေ၏ နွေးထွေးသော မနက်ခင်း",
        loglineEn: "May's warm morning routine",
        visualBible: "နွေးထွေးသော ရုပ်ရှင်အလင်း",
        visualBibleEn: "Warm cinematic morning realism",
        continuityRules: ["အနီရောင်ဂျာကင် တစ်သမတ်တည်းထားပါ"],
        continuityRulesEn: ["Keep May's crimson jacket consistent"],
        globalNegativePrompt: "စာသားမပါစေရ",
        globalNegativePromptEn: "No text, watermarks or extra fingers",
        productionNotes: ["9:16 ဒေါင်လိုက်"],
        productionNotesEn: ["9:16 vertical"],
        referenceEn: [
          { id: refMay, title: "MAY", prompt: "Young Burmese woman wearing a crimson jacket" },
          { id: refCafe, title: "Sunlit Cafe", prompt: "Warm wooden cafe interior beside wide glass window" },
        ],
        scenes: [
          {
            ...scene(id1),
            sceneNumber: 1,
            title: "မနက်ခင်းကော်ဖီ",
            titleEn: "Morning Coffee",
            objective: "မနက်ခင်းအဖွင့်ပြရန်",
            objectiveEn: "Hook with warm coffee moment",
            visualDescription: "သစ်သားစားပွဲနှင့် ပြတင်းပေါက်ဘေး",
            visualDescriptionEn: "Wooden table beside sunlit cafe window",
            shotSize: "Medium close-up",
            shotSizeEn: "Medium close-up",
            cameraMovement: "Slow push-in",
            cameraMovementEn: "Slow push-in",
            lighting: "Warm daylight",
            lightingEn: "Warm morning window daylight",
            mood: "Cozy",
            moodEn: "Cozy and inviting",
            action: "မေကော်ဖီခွက်ကိုမသည်",
            actionEn: "May lifts ceramic coffee cup",
            flowPrompt: "NO TEXT IN THE IMAGE.\n(00:00-00:08) မေကော်ဖီခွက်ကိုမသည်။\nOpening frame: ခွက်စားပွဲပေါ်\nFinal frame: ခွက်ကိုကိုင်ပြုံး",
            flowPromptEn: "NO TEXT IN THE IMAGE.\n(00:00-00:08) Medium close-up slow push-in as MAY lifts ceramic cup.\nOpening frame: Ceramic cup on wooden table.\nFinal frame: MAY smiles holding cup.",
            openingFrame: "ခွက်စားပွဲပေါ်",
            openingFrameEn: "Ceramic cup on wooden table",
            finalFrame: "ခွက်ကိုကိုင်ပြုံး",
            finalFrameEn: "MAY smiles holding cup",
            audioNotes: "တိတ်ဆိတ်",
            audioNotesEn: "Quiet cafe tone",
            transition: "Cut",
            transitionEn: "Cut to sunny street",
            negativePrompt: "စာသားမပါ",
            negativePromptEn: "No text",
            sfx: "ခွက်သံ",
            sfxEn: "Ceramic clink",
            backgroundMusic: "ဂီတာ",
            backgroundMusicEn: "Soft acoustic guitar",
            handoff: "CUT",
            backgroundAngle: "A",
          },
          {
            ...scene(id2),
            sceneNumber: 2,
            title: "လမ်းထွက်ခြင်း",
            titleEn: "Stepping Outside",
            objective: "နေရောင်ထဲထွက်ပြရန်",
            objectiveEn: "Show May walking briskly outside",
            visualDescription: "နေသာသော လမ်းမ",
            visualDescriptionEn: "Bright outdoor sidewalk in morning light",
            shotSize: "Wide shot",
            shotSizeEn: "Wide tracking shot",
            cameraMovement: "Track forward",
            cameraMovementEn: "Smooth tracking forward",
            lighting: "Bright sunlight",
            lightingEn: "Crisp outdoor sunlight",
            mood: "Energetic",
            moodEn: "Bright and energetic",
            action: "မေလမ်းလျှောက်သွားသည်",
            actionEn: "May walks confidently down the sidewalk",
            flowPrompt: "NO TEXT IN THE IMAGE.\n(00:00-00:08) မေလမ်းလျှောက်သွားသည်။\nOpening frame: ဆိုင်တံခါးဝ\nFinal frame: လမ်းမထက်",
            flowPromptEn: "NO TEXT IN THE IMAGE.\n(00:00-00:08) Wide tracking shot as MAY walks down sunlit sidewalk.\nOpening frame: Cafe doorway.\nFinal frame: MAY walking down street.",
            openingFrame: "ဆိုင်တံခါးဝ",
            openingFrameEn: "MAY steps from doorway",
            finalFrame: "လမ်းမထက်",
            finalFrameEn: "MAY walks down sunlit street",
            audioNotes: "မြို့ပြအသံ",
            audioNotesEn: "Light morning street ambience",
            transition: "End",
            transitionEn: "End",
            negativePrompt: "စာသားမပါ",
            negativePromptEn: "No text",
            sfx: "ခြေသံ",
            sfxEn: "Light footsteps",
            backgroundMusic: "ဂီတာ",
            backgroundMusicEn: "Upbeat acoustic guitar",
            handoff: "CUT",
            backgroundAngle: "A",
          },
        ],
      },
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  });

  const generatedBoards: Storyboard[] = [];
  let latestWorkflow: ScreenplayWorkflow = initialWorkflow;
  function BilingualHarness() {
    const [wf, setWf] = React.useState<ScreenplayWorkflow>(initialWorkflow);
    return (
      <ScreenplayStudio
        value={wf}
        form={eightSecForm}
        board={null}
        busy={false}
        model={DEFAULT_GEMINI_MODEL}
        uiLang="my"
        onChange={(next) => { latestWorkflow = next; setWf(next); }}
        onBoard={(nextBoard) => generatedBoards.push(nextBoard)}
        onBusy={() => {}}
        onError={(err) => { if (err) throw new Error(err); }}
      />
    );
  }
  const view = render(<BilingualHarness />);

  // Step 2 Extraction: 1 API call prepares BOTH Burmese & complete 16:9 English reference prompts.
  fireEvent.click(screen.getByRole("button", { name: "ဇာတ်ညွှန်းအတည်ပြုပြီး Character / Background စာရင်းထုတ်မယ်" }));
  await waitFor(() => expect(screen.getByText(/2 \/ 2 reference prompts English ပြောင်းပြီးပါပြီ/)).toBeTruthy());
  expect(callCount).toBe(1);
  expect(latestWorkflow.inventory!.references[0].englishDescription).toContain("GENERATE ONE FINISHED CHARACTER REFERENCE SHEET.");
  expect(latestWorkflow.inventory!.references[1].englishDescription).toContain("GENERATE ONE FINISHED ENVIRONMENT REFERENCE SHEET.");

  // Step 2 Approve & Generate in 1 click & 1 API call -> BOTH Burmese draft AND ready English board!
  fireEvent.click(screen.getByRole("button", { name: "အတည်ပြုပြီး Scene prompts တစ်ခါတည်းထုတ်မယ်" }));
  await waitFor(() => expect(generatedBoards).toHaveLength(1));
  expect(callCount).toBe(2);

  const generated = generatedBoards[0];
  expect(generated.promptLanguage).toBe("my");
  expect(generated.scenes[0].voiceover).toBe("မင်္ဂလာမနက်ခင်းပါ");
  const en = translatedBoard(generated, eightSecForm);
  expect(en).not.toBeNull();
  expect(en!.projectTitle).toBe("Morning Coffee");
  expect(en!.scenes[0].flowPrompt).toContain("MAY lifts ceramic cup");
  expect(en!.scenes[0].voiceover).toBe("မင်္ဂလာမနက်ခင်းပါ");
  expect(sceneVideoPrompt(en!.scenes[0], en!)).toContain("မင်္ဂလာမနက်ခင်းပါ");

  // Verify BurmeseDraftEditor renders Export/Copy/ZIP enabled right away with 0 extra translate calls!
  view.unmount();
  const draftUi = render(
    <BurmeseDraftEditor
      referencesLocked
      board={generated}
      form={eightSecForm}
      busy={false}
      uiLang="my"
      onChange={vi.fn()}
      onTranslate={vi.fn()}
      onSave={vi.fn()}
      onRetryReferences={vi.fn()}
    />,
  );
  expect((screen.getByRole("button", { name: "English prompts Copy ယူမယ်" }) as HTMLButtonElement).disabled).toBe(false);
  expect((screen.getByRole("button", { name: "English ZIP သိမ်းမယ်" }) as HTMLButtonElement).disabled).toBe(false);
  expect((screen.getByRole("button", { name: "English prompt ပြောင်းမယ်" }) as HTMLButtonElement).disabled).toBe(true);

  // B-Roll single-call bilingual sync preserves translatedBoard cleanly.
  const withBRolls = applyGeneratedBRollsToBoard({
    bRolls: [{
      targetSceneNumber: 1,
      category: "insert",
      title: "ကော်ဖီစက်ကျသံ",
      titleEn: "Coffee Drip Close-up",
      purpose: "စကားပြောသံအောက် ဖြတ်ထည့်ရန်",
      purposeEn: "Cutaway over dialogue",
      durationSeconds: 4,
      shotSize: "Macro",
      shotSizeEn: "Macro close-up",
      cameraMovement: "Slow push",
      cameraMovementEn: "Slow push-in",
      lighting: "Warm",
      lightingEn: "Warm sunlight",
      mood: "Cozy",
      moodEn: "Cozy",
      openingFrame: "ကော်ဖီခွက်ထဲ စက်ကျ",
      openingFrameEn: "Espresso dripping into ceramic cup",
      flowPrompt: "NO TEXT IN THE IMAGE. 00:00-00:04 ကော်ဖီစက်ကျ။",
      flowPromptEn: "NO TEXT IN THE IMAGE. 00:00-00:04 Hot espresso drips cleanly into cup.",
      imagePrompt: "GENERATE ONE FINISHED B-ROLL STILL IMAGE NOW. NO TEXT IN THE IMAGE. ကော်ဖီ",
      imagePromptEn: "GENERATE ONE FINISHED B-ROLL STILL IMAGE NOW. NO TEXT IN THE IMAGE. Macro coffee drip.",
      sfx: "ကော်ဖီသံ",
      sfxEn: "Gentle espresso drip",
      negativePrompt: "စာသား",
      negativePromptEn: "No text",
      referenceIds: [],
    }],
  }, generated, eightSecForm);
  const enWithBRoll = translatedBoard(withBRolls, eightSecForm);
  expect(enWithBRoll).not.toBeNull();
  expect(enWithBRoll!.bRolls?.[0].title).toBe("Coffee Drip Close-up");
  draftUi.unmount();
});

it("allows choosing direct English prompt mode in Brief and runs end-to-end without Burmese prompt drafts", async () => {
  const { isEnglishPromptMode, screenplayRequest, inventoryRequest, approvedSceneRequest } = await import("./lib/screenplayWorkflow");
  const { default: ScreenplayStudio } = await import("./components/ScreenplayStudio");

  const directForm: VideoForm = {
    ...form,
    targetDuration: 8,
    clipDuration: 8,
    language: "Burmese",
    promptMode: "english",
  };
  expect(isEnglishPromptMode(directForm)).toBe(true);

  const scriptPrompt = screenplayRequest(directForm);
  expect(scriptPrompt).toContain("BURMESE SCREENPLAY LANGUAGE RULE (MANDATORY)");
  expect(scriptPrompt).toContain("Burmese dialogue or voiceover");
  expect(screenplayRequest({ ...directForm, language: "English" })).toContain("vivid ENGLISH");

  // Step 1 UI lets users toggle between Burmese + English and Direct English prompt mode.
  const briefUi = render(<App />);
  await waitFor(() => expect((screen.getByRole("button", { name: "Write 3 Burmese screenplays" }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole("button", { name: /English prompts only \(Direct\)/i }));
  expect(screen.getByRole("button", { name: /Write 3 screenplays \(Direct English prompts\)/i })).toBeTruthy();
  // Switching back restores default Burmese + English mode.
  fireEvent.click(screen.getByRole("button", { name: /Burmese \+ English \(Bilingual\)/i }));
  expect(screen.getByRole("button", { name: "Write 3 Burmese screenplays" })).toBeTruthy();
  briefUi.unmount();

  const englishScript = "1. INT. CAFE - DAY\nMAY pours warm coffee into a ceramic cup as golden morning light hits the counter.\nMAY: မင်္ဂလာမနက်ခင်းပါ\nSFX: Soft ceramic pour.";
  const initialWorkflow: ScreenplayWorkflow = {
    choices: [{ id: "choice-en-1", title: "Morning Coffee Direct", screenplay: englishScript, versions: [] }],
    selectedId: "choice-en-1",
    approvedScript: scriptSource({
      choices: [{ id: "choice-en-1", title: "Morning Coffee Direct", screenplay: englishScript, versions: [] }],
      selectedId: "choice-en-1",
    }, directForm),
  };

  let apiCalls = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    apiCalls += 1;
    const promptBody = JSON.parse(String(init?.body || "{}")) as { prompt: string };
    const prompt = promptBody.prompt;
    if (apiCalls === 1) {
      expect(prompt).toContain("filmable ENGLISH");
      expect(prompt).not.toContain("englishDescription");
      return new Response(JSON.stringify({
        data: {
          references: [
            { id: "r-may", kind: "character", title: "MAY", description: "Young Burmese woman wearing a crimson linen apron" },
          ],
          scenes: [
            { id: "s1", title: "Morning Pour", location: "Cozy Cafe Counter", action: "MAY pours coffee into a ceramic cup", dialogue: "မင်္ဂလာမနက်ခင်းပါ", durationSeconds: 8, referenceIds: ["r-may"] },
          ],
        },
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    expect(prompt).toContain("DIRECT ENGLISH-ONLY storyboard JSON");
    expect(prompt).not.toContain("flowPromptEn");
    const inv = JSON.parse(prompt.split("\n").at(-1)!);
    const sceneId = inv.scenes[0].id;
    return new Response(JSON.stringify({
      data: {
        projectTitle: "Morning Coffee Direct",
        logline: "Warm morning pour at a sunlit cafe.",
        visualBible: "Golden morning light, warm wood and ceramic textures.",
        continuityRules: ["Keep MAY's crimson apron and cup placement consistent."],
        globalNegativePrompt: "text, watermark, distorted hands",
        productionNotes: ["Record warm morning VO separately."],
        scenes: [{
          id: sceneId,
          sceneNumber: 1,
          title: "Morning Pour",
          durationSeconds: 8,
          objective: "Open on tactile coffee pour",
          visualDescription: "Sunlit wooden counter in cozy cafe",
          shotSize: "Medium close-up",
          cameraMovement: "Smooth slow push-in",
          lighting: "Golden directional morning window light",
          mood: "Warm and inviting",
          action: "MAY pours steaming coffee steadily",
          flowPrompt: "NO TEXT IN THE IMAGE.\nOpening frame: MAY stands behind a warm wooden cafe counter holding a gooseneck kettle.\n00:00-00:04 Medium close-up slow push-in as golden steam rises while MAY pours coffee.\n00:04-00:08 Smooth focus shift onto MAY's warm smile.\nFinal frame: Ceramic cup sits centered on the sunlit counter.",
          voiceover: "မင်္ဂလာမနက်ခင်းပါ",
          onscreenText: "",
          audioNotes: "Warm spoken Burmese greeting over subtle pour.",
          transition: "End on warm hero frame",
          referenceAssets: ["MAY"],
          negativePrompt: "no text, no extra hands",
          openingFrame: "MAY holds gooseneck kettle over cup",
          finalFrame: "Steaming cup centered on wooden counter",
          handoff: "CUT",
          backgroundAngle: "A",
          sfx: "Soft coffee pour",
          backgroundMusic: "Gentle acoustic guitar",
        }],
      },
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  });

  // Verify inventoryRequest and approvedSceneRequest helpers directly too
  const invReq = inventoryRequest(initialWorkflow, directForm);
  expect(invReq).toContain("concise, filmable ENGLISH");
  expect(approvedSceneRequest({
    ...initialWorkflow,
    inventory: {
      source: scriptSource(initialWorkflow, directForm),
      references: [{ id: "r-may", kind: "character", title: "MAY", description: "Crimson apron" }],
      scenes: [{ id: "s1", title: "Morning Pour", location: "Cafe", action: "Pour coffee", dialogue: "မင်္ဂလာမနက်ခင်းပါ", durationSeconds: 8, referenceIds: ["r-may"] }],
    },
    approvedInventory: inventorySource({
      ...initialWorkflow,
      inventory: {
        source: scriptSource(initialWorkflow, directForm),
        references: [{ id: "r-may", kind: "character", title: "MAY", description: "Crimson apron" }],
        scenes: [{ id: "s1", title: "Morning Pour", location: "Cafe", action: "Pour coffee", dialogue: "မင်္ဂလာမနက်ခင်းပါ", durationSeconds: 8, referenceIds: ["r-may"] }],
      },
    }, directForm),
  }, directForm)).toContain("ENGLISH-ONLY OUTPUT RULES");

  const boards: Storyboard[] = [];
  let latestWf: ScreenplayWorkflow = { ...initialWorkflow, approvedScript: undefined };
  function DirectEnglishHarness() {
    const [wf, setWf] = React.useState<ScreenplayWorkflow>(latestWf);
    const [busy, setBusy] = React.useState<string | null>(null);
    return (
      <ScreenplayStudio
        value={wf}
        form={directForm}
        board={boards[boards.length - 1] ?? null}
        busy={Boolean(busy)}
        busyTask={busy}
        model="gemini-3.5-flash"
        uiLang="my"
        onChange={(next) => { latestWf = next; setWf(next); }}
        onBoard={(b) => { boards.push(b); }}
        onBusy={setBusy}
        onError={(err) => { if (err) throw new Error(err); }}
      />
    );
  }
  const view = render(<DirectEnglishHarness />);

  // Step 2 Extract in direct English mode: builds English ref sheet without Translate-all bar
  fireEvent.click(screen.getByRole("button", { name: "ဇာတ်ညွှန်းအတည်ပြုပြီး Character / Background စာရင်းထုတ်မယ်" }));
  await waitFor(() => expect(screen.getByText(/Reference prompt များကို English ဖြင့် တိုက်ရိုက်ပြင်ဆင်ထားပြီးဖြစ်ပါသည်။/)).toBeTruthy());
  expect(screen.queryByRole("button", { name: "Reference အားလုံးကို English တစ်ခါတည်းပြောင်းမယ်" })).toBeNull();
  expect(screen.queryByText(/မြန်မာ Reference prompt အပြည့်အစုံ/)).toBeNull();

  // Step 2 Approve & Generate in 1 click -> produces direct English Storyboard (promptLanguage: undefined, no englishJson wrapper)
  fireEvent.click(screen.getByRole("button", { name: "အတည်ပြုပြီး Scene prompts တစ်ခါတည်းထုတ်မယ်" }));
  await waitFor(() => expect(boards).toHaveLength(1));
  expect(apiCalls).toBe(2);

  const directBoard = boards[0];
  expect(directBoard.promptLanguage).toBeUndefined();
  expect(directBoard.englishJson).toBeUndefined();
  expect(directBoard.scenes[0].action).toBe("MAY pours steaming coffee steadily");
  expect(directBoard.scenes[0].flowPrompt).toContain("while MAY pours coffee");
  expect(directBoard.scenes[0].voiceover).toBe("မင်္ဂလာမနက်ခင်းပါ");
  view.unmount();
});

it("automatically chunks long storyboards with continuity and falls back to chunking when a single multi-scene request returns incomplete JSON", async () => {
  const directForm: VideoForm = { ...form, promptMode: "english", targetDuration: 72, clipDuration: 8 };
  const makeSceneOutput = (id: string, num: number) => ({
    id,
    sceneNumber: num,
    title: `Scene ${num}`,
    durationSeconds: 8,
    objective: `Beat ${num}`,
    visualDescription: `Distinct location ${num} with clean framing`,
    shotSize: num % 2 === 0 ? "Close-up" : "Medium shot",
    cameraMovement: num % 2 === 0 ? "Static" : "Slow push-in",
    lighting: "Natural directional daylight",
    mood: "Focused",
    action: `Distinct action ${num}`,
    flowPrompt: `NO TEXT IN THE IMAGE.\nOpening frame: Opening ${num}.\n00:00-00:04 Action ${num} part one.\n00:04-00:08 Action ${num} part two.\nFinal frame: Ending ${num} marker.`,
    voiceover: `Line ${num}`,
    onscreenText: "",
    audioNotes: "Natural ambient tone",
    transition: "Clean cut",
    referenceAssets: ["MAY"],
    negativePrompt: "no text",
    openingFrame: `Opening ${num}`,
    finalFrame: `Ending ${num} marker`,
    handoff: "CUT" as const,
    backgroundAngle: (num % 2 === 0 ? "B" : "A") as "A" | "B",
    sfx: `SFX ${num}`,
    backgroundMusic: "Warm acoustic bed",
  });

  // 1. Long 9-scene storyboard in Direct English mode -> automatically split into 2 batches (6 + 3) with continuity
  const nineScenes = Array.from({ length: 9 }, (_, i) => ({
    id: `sc-${i + 1}`,
    title: `Scene ${i + 1}`,
    location: `Location ${i + 1}`,
    action: `Action ${i + 1}`,
    dialogue: `Line ${i + 1}`,
    durationSeconds: 8,
    referenceIds: ["r-may"],
  }));
  const longWf: ScreenplayWorkflow = {
    choices: [{ id: "c1", title: "Long Story", screenplay: nineScenes.map((s, i) => `${i + 1}. ${s.title}`).join("\n"), versions: [] }],
    selectedId: "c1",
  };
  longWf.approvedScript = scriptSource(longWf, directForm);
  longWf.inventory = {
    source: scriptSource(longWf, directForm),
    references: [{ id: "r-may", kind: "character", title: "MAY", description: "Young woman in crimson jacket" }],
    scenes: nineScenes,
  };
  longWf.approvedInventory = inventorySource(longWf, directForm);

  const sentPrompts: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
    const body = JSON.parse(String(init?.body || "{}")) as { prompt?: string };
    const prompt = String(body.prompt || "");
    sentPrompts.push(prompt);
    const payloadJson = JSON.parse(prompt.split("\n").at(-1)!) as { scenesToGenerateNow?: Array<{ id: string }>; scenes?: Array<{ id: string }> };
    const batchScenes = payloadJson.scenesToGenerateNow ?? payloadJson.scenes ?? [];
    const chunkScenes = batchScenes.map((s) => {
      const idx = Number(s.id.replace("sc-", ""));
      return makeSceneOutput(s.id, idx);
    });
    if (sentPrompts.length === 1) {
      return new Response(JSON.stringify({
        data: {
          projectTitle: "Long Story",
          logline: "Nine-scene journey.",
          visualBible: "Crisp cinematic realism.",
          continuityRules: ["Keep MAY's crimson jacket consistent."],
          globalNegativePrompt: "no text",
          productionNotes: ["9:16 vertical"],
          scenes: chunkScenes,
        },
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify({ data: { scenes: chunkScenes } }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });

  const longBoards: Storyboard[] = [];
  const longView = render(
    <ScreenplayStudio
      value={longWf}
      form={directForm}
      board={null}
      busy={false}
      model={DEFAULT_GEMINI_MODEL}
      uiLang="en"
      onChange={() => {}}
      onBoard={(b) => longBoards.push(b)}
      onBusy={() => {}}
      onError={(err) => { if (err) throw new Error(err); }}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Generate Scene Prompts" }));
  await waitFor(() => expect(longBoards).toHaveLength(1));
  expect(sentPrompts).toHaveLength(2);
  expect(sentPrompts[0]).toContain("scenes 1–6 (of 9 total)");
  expect(sentPrompts[1]).toContain("ONLY scenes 7–9 (of 9 total)");
  expect(sentPrompts[1]).toContain("Ending 6 marker");
  expect(longBoards[0].scenes).toHaveLength(9);
  expect(longBoards[0].scenes.map((s) => s.sceneNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  longView.unmount();

  // 2. Shorter 4-scene single-call request hits incomplete JSON -> automatically falls back to 2-scene chunks
  const fourForm: VideoForm = { ...directForm, targetDuration: 32 };
  const fourScenes = nineScenes.slice(0, 4);
  const shortWf: ScreenplayWorkflow = {
    choices: [{ id: "c1", title: "Four Scenes", screenplay: "1. A\n2. B\n3. C\n4. D", versions: [] }],
    selectedId: "c1",
  };
  shortWf.approvedScript = scriptSource(shortWf, fourForm);
  shortWf.inventory = {
    source: scriptSource(shortWf, fourForm),
    references: [{ id: "r-may", kind: "character", title: "MAY", description: "Young woman in crimson jacket" }],
    scenes: fourScenes,
  };
  shortWf.approvedInventory = inventorySource(shortWf, fourForm);

  let fallbackCallCount = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
    fallbackCallCount += 1;
    if (fallbackCallCount === 1) {
      return new Response(JSON.stringify({
        error: "Gemini returned incomplete JSON, so the prompt package was not accepted. Try again or choose a model with a larger output limit.",
      }), { status: 422, headers: { "Content-Type": "application/json" } });
    }
    const body = JSON.parse(String(init?.body || "{}")) as { prompt?: string };
    const payloadJson = JSON.parse(String(body.prompt || "").split("\n").at(-1)!) as { scenesToGenerateNow?: Array<{ id: string }>; scenes?: Array<{ id: string }> };
    const batchScenes = payloadJson.scenesToGenerateNow ?? payloadJson.scenes ?? [];
    const chunkScenes = batchScenes.map((s) => {
      const idx = Number(s.id.replace("sc-", ""));
      return makeSceneOutput(s.id, idx);
    });
    if (fallbackCallCount === 2) {
      return new Response(JSON.stringify({
        data: {
          projectTitle: "Four Scenes Recovered",
          logline: "Recovered cleanly.",
          visualBible: "Natural daylight.",
          continuityRules: ["Keep wardrobe consistent."],
          globalNegativePrompt: "no text",
          productionNotes: ["9:16 vertical"],
          scenes: chunkScenes,
        },
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify({ data: { scenes: chunkScenes } }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });

  const recoveredBoards: Storyboard[] = [];
  const shortView = render(
    <ScreenplayStudio
      value={shortWf}
      form={fourForm}
      board={null}
      busy={false}
      model={DEFAULT_GEMINI_MODEL}
      uiLang="en"
      onChange={() => {}}
      onBoard={(b) => recoveredBoards.push(b)}
      onBusy={() => {}}
      onError={(err) => { if (err) throw new Error(err); }}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Generate Scene Prompts" }));
  await waitFor(() => expect(recoveredBoards).toHaveLength(1));
  expect(fallbackCallCount).toBe(3);
  expect(recoveredBoards[0].scenes).toHaveLength(4);
  expect(recoveredBoards[0].projectTitle).toBe("Four Scenes Recovered");
  shortView.unmount();
});

it("generates B-Roll cutaway prompts cleanly in Step 3, links them from Scenes, and supports Burmese draft B-Roll tab", async () => {
  const bRollBoard: Storyboard = {
    ...board(),
    scenes: [
      { ...scene("sc-1", false), sceneNumber: 1, title: "Morning Pour" },
      { ...scene("sc-2", false), sceneNumber: 2, title: "Street Walk" },
    ],
  };
  localStorage.setItem("mm-storyboard-current", JSON.stringify({
    projectId: "broll-ui-project",
    form: { ...form, promptMode: "english" },
    concepts: [],
    selectedConceptId: "",
    storyboard: bRollBoard,
    history: [],
  }));

  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
    if (url.includes("/api/gemini/status")) {
      return new Response(JSON.stringify({ configured: true, defaultModel: DEFAULT_GEMINI_MODEL, imageModel: "gemini-nano-banana-2.1" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (url.includes("/api/gemini/generate-json")) {
      return new Response(JSON.stringify({
        data: {
          bRolls: [
            {
              targetSceneNumber: 1,
              category: "insert",
              title: "Steam Rising From Cup",
              purpose: "Cover voiceover opening with tactile macro detail",
              durationSeconds: 4,
              shotSize: "Extreme close-up",
              cameraMovement: "Subtle slow push-in",
              lighting: "Golden morning backlight",
              mood: "Warm and cozy",
              openingFrame: "Macro ceramic rim with gentle rising steam",
              flowPrompt: "NO TEXT IN THE IMAGE.\n00:00-00:04 Extreme close-up slow push-in on warm morning steam curling off dark coffee.",
              imagePrompt: "GENERATE ONE FINISHED B-ROLL STILL IMAGE NOW. NO TEXT IN THE IMAGE.\nMacro ceramic coffee cup with golden morning steam.",
              sfx: "Soft espresso steam and quiet room tone",
              negativePrompt: "no text, no watermark",
              referenceIds: [],
              preparationMode: "text-to-video",
            },
            {
              targetSceneNumber: 2,
              category: "atmosphere",
              title: "Sunlit Sidewalk Leaves",
              purpose: "Visual bridge before outdoor walk",
              durationSeconds: 4,
              shotSize: "Wide shot",
              cameraMovement: "Gentle lateral drift",
              lighting: "Crisp morning sun",
              mood: "Fresh",
              openingFrame: "Dappled sunlight across morning sidewalk trees",
              flowPrompt: "NO TEXT IN THE IMAGE.\n00:00-00:04 Smooth lateral drift showing warm morning light filtering through street trees.",
              imagePrompt: "GENERATE ONE FINISHED B-ROLL STILL IMAGE NOW. NO TEXT IN THE IMAGE.\nMorning sunlight filtering through sidewalk leaves.",
              sfx: "Soft breeze and distant city birds",
              negativePrompt: "no text",
              referenceIds: [],
              preparationMode: "text-to-video",
            },
          ],
        },
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
  });

  const view = render(<App />);
  await waitFor(() => expect((screen.getByText("New project", { exact: false }).closest("button") as HTMLButtonElement).disabled).toBe(false));

  // Switch to B-Roll tab inside Step 3 and generate B-Roll prompts
  const bRollTab = screen.getByRole("button", { name: /^B-Roll$/ });
  fireEvent.click(bRollTab);
  expect(screen.getByText("No B-Roll cutaways planned yet")).toBeTruthy();

  fireEvent.click(screen.getAllByRole("button", { name: /Generate B-Roll prompts/i })[0]);
  await waitFor(() => expect(screen.getByDisplayValue("Steam Rising From Cup")).toBeTruthy());
  expect(screen.getByRole("button", { name: "B-Roll (2)" })).toBeTruthy();
  expect((screen.getByLabelText("B-Roll video prompt") as HTMLTextAreaElement).value).toContain("warm morning steam curling off dark coffee");

  // Switch back to Scenes and verify Scene 1 shows the direct B-Roll jump link
  fireEvent.click(screen.getByRole("button", { name: "Scenes (2)" }));
  const jumpBtn = await screen.findByRole("button", { name: /1 B-Roll prompt →/ });
  fireEvent.click(jumpBtn);
  await waitFor(() => expect(screen.getByDisplayValue("Steam Rising From Cup")).toBeTruthy());
  view.unmount();

  // Verify BurmeseDraftEditor also renders the B-Roll tab
  const burmeseBoard: Storyboard = {
    ...bRollBoard,
    promptLanguage: "my",
  };
  localStorage.setItem("mm-storyboard-current", JSON.stringify({
    projectId: "broll-my-project",
    form,
    concepts: [],
    selectedConceptId: "",
    storyboard: burmeseBoard,
    history: [],
  }));
  const myView = render(<App />);
  await waitFor(() => expect((screen.getByText("New project", { exact: false }).closest("button") as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole("button", { name: /^B-Roll$/ }));
  expect(screen.getByText("No B-Roll cutaways planned yet")).toBeTruthy();
  myView.unmount();
});

it("keeps active B-Roll clip selected when editing after jump, disables deleting last scene, and clears stale fullVideoPrompt on edit", async () => {
  const bRollBoard: Storyboard = {
    ...board(),
    scenes: [
      {
        ...scene("sc-1", false),
        sceneNumber: 1,
        title: "Morning Pour",
        flowPrompt: "Original scene one action.",
        fullVideoPrompt: "STALE CACHED FULL VIDEO PROMPT THAT SHOULD CLEAR",
        fullImagePrompt: "STALE CACHED FULL IMAGE PROMPT THAT SHOULD CLEAR",
        fullPromptSource: "stale-source",
      },
      { ...scene("sc-2", false), sceneNumber: 2, title: "Street Walk" },
    ],
    bRolls: [
      {
        id: "br-1",
        bRollNumber: 1,
        targetSceneNumber: 1,
        category: "insert",
        title: "Steam Rising From Cup",
        purpose: "Macro detail",
        durationSeconds: 4,
        shotSize: "Extreme close-up",
        cameraMovement: "Slow push-in",
        lighting: "Warm backlight",
        mood: "Cozy",
        openingFrame: "Ceramic rim with steam",
        flowPrompt: "NO TEXT IN THE IMAGE.\nSteam rising from ceramic cup.",
        imagePrompt: "GENERATE ONE FINISHED B-ROLL STILL IMAGE NOW. NO TEXT IN THE IMAGE.\nCeramic rim with steam.",
        sfx: "Soft hiss",
        negativePrompt: "no text",
        referenceIds: [],
        referenceAssets: [],
        preparationMode: "text-to-video",
        locked: false,
      },
      {
        id: "br-2",
        bRollNumber: 2,
        targetSceneNumber: 2,
        category: "atmosphere",
        title: "Sunlit Sidewalk Leaves",
        purpose: "Outdoor bridge",
        durationSeconds: 4,
        shotSize: "Wide shot",
        cameraMovement: "Lateral drift",
        lighting: "Morning sun",
        mood: "Fresh",
        openingFrame: "Dappled sunlight across trees",
        flowPrompt: "NO TEXT IN THE IMAGE.\nMorning sunlight on leaves.",
        imagePrompt: "GENERATE ONE FINISHED B-ROLL STILL IMAGE NOW. NO TEXT IN THE IMAGE.\nMorning sunlight on leaves.",
        sfx: "Soft breeze",
        negativePrompt: "no text",
        referenceIds: [],
        referenceAssets: [],
        preparationMode: "text-to-video",
        locked: false,
      },
    ],
  };

  localStorage.setItem("mm-storyboard-current", JSON.stringify({
    projectId: "step1-bugs-project",
    form: { ...form, promptMode: "english" },
    concepts: [],
    selectedConceptId: "",
    storyboard: bRollBoard,
    history: [],
  }));

  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
    if (url.includes("/api/gemini/status")) {
      return new Response(JSON.stringify({ configured: true, defaultModel: DEFAULT_GEMINI_MODEL, imageModel: "gemini-nano-banana-2.1" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
  });

  const view = render(<App />);
  await waitFor(() => expect((screen.getByText("New project", { exact: false }).closest("button") as HTMLButtonElement).disabled).toBe(false));

  // Bug 4: Editing Google Flow prompt clears stale fullVideoPrompt so Complete Flow prompt updates immediately
  const completeBefore = (screen.getByLabelText("Complete Flow prompt 1") as HTMLTextAreaElement).value;
  expect(completeBefore).toContain("STALE CACHED FULL VIDEO PROMPT");
  const flowInput = screen.getByLabelText("Google Flow prompt") as HTMLTextAreaElement;
  fireEvent.change(flowInput, { target: { value: "Edited fresh scene one camera motion." } });
  const completeAfter = (screen.getByLabelText("Complete Flow prompt 1") as HTMLTextAreaElement).value;
  expect(completeAfter).toContain("Edited fresh scene one camera motion.");
  expect(completeAfter).not.toContain("STALE CACHED FULL VIDEO PROMPT");

  // Bug 1: Jump from Scene 1 to B-Roll (sets initialActiveId to br-1), then select BR02 and edit without snapping back
  fireEvent.click(await screen.findByRole("button", { name: /1 B-Roll prompt →/ }));
  await waitFor(() => expect(screen.getByDisplayValue("Steam Rising From Cup")).toBeTruthy());

  fireEvent.click(screen.getByRole("button", { name: /BR02.*Sunlit Sidewalk Leaves/i }));
  await waitFor(() => expect(screen.getByDisplayValue("Sunlit Sidewalk Leaves")).toBeTruthy());

  const titleInput = screen.getByDisplayValue("Sunlit Sidewalk Leaves") as HTMLInputElement;
  fireEvent.change(titleInput, { target: { value: "Golden Rain On Leaves" } });
  expect(screen.getByDisplayValue("Golden Rain On Leaves")).toBeTruthy();

  const bRollVideoInput = screen.getByLabelText("B-Roll video prompt") as HTMLTextAreaElement;
  fireEvent.change(bRollVideoInput, { target: { value: "NO TEXT IN THE IMAGE.\nSlow tracking shot of rain on golden leaves." } });
  expect((screen.getByLabelText("B-Roll video prompt") as HTMLTextAreaElement).value).toContain("rain on golden leaves");
  expect(screen.getByDisplayValue("Golden Rain On Leaves")).toBeTruthy();
  view.unmount();

  // Bug 3: Delete button is disabled when only one scene remains
  const oneSceneBoard: Storyboard = {
    ...board(),
    scenes: [{ ...scene("sc-only", false), sceneNumber: 1, title: "Solo Scene" }],
  };
  localStorage.setItem("mm-storyboard-current", JSON.stringify({
    projectId: "one-scene-project",
    form: { ...form, promptMode: "english" },
    concepts: [],
    selectedConceptId: "",
    storyboard: oneSceneBoard,
    history: [],
  }));
  const soloView = render(<App />);
  await waitFor(() => expect((screen.getByText("New project", { exact: false }).closest("button") as HTMLButtonElement).disabled).toBe(false));
  const deleteBtn = screen.getByRole("button", { name: "Delete scene 1" }) as HTMLButtonElement;
  expect(deleteBtn.disabled).toBe(true);
  soloView.unmount();
});

it("handles version restore with screenplay pipeline, disables Export when stale, normalizes legacy 1:1 ratio, stops batch retry on 429, trims >12 refs, and sub-splits failing chunks", async () => {
  // Bug 8b: normalizeInventoryReferenceIds trims >12 references & strips dropped ref IDs from scenes
  const fifteenRefs = [
    ...Array.from({ length: 4 }, (_, i) => ({ id: `char-${i + 1}`, kind: "character" as const, title: `CHAR${i + 1}`, description: "Main cast" })),
    ...Array.from({ length: 5 }, (_, i) => ({ id: `bg-${i + 1}`, kind: "background" as const, title: `BG${i + 1}`, description: "Location" })),
    ...Array.from({ length: 6 }, (_, i) => ({ id: `prop-${i + 1}`, kind: "prop" as const, title: `PROP${i + 1}`, description: "Extra prop" })),
    { id: "char-1", kind: "character" as const, title: "CHAR1", description: "Duplicate ID" },
  ];
  const overLimitInventory = {
    references: fifteenRefs,
    scenes: [
      { id: "s1", title: "Opening", location: "BG1", action: "Action 1", dialogue: "", durationSeconds: 8, referenceIds: ["char-1", "bg-1", "prop-6"] },
      { id: "s2", title: "Middle", location: "BG2", action: "Action 2", dialogue: "", durationSeconds: 8, referenceIds: ["char-2", "bg-2", "char-1"] },
    ],
  };
  const trimmedInv = normalizeInventoryReferenceIds(overLimitInventory);
  expect(trimmedInv.trimmedReferenceCount).toBe(3);
  const parsedTrimmed = scriptInventorySchema.parse(trimmedInv.value);
  expect(parsedTrimmed.references).toHaveLength(12);
  expect(parsedTrimmed.references.some((r) => r.id === "char-1")).toBe(true);

  // Bug 6 & Bug 7: Stale storyboard disables Export button & legacy 1:1 ratio normalizes to 9:16
  const wfBase: ScreenplayWorkflow = {
    choices: [{ id: "c1", title: "Script A", screenplay: "1. INT. CAFE - DAY\nMay pours coffee.", versions: [] }],
    selectedId: "c1",
  };
  const baseForm: VideoForm = { ...form, promptMode: "english", aspectRatio: "9:16" };
  wfBase.approvedScript = scriptSource(wfBase, baseForm);
  wfBase.inventory = {
    source: scriptSource(wfBase, baseForm),
    references: [{ id: "ref-may", kind: "character", title: "MAY", description: "Barista in apron" }],
    scenes: [{ id: "one", title: "Pour", location: "Cafe", action: "May pours coffee", dialogue: "", durationSeconds: 8, referenceIds: ["ref-may"] }],
  };
  wfBase.approvedInventory = inventorySource(wfBase, baseForm);

  localStorage.setItem("mm-storyboard-current", JSON.stringify({
    projectId: "stale-export-and-1x1",
    form: { ...baseForm, aspectRatio: "1:1" },
    concepts: [],
    selectedConceptId: "",
    screenplay: wfBase,
    storyboard: {
      ...board(),
      pipelineSource: "outdated-pipeline-hash",
      scenes: [{ ...scene("one", false), sceneNumber: 1, title: "Stale Board" }],
    },
    history: [],
  }));
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
    if (url.includes("/api/gemini/status")) {
      return new Response(JSON.stringify({ configured: true, defaultModel: DEFAULT_GEMINI_MODEL, imageModel: "gemini-nano-banana-2.1" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
  });

  const staleView = render(<App />);
  await waitFor(() => expect((screen.getByText("New project", { exact: false }).closest("button") as HTMLButtonElement).disabled).toBe(false));
  const exportBtn = screen.getByRole("button", { name: /^Export$/i }) as HTMLButtonElement;
  expect(exportBtn.disabled).toBe(true);
  // Aspect ratio normalized from legacy "1:1" to "9:16"
  expect(screen.getByLabelText("Project summary").textContent).toContain("9:16");
  expect(screen.getByLabelText("Project summary").textContent).not.toContain("1:1");
  staleView.unmount();

  // Bug 5: Restoring an earlier version with an older pipelineSource keeps Step 3 open instead of kicking back to Step 2
  const currentPipelineHash = inventorySource(wfBase, baseForm);
  const restoredVersionBoard: Storyboard = {
    ...board(),
    pipelineSource: "older-script-pipeline-hash",
    scenes: [{ ...scene("one", false), sceneNumber: 1, title: "Earlier Version Scene" }],
  };
  localStorage.setItem("mm-storyboard-current", JSON.stringify({
    projectId: "restore-version-pipeline",
    form: baseForm,
    concepts: [],
    selectedConceptId: "",
    screenplay: wfBase,
    storyboard: {
      ...board(),
      pipelineSource: currentPipelineHash,
      scenes: [{ ...scene("one", false), sceneNumber: 1, title: "Current Version Scene" }],
    },
    history: [
      {
        id: "ver-old",
        label: "Earlier checkpoint",
        createdAt: new Date().toISOString(),
        storyboard: restoredVersionBoard,
        form: { ...baseForm, aspectRatio: "1:1" },
      },
    ],
  }));
  const restoreView = render(<App />);
  await waitFor(() => expect((screen.getByText("New project", { exact: false }).closest("button") as HTMLButtonElement).disabled).toBe(false));
  expect((screen.getAllByLabelText("Scene title")[0] as HTMLInputElement).value).toBe("Current Version Scene");
  const versionSelect = screen.getByLabelText("Storyboard version") as HTMLSelectElement;
  fireEvent.change(versionSelect, { target: { value: "ver-old" } });
  fireEvent.click(screen.getByRole("button", { name: "Restore version" }));
  await waitFor(() => expect((screen.getAllByLabelText("Scene title")[0] as HTMLInputElement).value).toBe("Earlier Version Scene"));
  expect(screen.getByLabelText("Project summary").textContent).toContain("9:16");
  restoreView.unmount();

  // Bug 8a: Fatal 429 quota error in batch regenerate aborts immediately without burning per-scene fallback calls
  const fourSceneBoard: Storyboard = {
    ...board(),
    scenes: [1, 2, 3, 4].map((n) => ({ ...scene(`s-${n}`, false), sceneNumber: n, title: `Scene ${n}` })),
  };
  localStorage.setItem("mm-storyboard-current", JSON.stringify({
    projectId: "fatal-batch-abort",
    form: baseForm,
    concepts: [],
    selectedConceptId: "",
    storyboard: fourSceneBoard,
    history: [],
  }));
  let generateJsonCalls = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
    if (url.includes("/api/gemini/status")) {
      return new Response(JSON.stringify({ configured: true, defaultModel: DEFAULT_GEMINI_MODEL, imageModel: "gemini-nano-banana-2.1" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (url.includes("/api/gemini/generate-json")) {
      generateJsonCalls += 1;
      return new Response(JSON.stringify({ error: "HTTP 429: Gemini quota exceeded." }), { status: 429, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  const abortView = render(<App />);
  await waitFor(() => expect((screen.getByText("New project", { exact: false }).closest("button") as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole("button", { name: "Improve all unlocked prompts" }));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/429|quota/i));
  expect(generateJsonCalls).toBe(1);
  abortView.unmount();

  // Bug 8c: generateScenesInChunks splits a failing chunk in half on incomplete JSON instead of failing the whole job
  const directLongForm: VideoForm = { ...form, promptMode: "english", targetDuration: 72, clipDuration: 8 };
  const nineScenes = Array.from({ length: 9 }, (_, i) => ({
    id: `sc-${i + 1}`,
    title: `Scene ${i + 1}`,
    location: `Location ${i + 1}`,
    action: `Distinct action ${i + 1}`,
    dialogue: "",
    durationSeconds: 8,
    referenceIds: ["r-may"],
  }));
  const chunkWf: ScreenplayWorkflow = {
    choices: [{ id: "c1", title: "Nine Scenes", screenplay: nineScenes.map((_, i) => `${i + 1}. INT. LOC ${i + 1} - DAY\nAction ${i + 1}`).join("\n"), versions: [] }],
    selectedId: "c1",
  };
  chunkWf.approvedScript = scriptSource(chunkWf, directLongForm);
  chunkWf.inventory = {
    source: scriptSource(chunkWf, directLongForm),
    references: [{ id: "r-may", kind: "character", title: "MAY", description: "Young woman" }],
    scenes: nineScenes,
  };
  chunkWf.approvedInventory = inventorySource(chunkWf, directLongForm);

  const makeScenePayload = (id: string, num: number) => ({
    id,
    sceneNumber: num,
    title: `Scene ${num}`,
    durationSeconds: 8,
    objective: `Objective ${num}`,
    visualDescription: `Visual ${num}`,
    shotSize: "Medium shot",
    cameraMovement: "Slow push",
    lighting: "Daylight",
    mood: "Calm",
    action: `Action ${num}`,
    flowPrompt: `NO TEXT IN THE IMAGE.\n00:00-00:04 Scene ${num} start.\n00:04-00:08 Scene ${num} end.`,
    voiceover: "",
    onscreenText: "",
    audioNotes: "Clean",
    transition: "Cut",
    referenceAssets: ["MAY"],
    negativePrompt: "no text",
    openingFrame: `Open ${num}`,
    finalFrame: `End ${num}`,
    handoff: "CUT" as const,
    backgroundAngle: "A" as const,
    sfx: "Room tone",
    backgroundMusic: "Soft",
  });

  const requestedRanges: string[] = [];
  let failedChunkOneOnce = false;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
    const body = JSON.parse(String(init?.body || "{}")) as { prompt?: string };
    const payload = JSON.parse(String(body.prompt || "").split("\n").at(-1)!) as {
      batchRange: { firstSceneNumber: number; lastSceneNumber: number };
      scenesToGenerateNow: Array<{ id: string; sceneNumber: number }>;
    };
    const rangeKey = `${payload.batchRange.firstSceneNumber}-${payload.batchRange.lastSceneNumber}`;
    requestedRanges.push(rangeKey);
    if (rangeKey === "1-6" && !failedChunkOneOnce) {
      failedChunkOneOnce = true;
      return new Response(JSON.stringify({ error: "Gemini returned incomplete JSON due to output token limit." }), { status: 422, headers: { "Content-Type": "application/json" } });
    }
    const generated = payload.scenesToGenerateNow.map((s) => makeScenePayload(s.id, s.sceneNumber));
    if (payload.batchRange.firstSceneNumber === 1) {
      return new Response(JSON.stringify({
        data: {
          projectTitle: "Chunk Recovered 9",
          logline: "Recovered sub-chunk.",
          visualBible: "Daylight",
          continuityRules: ["Keep wardrobe."],
          globalNegativePrompt: "no text",
          productionNotes: ["9:16"],
          scenes: generated,
        },
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify({ data: { scenes: generated } }), { status: 200, headers: { "Content-Type": "application/json" } });
  });

  const recoveredBoards: Storyboard[] = [];
  const chunkView = render(
    <ScreenplayStudio
      value={chunkWf}
      form={directLongForm}
      board={null}
      busy={false}
      model={DEFAULT_GEMINI_MODEL}
      uiLang="en"
      onChange={() => {}}
      onBoard={(b) => recoveredBoards.push(b)}
      onBusy={() => {}}
      onError={(err) => { if (err) throw new Error(err); }}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Generate Scene Prompts" }));
  await waitFor(() => expect(recoveredBoards).toHaveLength(1));
  expect(requestedRanges).toEqual(["1-6", "1-3", "4-6", "7-9"]);
  expect(recoveredBoards[0].scenes).toHaveLength(9);
  chunkView.unmount();
});

it("closes modals with Escape, clamps scene duration to 1-20, and surfaces offline/storage-full notices", async () => {
  const initialBoard = board();
  localStorage.setItem("mm-storyboard-current", JSON.stringify({
    projectId: "step3-proj",
    history: [],
    form: { ...form, platform: "Facebook Reels", aspectRatio: "9:16" },
    concepts: [],
    selectedConceptId: "",
    storyboard: initialBoard,
  }));
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Offline"));

  render(<App />);
  await waitFor(() => expect(screen.getAllByText("Coffee").length).toBeGreaterThan(0));

  // 1. Escape closes Settings modal and Saved Projects modal
  fireEvent.click(screen.getAllByRole("button", { name: "Settings" })[0]);
  expect(screen.getByRole("dialog")).toBeTruthy();
  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Open library" }));
  expect(screen.getByRole("dialog")).toBeTruthy();
  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();

  // 2. Offline Save settings shows honest notice instead of falsely saying a new selection was saved
  fireEvent.click(screen.getAllByRole("button", { name: "Settings" })[0]);
  await waitFor(() => expect(screen.getByText(/Offline/)).toBeTruthy());
  fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByText(/Model list unavailable — kept current model/i)).toBeTruthy();

  // 3. Scene duration input clamps >20 and negative values cleanly into 1..20
  const durationInput = screen.getByLabelText("Duration (seconds)") as HTMLInputElement;
  fireEvent.change(durationInput, { target: { value: "999" } });
  expect(durationInput.value).toBe("20");
  fireEvent.change(durationInput, { target: { value: "-5" } });
  expect(durationInput.value).toBe("1");

  // 4. Quick brief model selector surfaces storage quota warning instead of failing silently
  fireEvent.click(screen.getByRole("button", { name: /01.*Video Brief/i }));
  const quickSelect = screen.getByLabelText("Quick prompt model") as HTMLSelectElement;
  const originalSetItem = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
    if (key === "mm-storyboard-gemini-model") throw new Error("QuotaExceededError");
    return originalSetItem.call(this, key, value);
  });
  fireEvent.change(quickSelect, { target: { value: "gemini-3.5-flash-lite" } });
  expect(screen.getByText(/Browser storage is full — model selection applies to this session only/i)).toBeTruthy();
});

it("lets users manually check/uncheck Done in Flow across Scenes, References, and B-Roll and Copy & Next Scene", async () => {
  const clipboard = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: clipboard } });

  const bRoll1 = {
    id: "br1",
    bRollNumber: 1,
    targetSceneNumber: 1,
    category: "insert" as const,
    title: "Pouring Coffee",
    purpose: "Cutaway",
    durationSeconds: 4,
    shotSize: "Macro",
    cameraMovement: "Slow tilt",
    lighting: "Warm daylight",
    mood: "Cozy",
    openingFrame: "Empty ceramic cup",
    flowPrompt: "NO TEXT IN THE IMAGE. Macro shot of coffee pouring into a ceramic cup.",
    imagePrompt: "NO TEXT IN THE IMAGE. Macro photo of ceramic coffee cup on wooden table.",
    sfx: "Soft pouring sound",
    negativePrompt: "No text",
    referenceIds: [],
    referenceAssets: [],
    locked: true,
  };
  const bRoll2 = { ...bRoll1, id: "br2", bRollNumber: 2, title: "Steam Rising", locked: false };
  const initialBoard: Storyboard = {
    ...board(),
    referencePlan: [
      { id: "ref1", kind: "character", title: "May", sceneIds: ["one", "two"], prompt: "Portrait of May" },
    ],
    bRolls: [bRoll1, bRoll2],
  };

  localStorage.setItem("mm-storyboard-current", JSON.stringify({
    projectId: "flow-checklist-proj",
    history: [],
    form: { ...form, platform: "Facebook Reels", aspectRatio: "9:16" },
    concepts: [],
    selectedConceptId: "",
    storyboard: initialBoard,
  }));
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Offline"));

  render(<App />);
  await waitFor(() => expect(screen.getAllByText("Coffee").length).toBeGreaterThan(0));

  // Progress bar starts at 0 / 5 (1 ref + 2 scenes + 2 b-rolls)
  expect(screen.getByText("0 / 5 (0%)")).toBeTruthy();

  // 1. Toggle Scene 1 Done ON, verify count increases, then toggle OFF to verify manual uncheck
  const getSceneHead = () => document.querySelector(".scene-card-head") as HTMLElement;
  const sceneToggle = within(getSceneHead()).getByRole("button", { name: "Mark done in Flow" }) as HTMLButtonElement;
  await waitFor(() => expect(sceneToggle.disabled).toBe(false));
  expect(sceneToggle.getAttribute("aria-pressed")).toBe("false");
  fireEvent.click(sceneToggle);
  expect(screen.getByText("1 / 5 (20%)")).toBeTruthy();
  const sceneDoneBtn = within(getSceneHead()).getByRole("button", { name: "Done in Flow ✓" });
  expect(sceneDoneBtn.getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(sceneDoneBtn);
  expect(screen.getByText("0 / 5 (0%)")).toBeTruthy();

  // Re-check Scene 1, then click Copy & Next Scene -> copies Scene 1 prompt & advances to Scene 2
  fireEvent.click(within(getSceneHead()).getByRole("button", { name: "Mark done in Flow" }));
  expect(screen.getByText("1 / 5 (20%)")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Copy & Next Scene/i }));
  await waitFor(() => expect(clipboard).toHaveBeenCalledTimes(1));
  expect(clipboard.mock.calls[0][0]).toContain("Opening frame: a cup");
  // Active scene pagination should now show 2 / 2 (Scene 2, which is locked)
  expect(screen.getByText("2 / 2")).toBeTruthy();

  // 2. Locked Scene 2 can still be manually toggled Done in Flow
  const lockedSceneToggle = within(getSceneHead()).getByRole("button", { name: "Mark done in Flow" });
  expect((lockedSceneToggle as HTMLButtonElement).disabled).toBe(false);
  fireEvent.click(lockedSceneToggle);
  expect(screen.getByText("2 / 5 (40%)")).toBeTruthy();

  // 3. Toggle Reference Done in Flow via clicking Refs chip (opens References drawer)
  fireEvent.click(screen.getByRole("button", { name: /Refs.*0\/1/i }));
  const refTitle = screen.getAllByText(/character: May/i).find((el) => el.tagName === "STRONG") as HTMLElement;
  const refCard = refTitle.closest(".ref-item-card") as HTMLElement;
  const refToggle = within(refCard).getByRole("button", { name: "Mark done in Flow" });
  fireEvent.click(refToggle);
  expect(screen.getByText("3 / 5 (60%)")).toBeTruthy();

  // 4. Switch to B-Roll tab, toggle locked B-Roll 1 Done, and Copy & Next B-Roll -> advances to B-Roll 2
  fireEvent.click(screen.getByRole("button", { name: /B-Roll.*0\/2/i }));
  const getBRollCard = () => document.querySelector(".scene-card") as HTMLElement;
  const bRollToggle = within(getBRollCard()).getByRole("button", { name: "Mark done in Flow" });
  expect((bRollToggle as HTMLButtonElement).disabled).toBe(false);
  fireEvent.click(bRollToggle);
  expect(screen.getByText("4 / 5 (80%)")).toBeTruthy();
  fireEvent.click(within(getBRollCard()).getByRole("button", { name: /Copy & Next B-Roll/i }));
  await waitFor(() => expect(clipboard).toHaveBeenCalledTimes(2));
  expect(within(getBRollCard()).getByText("2 / 2")).toBeTruthy();

  // 5. Clear all checkmarks resets count back to 0 / 5
  fireEvent.click(screen.getByRole("button", { name: /Clear ✓/i }));
  expect(screen.getByText("0 / 5 (0%)")).toBeTruthy();
});

it("supports Step 1 Quick Templates while preserving uploaded images, and allows cancelling slow AI generation immediately", async () => {
  await saveReferences("tpl-cancel-proj", [{
    name: "brand.png",
    mimeType: "image/png",
    data: "aGVsbG8=",
    previewUrl: "data:image/png;base64,aGVsbG8=",
  }]);
  localStorage.setItem("mm-storyboard-current", JSON.stringify({
    projectId: "tpl-cancel-proj",
    history: [],
    form: { ...form, topic: "" },
    concepts: [],
    selectedConceptId: "",
    storyboard: null,
  }));

  let capturedSignal: AbortSignal | undefined;
  vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    if (String(input) === "/api/gemini/status") {
      return Promise.resolve(new Response(JSON.stringify({ configured: true, defaultModel: DEFAULT_GEMINI_MODEL, imageModel: "gemini-nano-banana-2.1" }), { status: 200 }));
    }
    capturedSignal = init?.signal as AbortSignal | undefined;
    return new Promise((_resolve, reject) => {
      capturedSignal?.addEventListener("abort", () => {
        reject(new DOMException("The operation was aborted.", "AbortError"));
      });
    });
  });

  render(<App />);
  await waitFor(() => expect((screen.getByText("Write 3 Burmese screenplays", { exact: false }).closest("button") as HTMLButtonElement).disabled).toBe(false));

  // Click Quick Template "3D Educational" -> populates topic & style while keeping uploaded reference image
  fireEvent.click(screen.getByRole("button", { name: /3D Educational/i }));
  const topicBox = screen.getByLabelText(/What video do you want to make/) as HTMLTextAreaElement;
  expect(topicBox.value.length).toBeGreaterThan(20);
  expect((screen.getByLabelText("Platform") as HTMLSelectElement).value).toBe("YouTube Shorts");
  fireEvent.click(screen.getByRole("button", { name: /Production settings/ }));
  expect(screen.getByAltText("brand.png")).toBeTruthy();

  // Trigger AI generation -> working alert appears with Cancel button -> click Cancel -> request aborts cleanly without error banner
  fireEvent.click(screen.getByRole("button", { name: /Write 3 Burmese screenplays/i }));
  const cancelBtn = await screen.findByRole("button", { name: "Cancel AI generation" });
  expect(capturedSignal?.aborted).toBe(false);

  fireEvent.click(cancelBtn);
  await waitFor(() => expect(screen.queryByRole("button", { name: "Cancel AI generation" })).toBeNull());
  expect(capturedSignal?.aborted).toBe(true);
  expect(screen.getByText("Cancelled AI generation.")).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("shows floating bottom copy toast on Copy & Next Scene and supports B-Roll deletion protection with 1-Click Undo", async () => {
  const clipboard = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: clipboard } });

  const bRoll1 = {
    id: "br1",
    bRollNumber: 1,
    targetSceneNumber: 1,
    category: "insert" as const,
    title: "Bean Pour Close-up",
    purpose: "Visual texture cutaway",
    durationSeconds: 4,
    shotSize: "Macro close-up",
    cameraMovement: "Slow push-in",
    lighting: "Warm daylight",
    mood: "Cozy",
    openingFrame: "Coffee beans fall into glass hopper",
    flowPrompt: "NO TEXT IN THE IMAGE.\nMacro shot of roasted beans pouring.",
    imagePrompt: "NO TEXT IN THE IMAGE.\nCoffee beans macro.",
    sfx: "Beans tumbling sound",
    negativePrompt: "No text",
    referenceIds: [],
    referenceAssets: [],
    locked: false,
  };
  const bRoll2 = { ...bRoll1, id: "br2", bRollNumber: 2, title: "Crema Pour" };

  localStorage.setItem("mm-storyboard-current", JSON.stringify({
    projectId: "toast-undo-proj",
    history: [],
    form: { ...form, platform: "Facebook Reels", aspectRatio: "9:16" },
    concepts: [],
    selectedConceptId: "",
    storyboard: { ...board(), bRolls: [bRoll1, bRoll2] },
  }));
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Offline"));

  render(<App />);
  await waitFor(() => expect(screen.getAllByText("Coffee").length).toBeGreaterThan(0));
  const undoBtn = screen.getByRole("button", { name: "Undo" }) as HTMLButtonElement;
  await waitFor(() => expect(undoBtn.disabled).toBe(true));

  // Click Copy & Next Scene -> triggers FloatingToast at bottom
  fireEvent.click(screen.getByRole("button", { name: /Copy & Next Scene/i }));
  await waitFor(() => expect(screen.getByText(/Copied Scene 01 Video Prompt ✓/)).toBeTruthy());
  fireEvent.click(screen.getByRole("button", { name: "Dismiss notification" }));
  expect(screen.queryByText(/Copied Scene 01 Video Prompt ✓/)).toBeNull();

  // Go to B-Roll tab, delete B01 via 2-step confirm, then restore it with 1-Click Undo
  fireEvent.click(screen.getByRole("button", { name: /^B-Roll \(2\)$/i }));
  fireEvent.click(screen.getByText(/Edit B-Roll details/i));
  fireEvent.click(screen.getByRole("button", { name: /^Delete$/i }));
  expect(screen.getByText(/Delete BR01\?/i)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.getAllByRole("button", { name: /Select BR0/i })).toHaveLength(2);

  fireEvent.click(screen.getByRole("button", { name: /^Delete$/i }));
  fireEvent.click(screen.getByRole("button", { name: "Confirm delete" }));
  expect(screen.getAllByRole("button", { name: /Select BR0/i })).toHaveLength(1);

  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  await waitFor(() => expect(screen.getAllByRole("button", { name: /Select BR0/i })).toHaveLength(2));
});

it("declutters Step 1 into Production settings, localizes Visual Styles & defaults in Myanmar, and highlights active Quick Template", async () => {
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Offline"));

  render(<App />);
  await waitFor(() => expect((screen.getByRole("button", { name: "Write 3 Burmese screenplays" }) as HTMLButtonElement).disabled).toBe(false));

  // Switch to Myanmar UI
  fireEvent.click(screen.getByRole("button", { name: "မြန်မာ" }));

  // Visual Styles show localized Myanmar titles while keeping English enum values internally
  expect(screen.getByRole("button", { name: /ရုပ်ရှင်ဆန် Live Action/ })).toBeTruthy();
  expect(screen.getByRole("button", { name: /သရုပ်မှန် လမ်းညွှန်/ })).toBeTruthy();

  // Main goal, Output language, Target audience are tucked cleanly inside Production settings
  expect(screen.queryByLabelText("အဓိက ရည်ရွယ်ချက်")).toBeNull();
  expect(screen.queryByLabelText("ပစ်မှတ် ပရိသတ်")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: /အသေးစိတ် ဆက်တင်များ/ }));
  const goalInput = screen.getByLabelText("အဓိက ရည်ရွယ်ချက်") as HTMLInputElement;
  const audienceInput = screen.getByLabelText("ပစ်မှတ် ပရိသတ်") as HTMLInputElement;
  expect(goalInput.value).toContain("ဗီဒီယိုတို");
  expect(audienceInput.value).toContain("မြန်မာစကားပြော");
  expect(screen.getByRole("option", { name: "မြန်မာဘာသာ" })).toBeTruthy();

  // Clicking a Quick Template marks it chosen & updates form
  const eduBtn = screen.getByRole("button", { name: /3D ပညာပေး/ });
  fireEvent.click(eduBtn);
  expect(eduBtn.getAttribute("aria-pressed")).toBe("true");
  expect(eduBtn.className).toContain("chosen");
});

it("keeps Step 2 English Reference preview collapsed by default and separates Step 3 drawers with full Myanmar labels", async () => {
  localStorage.setItem("mm-storyboard-ui-lang", "my");
  const workflowForm: VideoForm = { ...form, platform: "Facebook Reels", aspectRatio: "9:16", promptMode: "english" };
  const baseWorkflow: ScreenplayWorkflow = {
    choices: [
      { id: "c1", title: "မနက်ခင်း", screenplay: "၁။ INT. CAFE - DAY\nMIN drinks tea.", versions: [] },
    ],
    selectedId: "c1",
    approvedScript: "",
  };
  const approvedScript = scriptSource(baseWorkflow, workflowForm);
  const fullWorkflow: ScreenplayWorkflow = {
    ...baseWorkflow,
    approvedScript,
    inventory: {
      source: approvedScript,
      references: [
        {
          id: "ref-1",
          kind: "character",
          title: "MIN",
          description: "Friendly young man wearing linen shirt",
          englishDescription: "Full English sheet for MIN",
        },
      ],
      scenes: [
        { id: "sc-1", title: "Tea Time", location: "Cafe", action: "Sips tea", dialogue: "ကောင်းလိုက်တာ", referenceIds: ["ref-1"], durationSeconds: 8 },
      ],
    },
  };

  render(
    <ScreenplayStudio
      value={fullWorkflow}
      form={workflowForm}
      board={null}
      busy={false}
      model={DEFAULT_GEMINI_MODEL}
      uiLang="my"
      onChange={() => {}}
      onBoard={() => {}}
      onBusy={() => {}}
      onError={() => {}}
    />,
  );
  const enSummary = screen.getByText("English Reference image prompt အပြည့်အစုံ");
  expect((enSummary.closest("details") as HTMLDetailsElement).open).toBe(false);
  cleanup();

  // Verify Step 3 English Storyboard localization & separated drawers directly
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Offline"));
  localStorage.setItem("mm-storyboard-current", JSON.stringify({
    projectId: "clean-step3-my",
    history: [],
    form: workflowForm,
    concepts: [],
    selectedConceptId: "",
    storyboard: { ...board(), referencePlan: [{ id: "ref-1", kind: "character", title: "MIN", prompt: "Friendly young man", sceneIds: ["sc1"] }] },
  }));

  render(<App />);
  await waitFor(() => expect(screen.getByText(/သုံးထားသော References:/)).toBeTruthy());
  expect(screen.getByText("Scene ပုံထုတ်ရန် Prompt 1")).toBeTruthy();
  expect(screen.getByText("Google Flow Video Prompt")).toBeTruthy();
  expect(screen.getByText("ပြောစကား / Voiceover:")).toBeTruthy();
  expect(screen.getByText(/8 စက္ကန့် clip/)).toBeTruthy();
  expect(screen.getByText(/Scene များ စုပြင် & Version မှတ်တမ်း/)).toBeTruthy();
  expect(screen.getByText("Export & Flow Runner အဆင့်မြင့်")).toBeTruthy();
});

it("wires Shot breakdown into Step 3, batch-splits scenes sequentially without overwriting shots, packages multi-folder ZIPs, and upgrades subbar Export to Complete ZIP", async () => {
  const twoSceneBoard: Storyboard = {
    projectTitle: "Morning Coffee Shop",
    logline: "May orders coffee while meeting Leo",
    visualBible: "Warm morning daylight",
    continuityRules: ["Keep ceramic cup cream"],
    globalNegativePrompt: "No subtitles or text",
    productionNotes: [],
    scenes: [
      { ...scene("one", false), sceneNumber: 1, title: "Window Arrival" },
      { ...scene("two", false), sceneNumber: 2, title: "Counter Exchange" },
    ],
    referencePlan: [
      { id: "bg-cafe", kind: "background", title: "Coffee Shop", prompt: "Warm sunlit cafe", sceneIds: ["one", "two"] },
    ],
  };

  localStorage.setItem("mm-storyboard-current", JSON.stringify({
    projectId: "shot-batch-export-zip",
    history: [],
    form,
    concepts: [],
    selectedConceptId: "",
    storyboard: twoSceneBoard,
  }));

  const makeGeneratedShot = (shotNumber: number, tag: string) => ({
    shotNumber,
    title: `${tag} Shot ${shotNumber}`,
    purpose: "Advance scene beat with dynamic framing",
    shotSize: shotNumber === 1 ? "Medium wide" : "Close-up reaction",
    cameraMovement: shotNumber === 1 ? "Gentle dolly push-in" : "Subtle orbital arc",
    action: `${tag} performs beat ${shotNumber}`,
    durationSeconds: 8,
    openingFrame: `${tag} opening frame ${shotNumber}`,
    finalFrame: `${tag} final frame ${shotNumber}`,
    imagePrompt: `GENERATE THE STORYBOARD IMAGE NOW. NO TEXT IN THE IMAGE. ${tag} opening ${shotNumber}.`,
    flowPrompt: completeRegeneratedFlowPrompt,
    referenceAssets: ["Coffee Shop"],
    negativePrompt: "No subtitles",
    voiceover: "",
    audioNotes: "Soft cafe ambience",
    sfx: "Ceramic cup tap",
    backgroundMusic: "",
  });

  let shotCall = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
    if (url.includes("/api/gemini/status")) {
      return new Response(JSON.stringify({ configured: true, defaultModel: DEFAULT_GEMINI_MODEL, imageModel: "gemini-nano-banana-2.1" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (url.includes("/api/gemini/generate-json")) {
      shotCall += 1;
      const tag = shotCall === 1 ? "Arrival" : "Counter";
      return new Response(JSON.stringify({
        data: {
          shots: [makeGeneratedShot(1, tag), makeGeneratedShot(2, tag)],
        },
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
  });

  const originalCreateObjectUrl = URL.createObjectURL;
  const originalRevokeObjectUrl = URL.revokeObjectURL;
  const downloads: string[] = [];
  const capturedBlobs: Blob[] = [];
  URL.createObjectURL = vi.fn((blob: Blob | MediaSource) => {
    if (blob instanceof Blob) capturedBlobs.push(blob);
    return "blob:mock-zip";
  });
  URL.revokeObjectURL = vi.fn();
  const anchorSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push(this.download);
  });

  try {
    render(<App />);
    await waitFor(() => expect(screen.getByRole("button", { name: /^Shot breakdown$/i })).toBeTruthy());

    // Keep top navigation uncluttered (no Split shots clutter)
    expect(screen.queryByRole("button", { name: "Split shots" })).toBeNull();

    // Open Shot breakdown tab in Step 3 & run 1-click Split all missing scenes
    fireEvent.click(screen.getByRole("button", { name: /^Shot breakdown$/i }));
    const splitAllBtn = screen.getByRole("button", { name: /Split all missing scenes \(2\)/i }) as HTMLButtonElement;
    await waitFor(() => expect(splitAllBtn.disabled).toBe(false));
    fireEvent.click(splitAllBtn);

    await waitFor(() => expect(screen.getByText(/Generated shots across 2 scene\(s\) \(4 total shots\)/i)).toBeTruthy());
    expect(shotCall).toBe(2);
    expect(screen.getByRole("button", { name: /Shot breakdown \(4\)/i })).toBeTruthy();

    // Verify top subbar Export now triggers Complete Flow ZIP instead of single flat TXT
    const exportBtn = screen.getByRole("button", { name: /^Export$/i }) as HTMLButtonElement;
    await waitFor(() => expect(exportBtn.disabled).toBe(false));
    fireEvent.click(exportBtn);
    await waitFor(() => expect(downloads.some((name) => name.endsWith("-flow-scenes.zip"))).toBe(true));

    const zipBlob = capturedBlobs.find((blob) => blob.size > 0);
    expect(zipBlob).toBeTruthy();
    const archiveBytes = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(zipBlob!);
    });
    const unpacked = await JSZip.loadAsync(archiveBytes);
    const fileNames = Object.keys(unpacked.files);
    expect(fileNames).toContain("flow-tool-bundle.json");
    expect(fileNames).toContain("shot-prompts.txt");
    expect(fileNames).toContain("broll-prompts.txt");
    expect(fileNames).toContain("b-roll/BR01-video-prompt.txt");
    expect(fileNames).toContain("b-roll/BR01-image-prompt.txt");
    expect(fileNames).toContain("scene-01/shots/shot-01-video-prompt.txt");
    expect(fileNames).toContain("scene-01/shots/shot-02-video-prompt.txt");
    expect(fileNames).toContain("scene-02/shots/shot-01-video-prompt.txt");
    expect(fileNames).toContain("scene-02/shots/shot-02-video-prompt.txt");

    const bundleText = await unpacked.file("flow-tool-bundle.json")!.async("string");
    const parsedBundle = JSON.parse(bundleText) as { scenes: Array<{ shots?: unknown[] }>; bRolls?: Array<{ code: string }> };
    expect(parsedBundle.scenes[0].shots).toHaveLength(2);
    expect(parsedBundle.scenes[1].shots).toHaveLength(2);
    expect(parsedBundle.bRolls?.length).toBeGreaterThanOrEqual(2);
    expect(parsedBundle.bRolls?.[0].code).toBe("BR01");

    // Verify B-Roll tab also renders export actions (Complete Flow ZIP) cleanly
    fireEvent.click(screen.getByRole("button", { name: /^B-Roll$/i }));
    expect(screen.getByRole("button", { name: /Complete Flow ZIP/i })).toBeTruthy();
  } finally {
    anchorSpy.mockRestore();
    URL.createObjectURL = originalCreateObjectUrl;
    URL.revokeObjectURL = originalRevokeObjectUrl;
  }

  // Also verify BurmeseDraftEditor exposes the "Shot ခွဲရန်" tab cleanly in Step 3
  cleanup();
  render(
    <BurmeseDraftEditor
      referencesLocked
      board={{ ...twoSceneBoard, promptLanguage: "my" }}
      form={form}
      busy={false}
      uiLang="my"
      onChange={vi.fn()}
      onTranslate={vi.fn()}
      onSave={vi.fn()}
      onRetryReferences={vi.fn()}
    />,
  );
  expect(screen.getByRole("button", { name: /Shot ခွဲရန်/i })).toBeTruthy();
});

it("supports curated sub-styles, dedicated custom style notes separate from referenceNotes, and reusable My Saved Styles", async () => {
  localStorage.setItem("mm-storyboard-ui-language", "en");
  render(<App />);
  const select2d = await screen.findByRole("button", { name: /2D motion graphics/i });
  await waitFor(() => expect((select2d as HTMLButtonElement).disabled).toBe(false));

  // Switch to 2D motion graphics and inspect sub-styles
  fireEvent.click(select2d);
  expect(screen.getByRole("button", { name: /Flat Vector Explainer/i })).toBeTruthy();
  expect(screen.getByRole("button", { name: /Isometric Tech & Data/i })).toBeTruthy();

  // Select a curated sub-style, then switch main style to Realistic tutorial
  fireEvent.click(screen.getByRole("button", { name: /Flat Vector Explainer/i }));
  fireEvent.click(screen.getByRole("button", { name: /Realistic tutorial/i }));
  expect(screen.getByRole("button", { name: /Bright Studio Desk/i })).toBeTruthy();
  expect(screen.getByRole("button", { name: /Overhead Hands-On Demo/i })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Overhead Hands-On Demo/i }));

  // Dedicated custom style input stays completely separate from Reference notes
  const customInput = screen.getByLabelText(/Custom sub-style & look notes/i) as HTMLInputElement;
  fireEvent.change(customInput, { target: { value: "Warm editorial pastel grain" } });
  expect(customInput.value).toBe("Warm editorial pastel grain");

  // Save into My Saved Styles
  fireEvent.click(screen.getByRole("button", { name: /Save to My Styles/i }));
  const styleNameInput = screen.getByLabelText(/Saved style name/i) as HTMLInputElement;
  fireEvent.change(styleNameInput, { target: { value: "Kitchen Overhead Series" } });
  fireEvent.click(screen.getByRole("button", { name: /^Save Style$/i }));

  expect(screen.getByRole("button", { name: /^Kitchen Overhead Series/i })).toBeTruthy();
  const storedStyles = JSON.parse(localStorage.getItem("mm-storyboard-saved-styles") || "[]") as Array<{ name: string; visualStyle: string; visualSubStyle?: string; customVisualStyle?: string }>;
  expect(storedStyles).toHaveLength(1);
  expect(storedStyles[0]).toMatchObject({
    name: "Kitchen Overhead Series",
    visualStyle: "Realistic tutorial",
    visualSubStyle: "tut-overhead-hands",
    customVisualStyle: "Warm editorial pastel grain",
  });

  // Switch style and type a brand-new topic + reference notes, then reapply saved style -> topic & referenceNotes remain intact
  const topicBox = screen.getByPlaceholderText(/Describe your video topic/i) as HTMLTextAreaElement;
  fireEvent.change(topicBox, { target: { value: "Mohinga noodle prep step by step" } });
  fireEvent.click(screen.getByRole("button", { name: /Production settings/i }));
  const refNotesBox = screen.getByLabelText(/^Reference notes/i) as HTMLTextAreaElement;
  fireEvent.change(refNotesBox, { target: { value: "Clay pot and wooden ladle on teak table" } });

  fireEvent.click(screen.getByRole("button", { name: /3D animation/i }));
  fireEvent.change(customInput, { target: { value: "" } });

  fireEvent.click(screen.getByRole("button", { name: /^Kitchen Overhead Series/i }));
  expect(topicBox.value).toBe("Mohinga noodle prep step by step");
  expect(refNotesBox.value).toBe("Clay pot and wooden ladle on teak table");
  expect(customInput.value).toBe("Warm editorial pastel grain");
  expect(screen.getByRole("button", { name: /^Overhead Hands-On Demo/i }).getAttribute("aria-pressed")).toBe("true");
});

it("locks storyboard visualBible via Save as My Style and restores savedStyles across ZIP archive", async () => {
  localStorage.setItem("mm-storyboard-ui-language", "en");
  const testBoard = {
    ...board(),
    visualBible: "Muted cobalt slate wall, brass desk lamp 2900K, shallow 50mm bokeh",
  };
  localStorage.setItem("mm-storyboard-current", JSON.stringify({
    projectId: "style-lock-project",
    form: { ...form, visualStyle: "Cinematic live action", visualSubStyle: "cin-moody-noir" },
    concepts: [],
    selectedConceptId: "",
    storyboard: testBoard,
    history: [],
  }));

  render(<App />);
  const saveAsMyStyleBtn = await screen.findByRole("button", { name: /Save as My Style/i });
  await waitFor(() => expect((saveAsMyStyleBtn as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(saveAsMyStyleBtn);

  const channelNameInput = screen.getByLabelText(/Channel style name/i) as HTMLInputElement;
  fireEvent.change(channelNameInput, { target: { value: "Noir Studio Brand" } });
  fireEvent.click(screen.getByRole("button", { name: /Save Style Lock/i }));
  expect(screen.getByRole("button", { name: /Saved "Noir Studio Brand"/i })).toBeTruthy();

  // Navigate back to Brief -> My Saved Styles should show Style DNA locked & activate banner on apply
  fireEvent.click(screen.getByRole("button", { name: /1.*Brief/i }));
  const savedCardBtn = await screen.findByRole("button", { name: /^Noir Studio Brand/i });
  expect(savedCardBtn.textContent).toContain("Style DNA locked");
  fireEvent.click(savedCardBtn);
  expect(screen.getByText(/Channel Style DNA Lock active/i)).toBeTruthy();
  expect(screen.getByText(/Muted cobalt slate wall/i)).toBeTruthy();

  // Verify projectArchive preserves savedStyles
  const stored = JSON.parse(localStorage.getItem("mm-storyboard-saved-styles") || "[]");
  const blob = await createArchive({
    format: "mm-storyboard",
    version: 1,
    project: {
      id: "p-style",
      title: "Noir Studio",
      savedAt: "2026-12-08T00:00:00.000Z",
      form,
      concepts: [],
      selectedConceptId: "",
      storyboard: testBoard,
    },
    references: [],
    assets: [],
    presets: [],
    savedStyles: stored,
  });
  const unpacked = await readArchive(new File([blob], "with-styles.zip"));
  expect(unpacked.savedStyles).toHaveLength(1);
  expect(unpacked.savedStyles?.[0].lockedVisualBible).toBe(testBoard.visualBible);
});

it("auto-completes partial 2-choice screenplay responses up to 3 and never exposes raw Zod JSON", async () => {
  localStorage.setItem("mm-storyboard-ui-language", "my");
  const fullSceneBody = (n: number) =>
    `${n}။ ကော်ဖီဆိုင် - မနက်ခင်း\nမေသည် ပြတင်းပေါက်နားမှ နေရောင်ခြည်အောက်တွင် ကော်ဖီပူပူတစ်ခွက်ကို ကိုင်ပြီး စိတ်လှုပ်ရှားစွာ ပြုံးလိုက်သည်။`;
  const fullScreenplay = (tag: string) =>
    [1, 2, 3, 4].map((n) => `${fullSceneBody(n)} (${tag})`).join("\n\n");

  const reply = (value: unknown) =>
    new Response(JSON.stringify({ data: value, modelUsed: "gemini-4-hydrogen" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });

  let generateCallCount = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    if (String(url) === "/api/gemini/status") {
      return new Response(
        JSON.stringify({ configured: true, defaultModel: "gemini-4-hydrogen", imageModel: "gemini-nano-banana-2.1" }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    generateCallCount += 1;
    const body = JSON.parse(String(init?.body || "{}")) as { prompt?: string };
    if (generateCallCount === 1) {
      // Simulate gemini-4-hydrogen returning only 2 choices instead of 3
      return reply({
        choices: [
          { title: "ရွေးချယ်မှု ၁", screenplay: fullScreenplay("A") },
          { title: "ရွေးချယ်မှု ၂", screenplay: fullScreenplay("B") },
        ],
      });
    }
    expect(body.prompt).toContain("EXACTLY 1 MORE");
    return reply({
      choices: [{ title: "ရွေးချယ်မှု ၃", screenplay: fullScreenplay("C") }],
    });
  });

  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "မြန်မာ" }));
  await waitFor(() =>
    expect((screen.getByRole("button", { name: "မြန်မာဇာတ်ညွှန်း ၃ မျိုးရေးပေး" }) as HTMLButtonElement).disabled).toBe(false),
  );
  fireEvent.change(screen.getByLabelText(/ဘယ်လိုဗီဒီယို ဖန်တီးချင်ပါသလဲ/), { target: { value: "Coffee morning" } });
  fireEvent.click(screen.getByRole("button", { name: "မြန်မာဇာတ်ညွှန်း ၃ မျိုးရေးပေး" }));

  await waitFor(() => expect(screen.getAllByRole("button", { name: /ဇာတ်ညွှန်း [123] ရွေးမယ်/ })).toHaveLength(3));
  expect(generateCallCount).toBe(2);
  expect(document.body.textContent).not.toContain('"too_small"');
});

it("falls back gracefully to 1 valid screenplay when completion fails and formats empty responses cleanly", async () => {
  localStorage.setItem("mm-storyboard-ui-language", "my");
  const fullSceneBody = (n: number) =>
    `${n}။ ကော်ဖီဆိုင် - မနက်ခင်း\nမေသည် ပြတင်းပေါက်နားမှ နေရောင်ခြည်အောက်တွင် ကော်ဖီပူပူတစ်ခွက်ကို ကိုင်ပြီး စိတ်လှုပ်ရှားစွာ ပြုံးလိုက်သည်။`;
  const oneScreenplay = [1, 2, 3, 4].map((n) => fullSceneBody(n)).join("\n\n");

  let callIndex = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (String(url) === "/api/gemini/status") {
      return new Response(
        JSON.stringify({ configured: true, defaultModel: "gemini-4-hydrogen", imageModel: "gemini-nano-banana-2.1" }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    callIndex += 1;
    if (callIndex === 1) {
      return new Response(JSON.stringify({ data: { choices: [{ title: "တစ်မျိုးတည်း", screenplay: oneScreenplay }] } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    // Completion call fails -> should still keep the 1 valid choice!
    return new Response(JSON.stringify({ data: { choices: [] } }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });

  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "မြန်မာ" }));
  await waitFor(() =>
    expect((screen.getByRole("button", { name: "မြန်မာဇာတ်ညွှန်း ၃ မျိုးရေးပေး" }) as HTMLButtonElement).disabled).toBe(false),
  );
  fireEvent.change(screen.getByLabelText(/ဘယ်လိုဗီဒီယို ဖန်တီးချင်ပါသလဲ/), { target: { value: "Solo story" } });
  fireEvent.click(screen.getByRole("button", { name: "မြန်မာဇာတ်ညွှန်း ၃ မျိုးရေးပေး" }));

  await waitFor(() => expect(screen.getByRole("button", { name: "ဇာတ်ညွှန်း 1 ရွေးမယ်" })).toBeTruthy());
  expect(screen.getByText(/ဇာတ်ညွှန်း 1 မျိုးရပါပြီ/)).toBeTruthy();
  expect(document.body.textContent).not.toContain('"too_small"');
});

it("recovers from mm-storyboard-saved-projects size quota via compaction + IndexedDB during Save and Generate", async () => {
  localStorage.setItem("mm-storyboard-ui-language", "my");
  const fullSceneBody = (n: number) =>
    `${n}။ ကော်ဖီဆိုင် - မနက်ခင်း\nမေသည် ပြတင်းပေါက်နားမှ နေရောင်ခြည်အောက်တွင် ကော်ဖီပူပူတစ်ခွက်ကို ကိုင်ပြီး စိတ်လှုပ်ရှားစွာ ပြုံးလိုက်သည်။`;
  const oneScreenplay = [1, 2, 3, 4].map((n) => fullSceneBody(n)).join("\n\n");

  const largeOldProject = {
    id: "old-heavy-proj",
    title: "Old Project",
    savedAt: "2026-12-07T00:00:00.000Z",
    form,
    concepts: [],
    selectedConceptId: "",
    storyboard: {
      ...board(),
      englishJson: "x".repeat(6000),
    },
    history: [],
  };
  localStorage.setItem("mm-storyboard-saved-projects", JSON.stringify([largeOldProject]));

  const originalSetItem = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
    if (key === "mm-storyboard-saved-projects" && value.length > 3500) {
      throw new DOMException(
        "Failed to execute 'setItem' on 'Storage': Setting the value of 'mm-storyboard-saved-projects' exceeded the quota.",
        "QuotaExceededError",
      );
    }
    return originalSetItem.call(this, key, value);
  });

  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (String(url) === "/api/gemini/status") {
      return new Response(
        JSON.stringify({ configured: true, defaultModel: DEFAULT_GEMINI_MODEL, imageModel: "gemini-nano-banana-2.1" }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return new Response(
      JSON.stringify({
        data: {
          choices: [1, 2, 3].map((n) => ({
            title: `ဇာတ်လမ်း ${n}`,
            screenplay: oneScreenplay,
          })),
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  });

  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "မြန်မာ" }));
  await waitFor(() =>
    expect((screen.getByRole("button", { name: "မြန်မာဇာတ်ညွှန်း ၃ မျိုးရေးပေး" }) as HTMLButtonElement).disabled).toBe(false),
  );
  fireEvent.change(screen.getByLabelText(/ဘယ်လိုဗီဒီယို ဖန်တီးချင်ပါသလဲ/), { target: { value: "New Quota Safe Topic" } });
  fireEvent.click(screen.getByRole("button", { name: /^သိမ်းမယ်$/ }));

  await waitFor(() => {
    expect(document.body.textContent).not.toContain("exceeded the quota");
  });

  fireEvent.click(screen.getByRole("button", { name: "မြန်မာဇာတ်ညွှန်း ၃ မျိုးရေးပေး" }));
  await waitFor(() => expect(screen.getAllByRole("button", { name: /ဇာတ်ညွှန်း [123] ရွေးမယ်/ })).toHaveLength(3));
  expect(document.body.textContent).not.toContain("exceeded the quota");
});




it("restores the complete library before persisting its compacted mirror", async () => {
  const storage = await import("./lib/projectLibraryStorage");
  const project = { id: "recovery", title: "Recovery", savedAt: new Date().toISOString(), form, concepts: [], selectedConceptId: "", storyboard: board(), history: checkpoint([], board(), "Original version") };
  expect(await storage.saveProjectsToIdb([project])).toBe(true);
  localStorage.setItem(storage.SAVED_PROJECTS_STORAGE_KEY, JSON.stringify([{ ...project, history: [] }]));
  localStorage.setItem(storage.SAVED_PROJECTS_OVERFLOW_KEY, "1");
  render(<App />);
  await waitFor(() => {
    const restored = JSON.parse(localStorage.getItem(storage.SAVED_PROJECTS_STORAGE_KEY)!);
    expect(restored[0].history[0]?.label).toBe("Original version");
  });
});
