import { describe, expect, it } from "vitest";
import type { Scene, Storyboard, VideoForm } from "../types";
import { auditScene, auditStoryboard } from "./audit";
import { analyzeStoryboardSceneMerges, streamlineStoryboardScenes } from "./sceneMerge";

const form: VideoForm = {
  topic: "Morning Coffee",
  goal: "Promote cafe",
  platform: "TikTok",
  targetDuration: 16,
  language: "Burmese",
  audience: "Coffee lovers",
  visualStyle: "Cinematic live action",
  aspectRatio: "9:16",
  flowModel: "Veo 3.1 Fast",
  generationMode: "Text to Video",
  clipDuration: 8,
  audioPolicy: "Ambient cafe",
  textPolicy: "No text",
  referenceNotes: "",
  referenceImages: [],
};

const makeScene = (overrides: Partial<Scene> & { id: string; sceneNumber: number }): Scene => ({
  title: "Morning pour",
  durationSeconds: 4,
  objective: "Show May enjoying morning coffee",
  visualDescription: "Warm sunlit wooden cafe counter with ceramic cup",
  shotSize: "Medium close-up",
  cameraMovement: "Static",
  lighting: "Warm morning sunlight",
  mood: "Calm",
  action: "May holds the warm ceramic cup",
  flowPrompt: [
    "NO TEXT IN THE IMAGE.",
    "(00:00-00:04) May holds the warm ceramic cup at the wooden cafe counter.",
    "Opening frame: May holds the ceramic cup.",
    "Final frame: May raises the cup slightly.",
  ].join("\n"),
  voiceover: "",
  onscreenText: "",
  audioNotes: "Soft cafe ambience",
  transition: "Continuous motion handoff",
  referenceAssets: ["MAY", "Cafe"],
  negativePrompt: "No text, no fake UI",
  openingFrame: "May holds the ceramic cup",
  finalFrame: "May raises the cup slightly",
  handoff: "CONTINUATION",
  backgroundAngle: "A",
  sfx: "Cup clink",
  backgroundMusic: "Soft acoustic guitar",
  locked: false,
  ...overrides,
});

const baseBoard = (scenes: Scene[]): Storyboard => ({
  projectTitle: "Coffee Story",
  logline: "May enjoys morning coffee",
  visualBible: "Warm sunlit cafe with wooden counter",
  continuityRules: ["Keep cup in right hand"],
  globalNegativePrompt: "Avoid fake UI or watermarks",
  productionNotes: [],
  referencePlan: [
    { id: "may", kind: "character", title: "MAY", prompt: "Young woman in cream shirt", sceneIds: scenes.map((s) => s.id) },
    { id: "cafe", kind: "background", title: "Cafe", prompt: "Warm wooden cafe interior", sceneIds: scenes.map((s) => s.id) },
  ],
  bRolls: [],
  scenes,
});

