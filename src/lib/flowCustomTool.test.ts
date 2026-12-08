import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { buildFlowToolBundle, flowCustomToolBuilderPrompt, flowToolBundleJson, promptPackageZip } from "./promptPackage";
import type { Storyboard, VideoForm } from "../types";

const sampleForm: VideoForm = {
  topic: "Morning coffee in Yangon",
  goal: "Tell a cozy visual short",
  platform: "YouTube Shorts",
  targetDuration: 16,
  language: "Burmese",
  audience: "Myanmar viewers",
  visualStyle: "3D animation",
  aspectRatio: "9:16",
  flowModel: "Veo 3.1 Fast",
  generationMode: "First Frame",
  clipDuration: 8,
  audioPolicy: "Natural Burmese dialogue and warm cafe ambience",
  textPolicy: "Clean short Burmese captions in editing",
  referenceNotes: "",
  referenceImages: [],
};

const sampleBoard: Storyboard = {
  projectTitle: "Morning Coffee",
  logline: "May brews coffee before opening her sunlit cafe.",
  visualBible: "Warm Pixar-like 3D textures with golden morning rim light.",
  continuityRules: ["May wears a cream apron over a red shirt."],
  globalNegativePrompt: "watermarks, text overlays, distorted hands",
  productionNotes: ["Keep warm lighting consistent."],
  referencePlan: [
    {
      id: "ref-may",
      kind: "character",
      title: "May",
      prompt: "Young Myanmar woman with short bob hair, cream apron over red shirt",
      sceneIds: ["s1", "s2"],
    },
    {
      id: "ref-cafe",
      kind: "background",
      title: "Sunlit Cafe",
      prompt: "Cozy wooden Yangon cafe interior with espresso counter",
      sceneIds: ["s1", "s2"],
    },
  ],
  scenes: [
    {
      id: "s1",
      sceneNumber: 1,
      title: "Pouring Coffee",
      durationSeconds: 8,
      objective: "Introduce May preparing the first cup.",
      visualDescription: "May pours hot water over fresh grounds at the wooden counter.",
      shotSize: "Medium close-up",
      cameraMovement: "Slow dolly-in",
      lighting: "Warm golden morning rays",
      mood: "Cozy and calm",
      action: "May steadies the kettle and smiles softly.",
      openingFrame: "May stands behind the counter holding a copper kettle.",
      finalFrame: "Steam rises from the ceramic dripper as May lifts her head.",
      handoff: "CONTINUATION",
      backgroundAngle: "A",
      voiceover: 'မေ: "မနက်ခင်းကော်ဖီနံ့လေးက မွှေးနေတာပဲ။"',
      onscreenText: "မနက်ခင်း ကော်ဖီ",
      audioNotes: "Soft kettle pour, distant street birds",
      sfx: "Gentle water pouring into ceramic dripper",
      backgroundMusic: "Soft acoustic guitar",
      flowPrompt: "Medium close-up slow dolly-in as May pours hot water over coffee grounds.",
      negativePrompt: "text, watermark, extra fingers",
      transition: "Continuous match into Scene 2",
      referenceAssets: [],
    },
    {
      id: "s2",
      sceneNumber: 2,
      title: "First Sip",
      durationSeconds: 8,
      objective: "Continue directly from steam rising to May tasting coffee.",
      visualDescription: "May lifts the warm mug and takes a calm sip by the window.",
      shotSize: "Close-up",
      cameraMovement: "Subtle push-in",
      lighting: "Golden window sunlight",
      mood: "Peaceful",
      action: "May raises the cup and closes her eyes happily.",
      openingFrame: "Steam rises from the ceramic dripper as May lifts her head.",
      finalFrame: "May smiles with the warm mug held in both hands.",
      handoff: "CUT",
      backgroundAngle: "B",
      voiceover: 'မေ: "ဒီနေ့လည်း အားအင်အပြည့်ပဲ။"',
      onscreenText: "အားအင်အပြည့်",
      audioNotes: "Warm sigh, soft chime",
      sfx: "Cup clinking softly",
      backgroundMusic: "Warm acoustic guitar swell",
      flowPrompt: "Close-up push-in continuing from rising steam as May sips her coffee.",
      negativePrompt: "text, watermark",
      transition: "Fade out",
      referenceAssets: [],
    },
  ],
};

describe("Google Flow Custom Tool Runner export", () => {
  it("builds a structured v1 JSON bundle with reference codes, CONTINUATION links, and Burmese dialogue", () => {
    const bundle = buildFlowToolBundle(sampleBoard, sampleForm);
    expect(bundle.schema).toBe("myanmar-storyboard-flow-bundle/v1");
    expect(bundle.aspectRatio).toBe("9:16");
    expect(bundle.references).toHaveLength(2);
    expect(bundle.references[0]).toMatchObject({ code: "C01", kind: "character", title: "May", aspectRatio: "16:9", usedInScenes: [1, 2] });
    expect(bundle.references[1]).toMatchObject({ code: "B01", kind: "background", title: "Sunlit Cafe", aspectRatio: "16:9", usedInScenes: [1, 2] });
    expect(bundle.scenes).toHaveLength(2);
    expect(bundle.scenes[0]).toMatchObject({
      sceneNumber: 1,
      referenceCodes: ["C01", "B01"],
      backgroundAngle: "A",
      handoffToNext: "CONTINUATION",
      startFromPreviousSceneNumber: null,
      voiceover: 'မေ: "မနက်ခင်းကော်ဖီနံ့လေးက မွှေးနေတာပဲ။"',
    });
    expect(bundle.scenes[1]).toMatchObject({
      sceneNumber: 2,
      referenceCodes: ["C01", "B01"],
      backgroundAngle: "B",
      handoffToNext: "CUT",
      startFromPreviousSceneNumber: 1,
    });
    const parsed = JSON.parse(flowToolBundleJson(sampleBoard, sampleForm));
    expect(parsed.schema).toBe("myanmar-storyboard-flow-bundle/v1");
    expect(parsed.scenes[0].openingImagePrompt).toContain("May");
    expect(parsed.scenes[0].videoPrompt).toContain("May");
  });

  it("produces a step-by-step Flow Custom Tool builder prompt and packages both files into the ZIP", async () => {
    const prompt = flowCustomToolBuilderPrompt();
    expect(prompt).toContain("Storyboard Runner");
    expect(prompt).toContain("myanmar-storyboard-flow-bundle/v1");
    expect(prompt).toContain("Stage 1 — References");
    expect(prompt).toContain("Stage 2 — Scene Opening Frames");
    expect(prompt).toContain("Stage 3 — Scene Videos");
    expect(prompt).toContain("EN | မြန်မာ");
    expect(prompt).toContain("Never auto-spend credits");

    const zipBlob = await promptPackageZip(sampleBoard, sampleForm);
    const zip = await JSZip.loadAsync(await zipBlob.arrayBuffer());
    const builderFile = await zip.file("FLOW-CUSTOM-TOOL-PROMPT.txt")?.async("string");
    const bundleFile = await zip.file("flow-tool-bundle.json")?.async("string");
    expect(builderFile).toContain("Storyboard Runner");
    expect(bundleFile).toBeTruthy();
    const parsed = JSON.parse(bundleFile!);
    expect(parsed.references).toHaveLength(2);
    expect(parsed.scenes).toHaveLength(2);
  });
});
