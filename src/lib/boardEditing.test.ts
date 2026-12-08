import { describe, expect, it } from "vitest";
import { checkpoint, deleteScene, popUndoVersion } from "./boardEditing";
import type { Scene, Storyboard } from "../types";

const makeScene = (id: string, sceneNumber: number, locked = false): Scene => ({
  id,
  sceneNumber,
  title: "Scene " + sceneNumber,
  durationSeconds: 8,
  objective: "Obj",
  visualDescription: "Vis",
  shotSize: "Medium",
  cameraMovement: "Static",
  lighting: "Warm",
  mood: "Calm",
  action: "Act",
  flowPrompt: "NO TEXT IN THE IMAGE.",
  voiceover: "Hello",
  onscreenText: "",
  audioNotes: "Ambient",
  transition: "Cut",
  referenceAssets: [],
  negativePrompt: "",
  openingFrame: "Open",
  finalFrame: "Close",
  handoff: "CUT",
  locked,
});

const makeBoard = (scenes: Scene[]): Storyboard => ({
  projectTitle: "Test",
  logline: "Logline",
  visualBible: "Bible",
  continuityRules: [],
  globalNegativePrompt: "",
  productionNotes: [],
  scenes,
});

describe("boardEditing popUndoVersion", () => {
  it("returns null when history is empty", () => {
    const result = popUndoVersion([]);
    expect(result.version).toBeNull();
    expect(result.remaining).toEqual([]);
  });

  it("pops the most recent checkpoint and restores a deleted scene cleanly", () => {
    const initial = makeBoard([makeScene("s1", 1), makeScene("s2", 2)]);
    const history = checkpoint([], initial, "Before deleting scene 2");
    const afterDelete = deleteScene(initial, "s2");
    expect(afterDelete.scenes).toHaveLength(1);

    const { version, remaining } = popUndoVersion(history);
    expect(version?.label).toBe("Before deleting scene 2");
    expect(version?.storyboard.scenes).toHaveLength(2);
    expect(version?.storyboard.scenes[1].id).toBe("s2");
    expect(remaining).toHaveLength(0);
  });
});
