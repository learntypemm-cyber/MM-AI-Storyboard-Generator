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
  });
});