describe("sceneMerge", () => {
  it("merges consecutive scenes sharing visual background, framing, and narrative beat and retimes flowPrompt", () => {
    const s1 = makeScene({
      id: "s1",
      sceneNumber: 1,
      durationSeconds: 4,
      voiceover: "မနက်ခင်း ကော်ဖီတစ်ခွက်...",
      openingFrame: "May reaches for the ceramic cup",
      finalFrame: "May lifts the cup halfway",
    });
    const s2 = makeScene({
      id: "s2",
      sceneNumber: 2,
      durationSeconds: 4,
      title: "Morning pour continued",
      objective: "Continue May enjoying morning coffee",
      action: "May takes a slow sip and smiles",
      voiceover: "စိတ်ကို လန်းဆန်းစေတယ်",
      openingFrame: "May lifts the cup halfway",
      finalFrame: "May smiles warmly holding the cup",
      handoff: "CUT",
      transition: "Cut to street",
      flowPrompt: [
        "NO TEXT IN THE IMAGE.",
        "(00:00-00:04) May lifts the cup toward her lips and smiles gently.",
        "Opening frame: May lifts the cup halfway.",
        "Final frame: May smiles warmly holding the cup.",
      ].join("\n"),
    });
    const s3 = makeScene({
      id: "s3",
      sceneNumber: 3,
      durationSeconds: 8,
      title: "Walk outside",
      objective: "Reveal the busy Yangon street outside the window",
      visualDescription: "Exterior street sidewalk with morning traffic",
      shotSize: "Wide shot",
      cameraMovement: "Slow pan right",
      lighting: "Bright outdoor daylight",
      handoff: "CUT",
      transition: "End",
      action: "May walks briskly down the sunlit street",
      openingFrame: "Busy downtown sidewalk with morning traffic",
      finalFrame: "May walks down the sidewalk",
      flowPrompt: [
        "NO TEXT IN THE IMAGE.",
        "(00:00-00:08) Wide tracking shot as May walks briskly down the sunlit downtown sidewalk.",
        "Opening frame: Busy downtown sidewalk with morning traffic.",
        "Final frame: May walks down the sidewalk.",
      ].join("\n"),
    });

    const board = baseBoard([s1, s2, s3]);
    board.referencePlan![1].sceneIds = ["s1", "s2"];
    board.referencePlan!.push({ id: "street", kind: "background", title: "Street", prompt: "Sunny sidewalk", sceneIds: ["s3"] });
    board.bRolls = [
      {
        id: "br1",
        bRollNumber: 1,
        targetSceneNumber: 3,
        category: "atmosphere",
        title: "Morning traffic blur",
        purpose: "Establish outside street",
        durationSeconds: 4,
        shotSize: "Wide",
        cameraMovement: "Static",
        lighting: "Bright daylight",
        mood: "Energetic",
        openingFrame: "Street scene",
        flowPrompt: "NO TEXT IN THE IMAGE. Morning traffic.",
        imagePrompt: "GENERATE ONE FINISHED B-ROLL STILL IMAGE NOW. NO TEXT IN THE IMAGE.",
        sfx: "City hum",
        negativePrompt: "text",
        referenceIds: ["street"],
        referenceAssets: ["Street"],
      },
    ];

    const analysis = analyzeStoryboardSceneMerges(board);
    expect(analysis.mergeCount).toBe(1);
    expect(analysis.originalCount).toBe(3);
    expect(analysis.streamlinedCount).toBe(2);
    expect(analysis.groups[0].sourceSceneNumbers).toEqual([1, 2]);

    const { storyboard: streamlined } = streamlineStoryboardScenes(board);
    expect(streamlined.scenes).toHaveLength(2);
    const merged = streamlined.scenes[0];
    expect(merged.sceneNumber).toBe(1);
    expect(merged.durationSeconds).toBe(8);
    expect(merged.openingFrame).toBe("May reaches for the ceramic cup");
    expect(merged.finalFrame).toBe("May smiles warmly holding the cup");
    expect(merged.voiceover).toContain("မနက်ခင်း ကော်ဖီတစ်ခွက်");
    expect(merged.voiceover).toContain("စိတ်ကို လန်းဆန်းစေတယ်");
    expect(merged.flowPrompt).toContain("(00:00-00:04)");
    expect(merged.flowPrompt).toContain("(00:04-00:08)");
    expect(merged.flowPrompt).toContain("Opening frame: May reaches for the ceramic cup");
    expect(merged.flowPrompt).toContain("Final frame: May smiles warmly holding the cup");

    // Passes deterministic audit checks on the merged scene and board
    expect(auditScene(merged).every((item) => item.ok)).toBe(true);
    expect(auditStoryboard(streamlined, form).every((item) => item.ok)).toBe(true);

    // Remaps referencePlan sceneIds and B-roll targetSceneNumber cleanly
    expect(streamlined.referencePlan!.find((r) => r.id === "cafe")!.sceneIds).toEqual(["s1"]);
    expect(streamlined.scenes[1].sceneNumber).toBe(2);
    expect(streamlined.bRolls![0].targetSceneNumber).toBe(2);
  });

  it("chains 3 consecutive matching Burmese scenes into 1 scene", () => {
    const s1 = makeScene({
      id: "b1",
      sceneNumber: 1,
      durationSeconds: 3,
      title: "ကော်ဖီငှဲ့ခြင်း",
      objective: "မေ ကော်ဖီသောက်ရန် ပြင်ဆင်နေပုံပြရန်",
      shotSize: "အနီးကပ် (Close-up)",
      cameraMovement: "တည်ငြိမ် (Static)",
      lighting: "မနက်ခင်း နေရောင်",
      visualDescription: "သစ်သားစားပွဲပေါ်ရှိ ကော်ဖီခွက်",
    });
    const s2 = makeScene({
      ...s1,
      id: "b2",
      sceneNumber: 2,
      objective: "မေ ကော်ဖီသောက်ရန် ပြင်ဆင်နေပုံ ဆက်ပြရန်",
      shotSize: "Close-up",
      cameraMovement: "Static",
    });
    const s3 = makeScene({
      ...s1,
      id: "b3",
      sceneNumber: 3,
      objective: "မေ ကော်ဖီသောက်ရန် ပြင်ဆင်နေပုံ အဆုံးသတ်",
      shotSize: "Close-up",
      cameraMovement: "Static",
      handoff: "CUT",
    });

    const board = baseBoard([s1, s2, s3]);
    const { storyboard: streamlined, analysis } = streamlineStoryboardScenes(board);
    expect(analysis.mergeCount).toBe(2);
    expect(analysis.groups[0].sourceSceneNumbers).toEqual([1, 2, 3]);
    expect(streamlined.scenes).toHaveLength(1);
    expect(streamlined.scenes[0].durationSeconds).toBe(9);
    expect(streamlined.scenes[0].handoff).toBe("CUT");
  });

  it("does NOT merge scenes with different framing, background, angle, narrative beat, speaker, or locked state", () => {
    // 1. Different framing (Wide vs Close-up)
    const wide = makeScene({ id: "w1", sceneNumber: 1, shotSize: "Wide shot" });
    const close = makeScene({ id: "c2", sceneNumber: 2, shotSize: "Extreme close-up" });
    expect(analyzeStoryboardSceneMerges(baseBoard([wide, close])).mergeCount).toBe(0);

    // 2. Different camera angle (Angle A vs Angle C)
    const angleA = makeScene({ id: "a1", sceneNumber: 1, backgroundAngle: "A" });
    const angleC = makeScene({ id: "a2", sceneNumber: 2, backgroundAngle: "C" });
    expect(analyzeStoryboardSceneMerges(baseBoard([angleA, angleC])).mergeCount).toBe(0);

    // 3. Different narrative beat
    const beat1 = makeScene({ id: "n1", sceneNumber: 1, title: "Morning wait", objective: "Hook: introduce May waiting nervously for news" });
    const beat2 = makeScene({ id: "n2", sceneNumber: 2, title: "Urgent twist", objective: "Climax: reveal the urgent letter arriving on the table" });
    expect(analyzeStoryboardSceneMerges(baseBoard([beat1, beat2])).mergeCount).toBe(0);

    // 4. Different dialogue speaker
    const sp1 = makeScene({ id: "d1", sceneNumber: 1, voiceover: "MAY: Ready?" });
    const sp2 = makeScene({ id: "d2", sceneNumber: 2, voiceover: "LEO: Let's go!" });
    expect(analyzeStoryboardSceneMerges(baseBoard([sp1, sp2])).mergeCount).toBe(0);

    // 5. Locked scene
    const u1 = makeScene({ id: "l1", sceneNumber: 1, locked: false });
    const l2 = makeScene({ id: "l2", sceneNumber: 2, locked: true });
    expect(analyzeStoryboardSceneMerges(baseBoard([u1, l2])).mergeCount).toBe(0);
  });

  it("merges paired englishJson scenes and updates englishSource when form is provided", async () => {
    const { draftSource, translatedBoard } = await import("./draftTranslation");
    const my1 = makeScene({
      id: "m1",
      sceneNumber: 1,
      title: "ကော်ဖီငှဲ့",
      objective: "မေ ကော်ဖီငှဲ့ပြ",
      visualDescription: "နွေးထွေးသော ကော်ဖီဆိုင်",
      openingFrame: "ခွက်စားပွဲပေါ်",
      finalFrame: "ခွက်ကိုမ",
      flowPrompt: "NO TEXT IN THE IMAGE.\n(00:00-00:04) မေကော်ဖီခွက်မ။\nOpening frame: ခွက်စားပွဲပေါ်\nFinal frame: ခွက်ကိုမ",
      voiceover: "မင်္ဂလာမနက်ခင်း",
    });
    const my2 = makeScene({
      ...my1,
      id: "m2",
      sceneNumber: 2,
      title: "ကော်ဖီဆက်ငှဲ့",
      objective: "မေ ကော်ဖီငှဲ့ပြ ဆက်",
      openingFrame: "ခွက်ကိုမ",
      finalFrame: "မေပြုံး",
      handoff: "CUT",
      flowPrompt: "NO TEXT IN THE IMAGE.\n(00:00-00:04) မေပြုံး။\nOpening frame: ခွက်ကိုမ\nFinal frame: မေပြုံး",
    });
    const en1 = makeScene({
      id: "m1",
      sceneNumber: 1,
      title: "Coffee pour",
      objective: "Show May pouring coffee",
      openingFrame: "Cup on table",
      finalFrame: "Cup raised",
      flowPrompt: "NO TEXT IN THE IMAGE.\n(00:00-00:04) May raises cup.\nOpening frame: Cup on table\nFinal frame: Cup raised",
      voiceover: "မင်္ဂလာမနက်ခင်း",
    });
    const en2 = makeScene({
      ...en1,
      id: "m2",
      sceneNumber: 2,
      title: "Coffee sip",
      objective: "Show May pouring coffee continued",
      openingFrame: "Cup raised",
      finalFrame: "May smiles",
      handoff: "CUT",
      flowPrompt: "NO TEXT IN THE IMAGE.\n(00:00-00:04) May smiles softly.\nOpening frame: Cup raised\nFinal frame: May smiles",
    });

    const englishBoard = baseBoard([en1, en2]);
    const myBoard: Storyboard = {
      ...baseBoard([my1, my2]),
      promptLanguage: "my",
    };
    myBoard.englishJson = JSON.stringify(englishBoard);
    myBoard.englishSource = draftSource(myBoard, form);

    const { storyboard: merged, analysis } = streamlineStoryboardScenes(myBoard, { form });
    expect(analysis.mergeCount).toBe(1);
    expect(merged.scenes).toHaveLength(1);
    expect(merged.scenes[0].durationSeconds).toBe(8);

    const mergedEn = translatedBoard(merged, form);
    expect(mergedEn).not.toBeNull();
    expect(mergedEn!.scenes).toHaveLength(1);
    expect(mergedEn!.scenes[0].durationSeconds).toBe(8);
    expect(mergedEn!.scenes[0].flowPrompt).toContain("(00:00-00:04)");
    expect(mergedEn!.scenes[0].flowPrompt).toContain("(00:04-00:08)");
    expect(mergedEn!.scenes[0].voiceover).toBe("မင်္ဂလာမနက်ခင်း");
  });
});
