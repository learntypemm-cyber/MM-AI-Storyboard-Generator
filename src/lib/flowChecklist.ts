import type { Storyboard } from "../types";

export type FlowProgressSummary = {
  refsDone: number;
  refsTotal: number;
  scenesDone: number;
  scenesTotal: number;
  bRollsDone: number;
  bRollsTotal: number;
  totalDone: number;
  totalItems: number;
  percent: number;
};

export function flowProgressSummary(board: Storyboard): FlowProgressSummary {
  const refs = board.referencePlan || [];
  const scenes = board.scenes || [];
  const bRolls = board.bRolls || [];
  const refsDone = refs.filter((item) => Boolean(item.flowDone)).length;
  const scenesDone = scenes.filter((item) => Boolean(item.flowDone)).length;
  const bRollsDone = bRolls.filter((item) => Boolean(item.flowDone)).length;
  const totalDone = refsDone + scenesDone + bRollsDone;
  const totalItems = refs.length + scenes.length + bRolls.length;
  const percent = totalItems > 0 ? Math.round((totalDone / totalItems) * 100) : 0;
  return {
    refsDone,
    refsTotal: refs.length,
    scenesDone,
    scenesTotal: scenes.length,
    bRollsDone,
    bRollsTotal: bRolls.length,
    totalDone,
    totalItems,
    percent,
  };
}

export function toggleSceneFlowDone(board: Storyboard, sceneId: string): Storyboard {
  return {
    ...board,
    scenes: board.scenes.map((scene) =>
      scene.id === sceneId ? { ...scene, flowDone: !scene.flowDone } : scene,
    ),
  };
}

export function toggleReferenceFlowDone(board: Storyboard, refId: string): Storyboard {
  if (!board.referencePlan?.length) return board;
  return {
    ...board,
    referencePlan: board.referencePlan.map((ref) =>
      ref.id === refId ? { ...ref, flowDone: !ref.flowDone } : ref,
    ),
  };
}

export function toggleBRollFlowDone(board: Storyboard, bRollId: string): Storyboard {
  if (!board.bRolls?.length) return board;
  return {
    ...board,
    bRolls: board.bRolls.map((clip) =>
      clip.id === bRollId ? { ...clip, flowDone: !clip.flowDone } : clip,
    ),
  };
}

export function resetFlowChecklist(board: Storyboard): Storyboard {
  return {
    ...board,
    scenes: board.scenes.map((scene) => (scene.flowDone ? { ...scene, flowDone: false } : scene)),
    ...(board.referencePlan
      ? { referencePlan: board.referencePlan.map((ref) => (ref.flowDone ? { ...ref, flowDone: false } : ref)) }
      : {}),
    ...(board.bRolls
      ? { bRolls: board.bRolls.map((clip) => (clip.flowDone ? { ...clip, flowDone: false } : clip)) }
      : {}),
  };
}
