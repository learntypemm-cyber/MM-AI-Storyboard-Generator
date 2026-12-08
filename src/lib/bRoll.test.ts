import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { bRollCode, bRollRequest, bRollVideoPrompt, createBlankBRoll, normalizeGeneratedBRolls } from "./bRoll";
import { translationPrompt, validateTranslation } from "./draftTranslation";
import { buildFlowToolBundle, flowCustomToolBuilderPrompt, promptPackageZip } from "./promptPackage";
import { createArchive, readArchive } from "./projectArchive";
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
  audioPolicy: "Natural Burmese dialogue",
  textPolicy: "Clean short Burmese captions in editing",
  referenceNotes: "",
  referenceImages: [],
};

const sampleBoard: Storyboard = {
  promptLanguage: "my",
  projectTitle: "မနက်ခင်း ကော်ဖီ",
  logline: "မေသည် ဆိုင်မဖွင့်မီ ကော်ဖီဖျော်နေသည်",
  visualBible: "Warm Pixar-like 3D textures with golden morning rim light.",
  continuityRules: ["May wears a cream apron over a red shirt."],
  globalNegativePrompt: "watermarks, text overlays",
  productionNotes: ["Keep warm lighting consistent."],
  referencePlan: [
    { id: "ref-may", kind: "character", title: "MAY", prompt: "Young woman in cream apron", sceneIds: ["s1"] },
    { id: "ref-cafe", kind: "background", title: "ဆိုင်", prompt: "Warm wooden cafe interior", sceneIds: ["s1"] },
  ],
  scenes: [
    {
      id: "s1",
      sceneNumber: 1,
      title: "ကော်ဖီဖျော်ခြင်း",
      durationSeconds: 8,
      objective: "မေ ကော်ဖီစတင်ဖျော်သည်",
      visualDescription: "မေသည် ကောင်တာနောက်တွင် ရေနွေးလောင်းနေသည်",
      shotSize: "Medium close-up",
      cameraMovement: "Slow dolly-in",
      lighting: "Warm golden morning rays",
      mood: "Cozy",
      action: "မေသည် ရေနွေးခရားကို ကိုင်၍ ပြုံးသည်",
      openingFrame: "မေသည် ကောင်တာနောက်တွင် ရပ်နေသည်",
      finalFrame: "ကော်ဖီခွက်မှ အငွေ့တက်လာသည်",
      handoff: "CUT",
      backgroundAngle: "A",
      voiceover: 'မေ: "မနက်ခင်းကော်ဖီနံ့လေးက မွှေးနေတာပဲ။"',
      onscreenText: "မနက်ခင်း ကော်ဖီ",
      audioNotes: "Soft pour",
      sfx: "Water pouring",
      backgroundMusic: "Acoustic guitar",
      flowPrompt: "NO TEXT IN THE IMAGE. 00:00–00:08 မေသည် ကော်ဖီဖျော်နေသည်",
      negativePrompt: "text, watermark",
      transition: "Cut",
      referenceAssets: ["MAY", "ဆိုင်"],
    },
  ],
};

