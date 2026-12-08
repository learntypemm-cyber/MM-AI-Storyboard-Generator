import type { BoardVersion, Scene, Storyboard } from "../types";

// A model response may update creative content, never identity, locks or reference bindings.
export function sceneRepairPatch(value: Partial<Scene>): Partial<Scene> {
  const fields = ["sfx", "backgroundMusic", "title", "objective", "visualDescription", "shotSize", "cameraMovement", "lighting", "mood", "action", "flowPrompt", "voiceover", "onscreenText", "audioNotes", "transition", "negativePrompt", "openingFrame", "finalFrame"] as const;
  const patch: Partial<Scene> = {};
  for (const field of fields) if (typeof value[field] === "string") patch[field] = value[field];
  if (typeof value.durationSeconds === "number" && Number.isFinite(value.durationSeconds) && value.durationSeconds > 0 && value.durationSeconds <= 600) patch.durationSeconds = value.durationSeconds;
  if (value.backgroundAngle && ["A", "B", "C", "D"].includes(value.backgroundAngle)) patch.backgroundAngle = value.backgroundAngle;
  if (value.handoff === "CUT" || value.handoff === "CONTINUATION") patch.handoff = value.handoff;
  if (Array.isArray(value.referenceAssets) && value.referenceAssets.every((item) => typeof item === "string")) patch.referenceAssets = value.referenceAssets;
  return patch;
}

export function checkpoint(history: BoardVersion[], storyboard: Storyboard, label: string): BoardVersion[] {
  return [{ id: crypto.randomUUID(), label, createdAt: new Date().toISOString(), storyboard: structuredClone(storyboard) }, ...history].slice(0, 30);
}
export function popUndoVersion(history: BoardVersion[]): { version: BoardVersion | null; remaining: BoardVersion[] } {
  if (!history.length) return { version: null, remaining: history };
  return { version: history[0], remaining: history.slice(1) };
}
export function patchScene(board: Storyboard, id: string, patch: Partial<Scene>): Storyboard {
  return { ...board, scenes: board.scenes.map((scene) => scene.id === id && !scene.locked ? { ...scene, ...patch, id: scene.id, sceneNumber: scene.sceneNumber } : scene) };
}
function sanitizeBrokenContinuations(scenes: Scene[], previousNextById: Map<string, string | null>): Scene[] {
  return scenes.map((scene, index) => {
    const nextId = index + 1 < scenes.length ? scenes[index + 1].id : null;
    const isLast = nextId === null;
    const neighborChanged = previousNextById.get(scene.id) !== nextId;
    const handoff = scene.handoff === "CONTINUATION" && (isLast || neighborChanged) ? "CUT" : scene.handoff;
    return { ...scene, sceneNumber: index + 1, handoff };
  });
}

function remapBRollsForScenes(board: Storyboard, nextScenes: Scene[]): Storyboard["bRolls"] {
  if (!board.bRolls?.length) return board.bRolls;
  const newNumberById = new Map<string, number>(nextScenes.map((scene) => [scene.id, scene.sceneNumber]));
  const oldNumberToNewNumber = new Map<number, number | null>();
  for (const oldScene of board.scenes) {
    oldNumberToNewNumber.set(oldScene.sceneNumber, newNumberById.get(oldScene.id) ?? null);
  }
  return board.bRolls.map((clip) => ({
    ...clip,
    targetSceneNumber: clip.targetSceneNumber !== null
      ? (oldNumberToNewNumber.has(clip.targetSceneNumber) ? oldNumberToNewNumber.get(clip.targetSceneNumber)! : clip.targetSceneNumber)
      : null,
  }));
}

export function reorderScene(board: Storyboard, id: string, direction: number): Storyboard {
  const scenes = [...board.scenes];
  const from = scenes.findIndex((scene) => scene.id === id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= scenes.length) return board;
  const previousNextById = new Map<string, string | null>(
    scenes.map((scene, index) => [scene.id, index + 1 < scenes.length ? scenes[index + 1].id : null]),
  );
  [scenes[from], scenes[to]] = [scenes[to], scenes[from]];
  const nextScenes = sanitizeBrokenContinuations(scenes, previousNextById);
  return {
    ...board,
    scenes: nextScenes,
    ...(board.bRolls ? { bRolls: remapBRollsForScenes(board, nextScenes) } : {}),
  };
}

export function deleteScene(board: Storyboard, id: string): Storyboard {
  if (board.scenes.length <= 1) return board;
  const target = board.scenes.find((scene) => scene.id === id);
  if (!target || target.locked) return board;
  const previousNextById = new Map<string, string | null>(
    board.scenes.map((scene, index) => [scene.id, index + 1 < board.scenes.length ? board.scenes[index + 1].id : null]),
  );
  const remaining = board.scenes.filter((scene) => scene.id !== id);
  const nextScenes = sanitizeBrokenContinuations(remaining, previousNextById);
  return {
    ...board,
    scenes: nextScenes,
    ...(board.referencePlan
      ? {
          referencePlan: board.referencePlan.map((ref) => ({
            ...ref,
            sceneIds: ref.sceneIds.filter((sceneId) => sceneId !== id),
          })),
        }
      : {}),
    ...(board.bRolls ? { bRolls: remapBRollsForScenes(board, nextScenes) } : {}),
  };
}

