// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import "fake-indexeddb/auto";
import {
  compactSavedProject,
  isQuotaExceededError,
  loadProjectsFromIdb,
  mergeSavedProjectLists,
  persistCurrentProjectToLocalStorage,
  persistSavedProjectsToLocalStorage,
  saveProjectsToIdb,
} from "./projectLibraryStorage";
import type { SavedProject, VideoForm } from "../types";

const BASE_FORM: Omit<VideoForm, "referenceImages"> = {
  topic: "Cafe story",
  goal: "Entertain",
  platform: "TikTok",
  targetDuration: 30,
  language: "Burmese",
  audience: "Coffee lovers",
  visualStyle: "Cinematic live action",
  aspectRatio: "9:16",
  flowModel: "Veo 3.1 Fast",
  generationMode: "Text to Video",
  clipDuration: 8,
  audioPolicy: "Voiceover only",
  textPolicy: "No text",
  referenceNotes: "",
};

function makeHeavyProject(id: string, savedAt: string, historyCount = 6): SavedProject {
  const scene = {
    id: `scene-${id}`,
    sceneNumber: 1,
    title: `Scene ${id}`,
    durationSeconds: 8,
    objective: "Hook",
    visualDescription: "Sunlit cafe table",
    shotSize: "Medium",
    cameraMovement: "Push in",
    lighting: "Warm daylight",
    mood: "Cozy",
    action: "Barista pours espresso",
    flowPrompt: "NO TEXT IN THE IMAGE. Smooth camera push in.",
    voiceover: "မင်္ဂလာပါ",
    onscreenText: "",
    audioNotes: "Espresso pour SFX",
    transition: "CUT",
    referenceAssets: [],
    negativePrompt: "No text",
    openingFrame: "Cup on table",
    finalFrame: "Full cup",
    handoff: "CUT" as const,
    fullImagePrompt: "Derived image prompt ".repeat(20),
    fullVideoPrompt: "Derived video prompt ".repeat(20),
    fullPromptSource: "source-hash",
  };
  const board = {
    projectTitle: `Project ${id}`,
    logline: "Logline",
    visualBible: "Warm",
    continuityRules: [],
    globalNegativePrompt: "No text",
    productionNotes: [],
    englishJson: JSON.stringify({ scenes: [scene] }),
    englishSource: "en-source",
    scenes: [scene],
  };
  const history = Array.from({ length: historyCount }, (_, idx) => ({
    id: `ver-${id}-${idx}`,
    label: `Edit ${idx}`,
    createdAt: savedAt,
    storyboard: structuredClone(board),
    screenplay: {
      choices: [{ id: "c1", title: "Opt 1", screenplay: "1. INT. CAFE - DAY\nAction.", versions: ["v1", "v2", "v3", "v4"] }],
      selectedId: "c1",
    },
  }));
  return {
    id,
    title: `Project ${id}`,
    savedAt,
    form: BASE_FORM,
    concepts: [],
    selectedConceptId: "",
    storyboard: board,
    screenplay: {
      choices: [{ id: "c1", title: "Opt 1", screenplay: "1. INT. CAFE - DAY\nAction.", versions: ["v1", "v2", "v3", "v4"] }],
      selectedId: "c1",
      approvedScript: "approved-script-blob",
      approvedInventory: "approved-inv-blob",
    },
    history,
  };
}

describe("projectLibraryStorage", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("detects QuotaExceededError across DOMException and Error shapes", () => {
    expect(isQuotaExceededError(new DOMException("Exceeded", "QuotaExceededError"))).toBe(true);
    expect(isQuotaExceededError(new Error("Failed to execute 'setItem' on 'Storage': exceeded the quota."))).toBe(true);
    expect(isQuotaExceededError(new Error("Network timeout"))).toBe(false);
  });

  it("compacts saved projects progressively while keeping scenes and screenplay content", () => {
    const heavy = makeHeavyProject("p1", "2026-12-08T01:00:00.000Z", 10);
    const light = compactSavedProject(heavy, "light");
    expect(light.history).toHaveLength(4);
    expect(light.history![0].screenplay).toBeUndefined();
    expect(light.history![0].storyboard.englishJson).toBeUndefined();
    expect(light.storyboard?.scenes[0].title).toBe("Scene p1");

    const medium = compactSavedProject(heavy, "medium");
    expect(medium.history).toHaveLength(2);
    expect(medium.storyboard?.englishJson).toBeUndefined();
    expect(medium.screenplay?.choices[0].versions).toEqual([]);

    const stripped = compactSavedProject(heavy, "heavy");
    expect(stripped.history).toEqual([]);
    expect(stripped.screenplay?.approvedScript).toBeUndefined();
    expect(stripped.storyboard?.scenes[0].action).toBe("Barista pours espresso");
  });

  it("automatically compacts & trims localStorage mirror when size quota is exceeded", () => {
    const p1 = makeHeavyProject("newest", "2026-12-08T02:00:00.000Z", 12);
    const p2 = makeHeavyProject("older", "2026-12-08T01:00:00.000Z", 12);
    const originalSetItem = Storage.prototype.setItem;

    // Simulate a strict ~2500-char localStorage ceiling so full payload overflows,
    // forcing progressive compaction + trimming while still allowing small writes.
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
      if (key === "mm-storyboard-saved-projects" && value.length > 2500) {
        throw new DOMException("Exceeded quota", "QuotaExceededError");
      }
      return originalSetItem.call(this, key, value);
    });

    const result = persistSavedProjectsToLocalStorage([p1, p2], "mm-storyboard-saved-projects");
    expect(result.compacted).toBe(true);
    expect(result.storedFullInLocal).toBe(false);
    expect(result.mirroredCount).toBeLessThanOrEqual(2);
  });

  it("compacts current project slot history on quota overflow without crashing", () => {
    const heavy = makeHeavyProject("active", "2026-12-08T02:00:00.000Z", 15);
    const originalSetItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
      if (key === "mm-storyboard-current" && value.length > 3000) {
        throw new DOMException("Exceeded quota", "QuotaExceededError");
      }
      return originalSetItem.call(this, key, value);
    });

    const outcome = persistCurrentProjectToLocalStorage({
      projectId: "active",
      history: heavy.history!,
      form: heavy.form,
      concepts: [],
      selectedConceptId: "",
      storyboard: heavy.storyboard,
      screenplay: heavy.screenplay,
    });
    expect(outcome.compacted).toBe(true);
    const saved = JSON.parse(localStorage.getItem("mm-storyboard-current") || "{}") as { projectId: string };
    expect(saved.projectId).toBe("active");
  });

  it("saves and merges full projects cleanly in IndexedDB", async () => {
    const full = makeHeavyProject("idb-1", "2026-12-08T03:00:00.000Z", 8);
    const ok = await saveProjectsToIdb([full]);
    expect(ok).toBe(true);
    const loaded = await loadProjectsFromIdb();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].history).toHaveLength(8);

    const compactedMirror = compactSavedProject(full, "heavy");
    const merged = mergeSavedProjectLists([compactedMirror], loaded);
    expect(merged).toHaveLength(1);
    expect(merged[0].history).toHaveLength(8);
  });
});