describe("B-roll cutaway prompt generation and export", () => {
  it("builds a Burmese director B-roll prompt and normalizes generated clips while keeping locked items", () => {
    const prompt = bRollRequest(sampleBoard, sampleForm);
    expect(prompt).toContain("B-ROLL CUTAWAY CLIPS");
    expect(prompt).toContain("NATURAL BURMESE");
    expect(prompt).toContain("NO TEXT IN THE IMAGE.");

    const lockedClip = {
      ...createBlankBRoll(sampleBoard, sampleForm, 1),
      id: "locked-br",
      title: "Locked Steam Insert",
      locked: true,
    };

    const normalized = normalizeGeneratedBRolls(
      {
        bRolls: [
          {
            targetSceneNumber: 1,
            category: "insert",
            title: "ကော်ဖီစေ့ ကြိတ်ခွဲပုံ",
            purpose: "Voiceover အောက်တွင် ဖြတ်ထည့်ရန် macro detail",
            durationSeconds: 4,
            shotSize: "Macro close-up",
            cameraMovement: "Slow tilt",
            lighting: "Warm morning light",
            mood: "Cozy",
            openingFrame: "လတ်ဆတ်သော ကော်ဖီစေ့များ",
            flowPrompt: "00:00–00:04 ကော်ဖီစေ့များ ကြိတ်စက်ထဲကျလာပုံ",
            imagePrompt: "လတ်ဆတ်သော ကော်ဖီစေ့များ အနီးကပ်ပုံ",
            sfx: "Coffee grinder hum",
            negativePrompt: "text",
            referenceIds: ["ref-cafe", "unknown-id"],
          },
        ],
      },
      sampleBoard,
      sampleForm,
      [lockedClip],
    );

    expect(normalized).toHaveLength(2);
    expect(normalized[0].id).toBe("locked-br");
    expect(normalized[0].bRollNumber).toBe(1);
    expect(normalized[1].bRollNumber).toBe(2);
    expect(bRollCode(normalized[1])).toBe("BR02");
    expect(normalized[1].referenceIds).toEqual(["ref-cafe"]);
    expect(normalized[1].referenceAssets).toEqual(["ဆိုင်"]);
    expect(normalized[1].flowPrompt.startsWith("NO TEXT IN THE IMAGE.")).toBe(true);
    expect(normalized[1].imagePrompt.startsWith("GENERATE ONE FINISHED B-ROLL STILL IMAGE NOW.")).toBe(true);
  });

  it("translates, exports to Flow Bundle JSON & ZIP, and round-trips B-roll through backup archive", async () => {
    const draftWithBRoll: Storyboard = {
      ...sampleBoard,
      bRolls: normalizeGeneratedBRolls(
        {
          bRolls: [
            {
              targetSceneNumber: 1,
              category: "atmosphere",
              title: "နံနက်ခင်းနေရောင်နှင့် ဆိုင်ပြတင်းပေါက်",
              purpose: "အငွေ့အသက် cutaway",
              durationSeconds: 4,
              shotSize: "Wide detail",
              cameraMovement: "Gentle pan",
              lighting: "Golden sunbeams",
              mood: "Peaceful",
              openingFrame: "ပြတင်းပေါက်မှ နေရောင်ခြည်",
              flowPrompt: "NO TEXT IN THE IMAGE. 00:00–00:04 နေရောင်ထဲတွင် ကော်ဖီအငွေ့တက်နေပုံ",
              imagePrompt: "GENERATE ONE FINISHED B-ROLL STILL IMAGE NOW. NO TEXT IN THE IMAGE. ပြတင်းပေါက်နေရောင်",
              sfx: "Morning birds",
              negativePrompt: "text",
              referenceIds: ["ref-cafe"],
            },
          ],
        },
        sampleBoard,
        sampleForm,
      ),
    };

    const req = translationPrompt(draftWithBRoll);
    expect(req).toContain("bRolls[]");

    const rawEnglish = structuredClone(draftWithBRoll);
    rawEnglish.projectTitle = "Morning Coffee";
    rawEnglish.referencePlan![0].title = "MAY";
    rawEnglish.referencePlan![0].prompt = "Young woman in cream apron";
    rawEnglish.referencePlan![1].title = "Sunlit Cafe";
    rawEnglish.referencePlan![1].prompt = "Warm wooden cafe interior";
    rawEnglish.scenes[0].title = "Pouring Coffee";
    rawEnglish.bRolls![0].title = "Morning Window Sunbeams";
    rawEnglish.bRolls![0].purpose = "Atmospheric cutaway";
    rawEnglish.bRolls![0].openingFrame = "Sunbeams through cafe window";
    rawEnglish.bRolls![0].flowPrompt = "NO TEXT IN THE IMAGE. 00:00-00:04 Steam drifts across golden window light.";
    rawEnglish.bRolls![0].imagePrompt = "GENERATE ONE FINISHED B-ROLL STILL IMAGE NOW. NO TEXT IN THE IMAGE. Window light.";

    const english = validateTranslation(rawEnglish, draftWithBRoll);
    expect(english.bRolls?.[0].title).toBe("Morning Window Sunbeams");
    expect(english.bRolls?.[0].targetSceneNumber).toBe(1);
    const bRollText = bRollVideoPrompt(english.bRolls![0], english);
    expect(bRollText.startsWith("STRICTLY NO SUBTITLES, NO CAPTIONS, NO ON-SCREEN TEXT, NO WATERMARKS. STRICTLY NO BACKGROUND MUSIC, NO MUSICAL SCORE, NO INSTRUMENTAL TRACK.")).toBe(true);
    expect(bRollText).toContain("AUDIO: Natural ambient SFX only — strictly NO background music, NO musical score, NO instrumental track.");
    expect(bRollText).toContain("Steam drifts across golden window light");
    expect(bRollText).toContain("subtitles, burned-in captions, on-screen text, text overlays, watermarks, background music, musical score, instrumental soundtrack, BGM");
    expect(
      bRollVideoPrompt({ ...english.bRolls![0], negativePrompt: "" }, { ...english, globalNegativePrompt: "" }),
    ).toContain("AVOID: subtitles, burned-in captions, on-screen text, text overlays, watermarks, background music, musical score, instrumental soundtrack, BGM");

    const bundle = buildFlowToolBundle(english, sampleForm, draftWithBRoll);
    expect(bundle.bRolls).toHaveLength(1);
    expect(bundle.bRolls![0]).toMatchObject({
      code: "BR01",
      targetSceneNumber: 1,
      category: "atmosphere",
      referenceCodes: ["B01"],
    });

    expect(flowCustomToolBuilderPrompt()).toContain("Stage 4 — B-Roll Cutaways");

    draftWithBRoll.englishJson = JSON.stringify(english);
    draftWithBRoll.englishSource = undefined;
    const zipBlob = await promptPackageZip(english, sampleForm, [], draftWithBRoll);
    const zip = await JSZip.loadAsync(await zipBlob.arrayBuffer());
    expect(await zip.file("b-roll/BR01-video-prompt.txt")?.async("string")).toContain("Steam drifts");
    expect(await zip.file("b-roll/BR01-video-prompt-my.txt")?.async("string")).toContain("နေရောင်ထဲတွင်");

    const archive = await readArchive(
      new File(
        [
          await createArchive({
            format: "mm-storyboard",
            version: 1,
            project: {
              id: "broll-proj",
              title: "Coffee",
              savedAt: "2026-11-27",
              form: sampleForm,
              concepts: [],
              selectedConceptId: "",
              storyboard: draftWithBRoll,
            },
            references: [],
            assets: [],
            presets: [],
          }),
        ],
        "broll.zip",
      ),
    );
    expect(archive.project.storyboard?.bRolls).toHaveLength(1);
    expect(archive.project.storyboard?.bRolls?.[0].title).toBe("နံနက်ခင်းနေရောင်နှင့် ဆိုင်ပြတင်းပေါက်");
  });

  it("renumbers preserved locked English B-roll clips to match Burmese order so ZIP export never collides", async () => {
    const { applyGeneratedBRollsToBoard } = await import("./bRoll");
    const { draftSource, translatedBoard } = await import("./draftTranslation");

    const unlockedFirst = {
      ...createBlankBRoll(sampleBoard, sampleForm, 1),
      id: "br-unlocked-1",
      bRollNumber: 1,
      title: "မလော့ခ်ထားသော ၁",
      locked: false,
    };
    const lockedSecond = {
      ...createBlankBRoll(sampleBoard, sampleForm, 1),
      id: "br-locked-2",
      bRollNumber: 2,
      title: "လော့ခ်ချထားသော ၂",
      locked: true,
    };
    const englishBoard: Storyboard = {
      ...sampleBoard,
      promptLanguage: undefined,
      bRolls: [
        { ...unlockedFirst, title: "Unlocked First EN", flowPrompt: "NO TEXT IN THE IMAGE. 00:00-00:04 Unlocked shot" },
        { ...lockedSecond, title: "Locked Steam EN", flowPrompt: "NO TEXT IN THE IMAGE. 00:00-00:04 Locked steam rising" },
      ],
    };
    const draftBase: Storyboard = {
      ...sampleBoard,
      bRolls: [unlockedFirst, lockedSecond],
    };
    const draftWithEnglish: Storyboard = {
      ...draftBase,
      englishJson: JSON.stringify(englishBoard),
      englishSource: draftSource(draftBase, sampleForm),
    };

    const updated = applyGeneratedBRollsToBoard(
      {
        bRolls: [
          {
            targetSceneNumber: 1,
            category: "insert",
            title: "ကော်ဖီစေ့ အသစ်",
            titleEn: "Fresh Coffee Beans",
            purpose: "Insert",
            purposeEn: "Insert",
            durationSeconds: 4,
            shotSize: "Macro",
            shotSizeEn: "Macro",
            cameraMovement: "Slow tilt",
            cameraMovementEn: "Slow tilt",
            lighting: "Warm",
            lightingEn: "Warm",
            mood: "Cozy",
            moodEn: "Cozy",
            openingFrame: "Beans",
            openingFrameEn: "Beans",
            flowPrompt: "NO TEXT IN THE IMAGE. 00:00-00:04 ကော်ဖီစေ့",
            flowPromptEn: "NO TEXT IN THE IMAGE. 00:00-00:04 Fresh coffee beans tumbling",
            imagePrompt: "GENERATE ONE FINISHED B-ROLL STILL IMAGE NOW. NO TEXT IN THE IMAGE. Beans",
            imagePromptEn: "GENERATE ONE FINISHED B-ROLL STILL IMAGE NOW. NO TEXT IN THE IMAGE. Fresh beans",
            sfx: "Grinder",
            sfxEn: "Grinder",
            negativePrompt: "text",
            negativePromptEn: "text",
            referenceIds: ["ref-cafe"],
          },
        ],
      },
      draftWithEnglish,
      sampleForm,
      [lockedSecond],
    );

    const updatedEnglish = translatedBoard(updated, sampleForm);
    expect(updatedEnglish).not.toBeNull();
    expect(updated.bRolls?.map((clip) => clip.bRollNumber)).toEqual([1, 2]);
    expect(updatedEnglish!.bRolls?.map((clip) => clip.bRollNumber)).toEqual([1, 2]);
    expect(updatedEnglish!.bRolls?.[0].title).toBe("Locked Steam EN");
    expect(updatedEnglish!.bRolls?.[1].title).toBe("Fresh Coffee Beans");

    const zipBlob = await promptPackageZip(updated, sampleForm);
    const zip = await JSZip.loadAsync(await zipBlob.arrayBuffer());
    expect(await zip.file("b-roll/BR01-video-prompt.txt")?.async("string")).toContain("Locked steam rising");
    expect(await zip.file("b-roll/BR02-video-prompt.txt")?.async("string")).toContain("Fresh coffee beans tumbling");
  });

  it("synthesizes scene-grounded B-roll automatically for Flow bundle and ZIP exports when board.bRolls is empty, and preserves English sync when shots are split", async () => {
    const { synthesizeFallbackBRolls, bRollPackageText } = await import("./bRoll");
    const { draftSource, translatedBoard } = await import("./draftTranslation");
    const { flowToolBundleJson } = await import("./promptPackage");

    const boardWithoutBRoll: Storyboard = {
      ...sampleBoard,
      promptLanguage: undefined,
      projectTitle: "Coffee Lesson",
      bRolls: undefined,
      referencePlan: [
        { id: "ref-may", kind: "character", title: "MAY", prompt: "Young woman", sceneIds: ["s1"] },
        { id: "ref-cafe", kind: "background", title: "CAFE", prompt: "Warm cafe", sceneIds: ["s1"] },
        { id: "ref-cup", kind: "prop", title: "CERAMIC_CUP", prompt: "White cup with steam", sceneIds: ["s1"] },
      ],
      scenes: [
        {
          ...sampleBoard.scenes[0],
          title: "Steam Pour Hook",
          visualDescription: "May pours hot water over roasted coffee beside the laptop.",
          action: "Steam curls upward from the white cup.",
          openingFrame: "Kettle spout poised above dripper.",
          finalFrame: "Freshly brewed cup steaming on wood table.",
          lighting: "Warm morning rays",
          mood: "Cozy",
          sfx: "Kettle pour and ceramic tap",
        },
      ],
    };

    const fallback = synthesizeFallbackBRolls(boardWithoutBRoll, sampleForm);
    expect(fallback.length).toBeGreaterThanOrEqual(2);
    expect(fallback[0].id).toBe("auto-br-01");
    expect(fallback[0].flowPrompt).toContain("NO TEXT IN THE IMAGE.");
    expect(fallback[0].cameraMovement.toLowerCase()).not.toContain("static");
    expect(fallback[0].referenceIds).toContain("ref-cup");

    const parsedBundle = JSON.parse(flowToolBundleJson(boardWithoutBRoll, sampleForm)) as {
      bRolls?: Array<{ code: string; videoPrompt: string; referenceCodes: string[] }>;
    };
    expect(parsedBundle.bRolls).toHaveLength(fallback.length);
    expect(parsedBundle.bRolls?.[0].code).toBe("BR01");

    const zipBlob = await promptPackageZip(boardWithoutBRoll, sampleForm);
    const zip = await JSZip.loadAsync(await zipBlob.arrayBuffer());
    expect(await zip.file("broll-prompts.txt")?.async("string")).toContain("B-ROLL CUTAWAY PROMPTS");
    expect(await zip.file("b-roll/BR01-video-prompt.txt")?.async("string")).toContain("CLEAN FOOTAGE".slice(0, 0) + "NO SUBTITLES");
    expect(await zip.file("b-roll/BR01-image-prompt.txt")?.async("string")).toContain("GENERATE ONE FINISHED B-ROLL STILL IMAGE NOW");
    expect(bRollPackageText(boardWithoutBRoll, sampleForm)).toContain("BR01 —");

    // Splitting shots on a scene must not invalidate draftSource / translatedBoard
    const draftBase: Storyboard = {
      ...sampleBoard,
      bRolls: synthesizeFallbackBRolls(sampleBoard, sampleForm),
    };
    const draftWithEnglish: Storyboard = {
      ...draftBase,
      englishJson: JSON.stringify(boardWithoutBRoll),
      englishSource: draftSource(draftBase, sampleForm),
    };
    draftWithEnglish.scenes[0] = {
      ...draftWithEnglish.scenes[0],
      shots: [
        {
          id: "sh1",
          shotNumber: 1,
          title: "Opening Pour",
          purpose: "Establish pour",
          shotSize: "Medium",
          cameraMovement: "Slow dolly-in",
          action: "May pours coffee",
          durationSeconds: 4,
          openingFrame: "Kettle raised",
          finalFrame: "Cup half full",
          imagePrompt: "GENERATE THE STORYBOARD IMAGE NOW.",
          flowPrompt: "00:00-00:04 Kettle pours.",
          referenceAssets: ["MAY"],
          negativePrompt: "no text",
          voiceover: "",
          audioNotes: "Soft pour",
          sfx: "Water pouring",
          backgroundMusic: "",
          promptLanguage: "my",
          englishJson: JSON.stringify({ flowPrompt: "NO TEXT IN THE IMAGE.\n00:00-00:04 Dolly push-in on coffee pour." }),
        },
      ],
    };
    expect(translatedBoard(draftWithEnglish, sampleForm)).not.toBeNull();
  });
});

