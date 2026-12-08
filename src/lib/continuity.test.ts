import { describe, expect, it } from "vitest";
import type { Scene, Storyboard } from "../types";
import { auditScene, auditSceneContinuity } from "./audit";
import { incomingContinuityContext, outgoingContinuityContext, sceneNeighborSummary } from "./sceneContinuity";

const scene = {
  id:"s1", openingFrame:"Bobo waits before fireworks start",
  visualDescription:"Bobo and Mohmoh wait", action:"Both are waiting", flowPrompt:"",
} as Scene;
const board = {
  scenes:[scene], referencePlan:[
    {id:"dog",kind:"character",title:"BOBO",prompt:"White dog",sceneIds:["s1"]},
    {id:"cat",kind:"character",title:"MOHMOH",prompt:"Black cat",sceneIds:[]},
  ],
} as Storyboard;

describe("continuity audit", () => {
  it("flags a missing character reference", () => {
    expect(auditSceneContinuity(scene,board)[0].ok).toBe(false);
  });
  it("passes when all named characters are linked", () => {
    const complete = {...board, referencePlan:board.referencePlan!.map(r => ({...r,sceneIds:["s1"]}))};
    expect(auditSceneContinuity(scene,complete).every(i => i.ok)).toBe(true);
  });
  it("finds a conflicting opening state", () => {
    const changed = {...scene,visualDescription:"Fireworks explode overhead"};
    expect(auditSceneContinuity(changed,board)[2].ok).toBe(false);
  });
  it("allows structured beat timecode ranges in auditScene while still flagging text bleed", () => {
    const timedScene = {
      ...scene,
      durationSeconds: 8,
      audioNotes: "Soft cafe ambience",
      openingFrame: "Cup on table",
      finalFrame: "Cup raised",
      flowPrompt: "NO TEXT IN THE IMAGE.\n(00:00-00:04) Medium shot. Opening frame: cup on table.\n(00:04-00:08) Slow push-in. Final frame: cup raised.",
    } as Scene;
    const textBleedCheck = (target: Scene) => auditScene(target).find((item) => item.label === "Text-bleed check")?.ok;
    expect(textBleedCheck(timedScene)).toBe(true);
    expect(textBleedCheck({ ...timedScene, flowPrompt: timedScene.flowPrompt + " Warm #ffcc00 light." })).toBe(false);
    expect(textBleedCheck({ ...timedScene, flowPrompt: timedScene.flowPrompt + " Lit at 5600K." })).toBe(false);
    expect(textBleedCheck({ ...timedScene, flowPrompt: timedScene.flowPrompt + " Scene 1 title card." })).toBe(false);
    expect(textBleedCheck({ ...timedScene, flowPrompt: timedScene.flowPrompt + " Clock reads 08:30." })).toBe(false);
  });

  it("builds incoming/outgoing bridges for CONTINUATION and same-location CUT scenes and audits broken handoffs", () => {
    const first: Scene = {
      ...scene,
      id: "s1",
      sceneNumber: 1,
      title: "Enter cafe",
      backgroundAngle: "A",
      lighting: "Warm morning light",
      openingFrame: "May opens the wooden cafe door",
      finalFrame: "May stands by the counter holding a menu",
      handoff: "CONTINUATION",
      transition: "Continuous motion handoff",
    };
    const second: Scene = {
      ...scene,
      id: "s2",
      sceneNumber: 2,
      title: "Order coffee",
      backgroundAngle: "B",
      lighting: "Warm morning light",
      openingFrame: "May stands by the counter holding a menu and looks at the barista",
      finalFrame: "Barista hands May a ceramic cup",
      handoff: "CUT",
      transition: "Match-on-action cut",
    };
    const third: Scene = {
      ...scene,
      id: "s3",
      sceneNumber: 3,
      title: "Sip coffee",
      backgroundAngle: "C",
      lighting: "Warm morning light",
      openingFrame: "May sits beside the window with the ceramic cup",
      finalFrame: "May smiles warmly",
      handoff: "CUT",
      transition: "Fade out",
    };
    const chainedBoard: Storyboard = {
      ...board,
      scenes: [first, second, third],
      referencePlan: [
        { id: "cafe", kind: "background", title: "Cafe", prompt: "Cozy cafe", sceneIds: ["s1", "s2", "s3"] },
      ],
    };

    expect(incomingContinuityContext(second, chainedBoard, "en")).toContain("Continuous handoff from Scene 1");
    expect(incomingContinuityContext(second, chainedBoard, "en")).toContain(first.finalFrame);
    expect(outgoingContinuityContext(first, chainedBoard, "en")).toContain("Continuous handoff into Scene 2");
    expect(outgoingContinuityContext(first, chainedBoard, "en")).toContain(second.openingFrame);
    expect(incomingContinuityContext(third, chainedBoard, "en")).toContain("Same-location cut from Scene 2");
    expect(incomingContinuityContext(third, chainedBoard, "en")).toContain("B / right side -> C / back / reverse");
    expect(sceneNeighborSummary(second, chainedBoard).previousScene?.finalFrame).toBe(first.finalFrame);
    expect(sceneNeighborSummary(second, chainedBoard).nextScene?.openingFrame).toBe(third.openingFrame);

    const handoffCheck = (target: Scene, targetBoard: Storyboard) =>
      auditSceneContinuity(target, targetBoard).find((item) => item.label === "Scene-to-scene handoff")?.ok;
    expect(handoffCheck(second, chainedBoard)).toBe(true);
    expect(handoffCheck({ ...second, openingFrame: "" }, chainedBoard)).toBe(false);
    expect(handoffCheck({ ...third, handoff: "CONTINUATION" }, { ...chainedBoard, scenes: [first, second, { ...third, handoff: "CONTINUATION" }] })).toBe(false);

    // Deeper audit checks: disjoint backgrounds, Day/Night lighting jump, disjoint characters on CONTINUATION
    const disjointBgBoard: Storyboard = {
      ...chainedBoard,
      referencePlan: [
        { id: "cafe", kind: "background", title: "Cafe", prompt: "Cozy cafe", sceneIds: ["s1"] },
        { id: "park", kind: "background", title: "Park", prompt: "Sunny park", sceneIds: ["s2"] },
      ],
    };
    expect(handoffCheck(second, disjointBgBoard)).toBe(false);

    const nightJumpBoard: Storyboard = {
      ...chainedBoard,
      scenes: [first, { ...second, lighting: "Dark midnight neon light" }, third],
    };
    expect(handoffCheck(nightJumpBoard.scenes[1], nightJumpBoard)).toBe(false);

    const disjointCharBoard: Storyboard = {
      ...chainedBoard,
      referencePlan: [
        { id: "cafe", kind: "background", title: "Cafe", prompt: "Cozy cafe", sceneIds: ["s1", "s2"] },
        { id: "may", kind: "character", title: "MAY", prompt: "May", sceneIds: ["s1"] },
        { id: "leo", kind: "character", title: "LEO", prompt: "Leo", sceneIds: ["s2"] },
      ],
    };
    expect(handoffCheck(second, disjointCharBoard)).toBe(false);
  });

  it("syncs 00:00 flowPrompt beat on linkAdjacentScenes and clears broken CONTINUATION on reorder/delete", async () => {
    const { linkAdjacentScenes, syncOpeningBeatInFlowPrompt } = await import("./sceneContinuity");
    const { reorderScene, deleteScene } = await import("./boardEditing");

    const synced = syncOpeningBeatInFlowPrompt(
      "NO TEXT IN THE IMAGE.\n(00:00-00:03) Old mismatched opening.\n(00:03-00:08) She walks forward.\nOpening frame: Old mismatched opening.",
      "May stands at the door holding a red umbrella",
    );
    expect(synced).toContain("(00:00-00:03) May stands at the door holding a red umbrella");
    expect(synced).toContain("(00:03-00:08) She walks forward.");
    expect(synced).toContain("Opening frame: May stands at the door holding a red umbrella");

    const s1 = { ...scene, id: "s1", sceneNumber: 1, finalFrame: "May lifts the ceramic cup", handoff: "CUT", fullVideoPrompt: "STALE S1 FULL VIDEO", fullImagePrompt: "STALE S1 FULL IMG", fullPromptSource: "old" } as Scene;
    const s2 = { ...scene, id: "s2", sceneNumber: 2, openingFrame: "Old opening", finalFrame: "May sets the cup down", flowPrompt: "NO TEXT IN THE IMAGE.\n(00:00-00:04) Old opening.\n(00:04-00:08) May smiles.", handoff: "CONTINUATION", fullVideoPrompt: "STALE S2 FULL VIDEO", fullImagePrompt: "STALE S2 FULL IMG", fullPromptSource: "old" } as Scene;
    const s3 = { ...scene, id: "s3", sceneNumber: 3, openingFrame: "May sets the cup down", finalFrame: "May waves", handoff: "CUT" } as Scene;
    const b = {
      ...board,
      scenes: [s1, s2, s3],
      referencePlan: [
        { id: "dog", kind: "character", title: "BOBO", prompt: "White dog", sceneIds: ["s1", "s2", "s3"] },
      ],
      bRolls: [
        { id: "br1", bRollNumber: 1, targetSceneNumber: 2, category: "insert", title: "Cup", purpose: "Detail", durationSeconds: 4, shotSize: "CU", cameraMovement: "Static", lighting: "Warm", mood: "Calm", openingFrame: "Cup", flowPrompt: "NO TEXT IN THE IMAGE.", imagePrompt: "", sfx: "", negativePrompt: "", referenceIds: [], referenceAssets: [] },
        { id: "br2", bRollNumber: 2, targetSceneNumber: 3, category: "atmosphere", title: "Window", purpose: "Mood", durationSeconds: 4, shotSize: "Wide", cameraMovement: "Pan", lighting: "Warm", mood: "Calm", openingFrame: "Window", flowPrompt: "NO TEXT IN THE IMAGE.", imagePrompt: "", sfx: "", negativePrompt: "", referenceIds: [], referenceAssets: [] },
      ],
    } as Storyboard;

    const linked = linkAdjacentScenes(b, "s1", "s2");
    expect(linked.scenes[0].handoff).toBe("CONTINUATION");
    expect(linked.scenes[1].openingFrame).toBe("May lifts the ceramic cup");
    expect(linked.scenes[1].flowPrompt).toContain("(00:00-00:04) May lifts the ceramic cup");
    expect(linked.scenes[0].fullVideoPrompt).toBeUndefined();
    expect(linked.scenes[1].fullVideoPrompt).toBeUndefined();
    expect(linked.scenes[1].fullImagePrompt).toBeUndefined();

    // Reordering s2 down to last position must clear dangling CONTINUATION and remap B-roll targetSceneNumbers
    const reordered = reorderScene(linked, "s2", 1);
    expect(reordered.scenes.map(s => s.id)).toEqual(["s1", "s3", "s2"]);
    expect(reordered.scenes[0].handoff).toBe("CUT");
    expect(reordered.scenes[2].handoff).toBe("CUT");
    expect(reordered.bRolls?.map(clip => clip.targetSceneNumber)).toEqual([3, 2]);

    // Deleting s2 must clear CONTINUATION on s1, null out B-roll targeting s2, remap s3 -> 2, and clean referencePlan.sceneIds
    const deleted = deleteScene(linked, "s2");
    expect(deleted.scenes.map(s => s.id)).toEqual(["s1", "s3"]);
    expect(deleted.scenes[0].handoff).toBe("CUT");
    expect(deleted.bRolls?.map(clip => clip.targetSceneNumber)).toEqual([null, 2]);
    expect(deleted.referencePlan?.[0].sceneIds).toEqual(["s1", "s3"]);

    // Never allow deleting the last remaining scene
    const singleLeft = deleteScene(deleted, "s3");
    expect(singleLeft.scenes).toHaveLength(1);
    const cannotDeleteLast = deleteScene(singleLeft, "s1");
    expect(cannotDeleteLast.scenes).toHaveLength(1);
  });

  it("deduplicates repeated scene titles and rotates consecutive same-location CUT angles locked on A", async () => {
    const { polishGeneratedStoryboardCoverage } = await import("./sceneContinuity");
    const sameBgRef = { id: "bg-cafe", kind: "background" as const, title: "Coffee Shop", prompt: "Warm coffee shop", sceneIds: ["s1", "s2", "s3", "s4"] };
    const repeatedBoard: Storyboard = {
      ...board,
      referencePlan: [sameBgRef],
      scenes: [
        { ...scene, id: "s1", sceneNumber: 1, title: "COFFEE SHOP EVENING", objective: "Establish May waiting by window", backgroundAngle: "A", handoff: "CUT", locked: false },
        { ...scene, id: "s2", sceneNumber: 2, title: "COFFEE SHOP EVENING", objective: "Barista pours hot latte", backgroundAngle: "A", handoff: "CUT", locked: false },
        { ...scene, id: "s3", sceneNumber: 3, title: "COFFEE SHOP EVENING", objective: "May reads phone message with shock", backgroundAngle: "A", handoff: "CONTINUATION", locked: false },
        { ...scene, id: "s4", sceneNumber: 4, title: "COFFEE SHOP EVENING", objective: "May hurries to the counter", backgroundAngle: "A", handoff: "CUT", locked: true },
      ],
    };

    const polished = polishGeneratedStoryboardCoverage(repeatedBoard);
    const titles = polished.scenes.map((s) => s.title);
    expect(titles.slice(0, 3)).not.toContain("COFFEE SHOP EVENING");
    expect(new Set(titles.slice(0, 3)).size).toBe(3);
    // Locked scene preserves original title & angle untouched
    expect(titles[3]).toBe("COFFEE SHOP EVENING");
    expect(polished.scenes[3].backgroundAngle).toBe("A");
    // Same-location CUT scenes break A -> A -> A repetition while preserving s3's incoming CONTINUATION angle
    expect(polished.scenes[0].backgroundAngle).toBe("A");
    expect(polished.scenes[1].backgroundAngle).not.toBe("A");
    expect(polished.scenes[2].backgroundAngle).not.toBe(polished.scenes[1].backgroundAngle);
  });
});