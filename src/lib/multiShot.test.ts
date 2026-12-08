import { describe, expect, it } from "vitest";
import type { ImageAsset, Scene, ShotBreakdown, Storyboard, VideoForm } from "../types";
import { shotBreakdownOutputSchema, shotBreakdownRequest, shotImagePromptText, shotPackageText, shotPromptText, validateShotPrompt } from "./multiShot";
import { shotSourceSnapshot, shotNeedsReview, shotReferences, shotTranslationSource, validateShotTranslation, translatedShot } from "./multiShot";
import { flowCompatibilityWarning } from "./flowProduction";
import { storyboardSchema } from "./projectArchive";

const form: VideoForm = {
  topic: "A coffee shop story", goal: "Tell a warm story", platform: "YouTube Shorts",
  targetDuration: 16, language: "Burmese", audience: "Myanmar viewers",
  visualStyle: "Cinematic live action", aspectRatio: "9:16", flowModel: "Veo 3.1 Fast",
  generationMode: "First Frame", clipDuration: 8, audioPolicy: "Soft cafe ambience",
  textPolicy: "No visible text", referenceNotes: "", referenceImages: [],
};

const scene: Scene = {
  id: "scene-1", sceneNumber: 1, title: "Morning coffee", durationSeconds: 8,
  objective: "Introduce the character and coffee", visualDescription: "A quiet cafe beside a window",
  shotSize: "Medium close-up", cameraMovement: "Slow push-in", lighting: "Warm morning light", mood: "Calm",
  action: "A woman reaches for her cup", flowPrompt: "NO TEXT IN THE IMAGE. Show the woman reaching for a cup.",
  voiceover: "", onscreenText: "", audioNotes: "Soft cafe ambience", transition: "Cut",
  referenceAssets: ["Cafe"], negativePrompt: "No extra fingers", openingFrame: "Cup on a wooden table",
  finalFrame: "The woman holds the cup", handoff: "CUT",
};
const board: Storyboard = {
  projectTitle: "Coffee", logline: "A quiet morning moment", visualBible: "Warm natural cinematic realism",
  continuityRules: ["Keep the same wardrobe and cup"], globalNegativePrompt: "No text or watermarks",
  productionNotes: [], scenes: [scene],
  referencePlan: [{ id: "bg1", kind: "background", title: "Cafe", prompt: "A small cafe with a large window", sceneIds: ["scene-1"] }],
};
const longFlowPrompt = [
  "NO TEXT IN THE IMAGE.",
  "(00:00-00:03) [Camera shot] Medium close-up at the wooden table. [Action] The woman reaches toward the ceramic cup with her hand fully visible.",
  "(00:03-00:08) [Camera shot] Maintain the same continuous medium close-up and framing. [Action] She lifts the cup carefully and pauses at chest height.",
  "Opening frame: a ceramic cup rests near the edge of a wooden cafe table in warm morning light.",
  "A young woman with a cream cardigan reaches slowly toward the cup, her face calm and focused.",
  "Medium close-up composition with a gentle camera push-in, keeping the cup and her hand fully visible.",
  "Preserve realistic fingers, consistent wardrobe, natural body mechanics and stable object shape.",
  "The background remains a quiet cafe with a large window and soft daylight.",
  "Final frame: she holds the cup steadily at chest height and pauses, ready to take a sip.",
  "Audio direction: quiet room tone and gentle ceramic contact; no speech is added.",
].join(" ");

const shot: ShotBreakdown = {
  id: "shot-1", shotNumber: 1, title: "Hand reaches for cup", purpose: "Establish the coffee ritual",
  shotSize: "Medium close-up", cameraMovement: "Gentle push-in", action: "She reaches for the cup",
  durationSeconds: 8, openingFrame: "Cup rests on the table", finalFrame: "She holds the cup",
  imagePrompt: "GENERATE THE STORYBOARD IMAGE NOW. Create exactly one opening still. NO TEXT IN THE IMAGE. Show the cup and woman's hand.",
  flowPrompt: longFlowPrompt, referenceAssets: ["Cafe"], negativePrompt: "No extra fingers",
  voiceover: "", audioNotes: "Quiet cafe ambience", sfx: "Soft ceramic contact", backgroundMusic: "Quiet piano",
};

describe("multi-shot breakdown", () => {
  it("allows a single shot and prepares Burmese drafts before translation", () => {
    const burmeseBoard: Storyboard = { ...board, promptLanguage: "my" };
    expect(shotBreakdownOutputSchema.parse({ shots: [shot] }).shots).toHaveLength(1);
    expect(shotBreakdownRequest(scene, burmeseBoard, form, [], 1)).toContain("into 1 distinct");
    expect(shotBreakdownRequest(scene, burmeseBoard, form)).toContain("IN BURMESE IN FULL");
  });

  it("tracks source changes but ignores review notes and unrelated references", () => {
    const tracked = { ...shot, sourceSnapshot: shotSourceSnapshot(shot, scene, board, form) };
    expect(shotNeedsReview(tracked, scene, board, form)).toBe(false);
    expect(shotNeedsReview(tracked, { ...scene, reviewNotes: "Keep", locked: true }, board, form)).toBe(false);
    expect(shotNeedsReview(tracked, { ...scene, action: "Put the cup down" }, board, form)).toBe(true);
    expect(shotNeedsReview(tracked, scene, { ...board, referencePlan: board.referencePlan!.map(ref => ({ ...ref, prompt: "A dark cafe" })) }, form)).toBe(true);
    expect(shotNeedsReview(tracked, scene, { ...board, referencePlan: [...board.referencePlan!, { id: "elsewhere", kind: "background", title: "Beach", prompt: "Beach", sceneIds: ["scene-2"] }] }, form)).toBe(false);
    expect(shotNeedsReview(tracked, scene, board, { ...form, audioPolicy: "No speech" })).toBe(true);
    expect(shotNeedsReview(shot, scene, board, form)).toBe(true);
  });

  it("flags replacement images with unchanged IDs and resolves only shot references", () => {
    const asset: ImageAsset = { id: "bg1", kind: "background", title: "Cafe", prompt: "Cafe", data: "AAAA", mimeType: "image/png", createdAt: "today", useAsReference: false };
    const tracked = { ...shot, sourceSnapshot: shotSourceSnapshot(shot, scene, board, form, [asset]) };
    expect(shotNeedsReview(tracked, scene, board, form, [{ ...asset, data: "BBBB" }])).toBe(true);
    expect(shotReferences({ ...shot, referenceAssets: [] }, scene, board, [asset])).toEqual([]);
  });

  it("rejects timing gaps despite valid first and last timecodes", () => {
    expect(validateShotPrompt({ ...shot, flowPrompt: longFlowPrompt.replace("00:03-00:08", "00:04-00:08") }, form, board, scene).some(issue => issue.includes("gap, overlap"))).toBe(true);
  });

  it("keeps Burmese and invalidates English after creative edits", () => {
    const draft: ShotBreakdown = { ...shot, promptLanguage: "my", action: "ခွက်ယူသည်" };
    const translated = validateShotTranslation(shot, draft);
    expect(translated.action).toBe(draft.action);
    expect(translatedShot(translated)?.action).toBe(shot.action);
    expect(translatedShot({ ...translated, action: "ခွက်ချသည်" })).toBeNull();
    expect(shotTranslationSource({ ...draft, imageApproved: true })).toBe(shotTranslationSource(draft));
    expect(() => validateShotTranslation({ ...shot, voiceover: "Invented speech" }, draft)).toThrow();
    expect(translatedShot({ ...translated, englishJson: "not JSON" })).toBeNull();
  });

  it("preserves snapshots and bilingual drafts through save schema and exports", () => {
    const draft = validateShotTranslation(shot, { ...shot, promptLanguage: "my", sourceSnapshot: shotSourceSnapshot(shot, scene, board, form) });
    const saved = storyboardSchema.parse({ ...board, scenes: [{ ...scene, shots: [draft] }] });
    expect(saved.scenes[0].shots?.[0]).toEqual(draft);
    expect(shotPackageText(saved, form)).toContain("Prompt language: ENGLISH");
    expect(shotPackageText(saved, form)).toContain("does not upload or bind an image");
  });
  it("requires an image prompt and a self-contained video prompt for each generated shot", () => {
    const parsed = shotBreakdownOutputSchema.parse({ shots: [{ ...shot }, { ...shot, shotNumber: 2 }] });
    expect(parsed.shots[0].imagePrompt).toContain("GENERATE THE STORYBOARD IMAGE NOW.");
    expect(() => shotBreakdownOutputSchema.parse({ shots: [{ ...shot, imagePrompt: "" }, { ...shot, shotNumber: 2 }] })).toThrow();
  });

  it("asks for a small, chronological shot list without changing the source scene", () => {
    const request = shotBreakdownRequest(scene, board, form);
    expect(request).toContain("1 to 4 distinct, chronological");
    expect(request).toContain("GENERATE THE STORYBOARD IMAGE NOW.");
    expect(request).toContain('"sceneNumber":' + scene.sceneNumber);
    expect(request).toContain('"clipDurationSeconds":8');
    const linkedAsset: ImageAsset = { id: "bg1", kind: "background", title: "Cafe", prompt: "A small cafe", mimeType: "image/png", data: "aGVsbG8=", createdAt: "2026-10-23", useAsReference: false, projectId: "coffee" };
    expect(shotBreakdownRequest(scene, board, form, [linkedAsset])).toContain('"handle":"@Cafebg1"');
  });

  it("enforces strict no-onscreen-text, no-background-music, and continuity rules in the shot request", () => {
    const request = shotBreakdownRequest(scene, board, form);
    expect(request).toContain("Start flowPrompt with exactly 'NO TEXT IN THE IMAGE.'.");
    expect(request).toContain("NEVER include captions, subtitles, or on-screen text anywhere");
    expect(request).toContain("NEVER include background music, musical scores, or instrumental tracks");
    expect(request).toContain("each later shot's opening state must plausibly follow the preceding shot's final state");
    expect(shotPromptText(shot, scene, board, form)).toContain("Background music: None (strictly no background music, musical score, or instrumental track)");
  });

  it("builds a one-frame still prompt from the approved scene references", () => {
    const generated = shotImagePromptText({ ...shot, imagePrompt: "" }, scene, board, form);
    expect(generated.startsWith("GENERATE THE STORYBOARD IMAGE NOW.")).toBe(true);
    expect(generated).toContain("Create exactly ONE finished still image");
    expect(generated).toContain("NO TEXT IN THE IMAGE.");
    expect(generated).toContain("Cafe: A small cafe with a large window");
    expect(generated).toContain("9:16");
  });

  it("passes a shot with complete, contiguous timing and frame directions", () => {
    expect(validateShotPrompt(shot, form, board, scene)).toEqual([]);
  });

  it("flags vague or incomplete prompts and warns about unsupported duration mismatch", () => {
    const issues = validateShotPrompt({ ...shot, flowPrompt: "NO TEXT IN THE IMAGE. Same as the previous shot." }, form, board, scene);
    expect(issues.some((issue) => issue.includes("short"))).toBe(true);
    expect(issues.some((issue) => issue.includes("previous-shot"))).toBe(true);
    expect(issues.some((issue) => issue.includes("Opening-frame"))).toBe(true);
    expect(issues.some((issue) => issue.includes("Final-frame"))).toBe(true);
    expect(validateShotPrompt({ ...shot, durationSeconds: 6 }, form, board, scene).some((issue) => issue.includes("Duration differs"))).toBe(true);
  });

  it("exports both still and video prompt sections for each shot", () => {
    const withShots: Storyboard = { ...board, scenes: [{ ...scene, shots: [shot] }] };
    const packaged = shotPackageText(withShots, form);
    expect(packaged).toContain("OPENING STILL PROMPT");
    expect(packaged).toContain("GENERATE THE STORYBOARD IMAGE NOW.");
    expect(packaged).toContain("GOOGLE FLOW VIDEO PROMPT");
    expect(packaged).toContain("NO TEXT IN THE IMAGE.");
    expect(packaged).toContain("NOT APPROVED - review the opening still in Google Flow before using the video prompt.");
  });

  it("normalizes non-my promptLanguage values to undefined while preserving my", () => {
    const parsed = storyboardSchema.parse({
      ...board,
      promptLanguage: "en",
      scenes: [{ ...scene, shots: [{ ...shot, promptLanguage: "English" }, { ...shot, id: "shot-2", shotNumber: 2, promptLanguage: null }, { ...shot, id: "shot-3", shotNumber: 3, promptLanguage: "my" }] }],
    });
    expect(parsed.promptLanguage).toBeUndefined();
    expect(parsed.scenes[0].shots?.[0].promptLanguage).toBeUndefined();
    expect(parsed.scenes[0].shots?.[1].promptLanguage).toBeUndefined();
    expect(parsed.scenes[0].shots?.[2].promptLanguage).toBe("my");
  });

  it("applies the same Flow model duration rules across brief warnings and shot validation", () => {
    const quality6s = { ...form, flowModel: "Veo 3.1 Quality" as const, clipDuration: 6 };
    const warning = flowCompatibilityWarning(quality6s);
    expect(warning).toContain("Veo 3.1 Quality");
    expect(warning).toContain("8 second");
    expect(validateShotPrompt({ ...shot, durationSeconds: 6 }, quality6s, board, scene)).toContain(warning);
    expect(flowCompatibilityWarning({ ...quality6s, clipDuration: 8 })).toBeNull();
  });

  it("flags shots for review when adjacent scenes change and injects incoming continuity into fallback still prompts", () => {
    const prevScene: Scene = { ...scene, id: "scene-0", sceneNumber: 1, title: "Arrive", finalFrame: "Woman sets keys on table", handoff: "CONTINUATION" };
    const currScene: Scene = { ...scene, id: "scene-1", sceneNumber: 2, shots: [shot, { ...shot, id: "shot-2", shotNumber: 2, imagePrompt: "" }] };
    const nextScene: Scene = { ...scene, id: "scene-2", sceneNumber: 3, title: "Leave", openingFrame: "Woman stands up", handoff: "CUT" };
    const chainedBoard: Storyboard = { ...board, scenes: [prevScene, currScene, nextScene] };

    const tracked = { ...shot, sourceSnapshot: shotSourceSnapshot(shot, currScene, chainedBoard, form) };
    expect(shotNeedsReview(tracked, currScene, chainedBoard, form)).toBe(false);

    // Changing previous scene's final frame invalidates shot snapshot
    const prevChangedBoard: Storyboard = { ...chainedBoard, scenes: [{ ...prevScene, finalFrame: "Woman holds keys in her left hand" }, currScene, nextScene] };
    expect(shotNeedsReview(tracked, currScene, prevChangedBoard, form)).toBe(true);

    // Changing next scene's opening frame also invalidates shot snapshot
    const nextChangedBoard: Storyboard = { ...chainedBoard, scenes: [prevScene, currScene, { ...nextScene, openingFrame: "Woman waves goodbye" }] };
    expect(shotNeedsReview(tracked, currScene, nextChangedBoard, form)).toBe(true);

    // Fallback still prompt for Shot 1 pulls incoming scene continuity; Shot 2 pulls Shot 1's final frame
    const shot1Still = shotImagePromptText({ ...shot, imagePrompt: "" }, currScene, chainedBoard, form);
    expect(shot1Still).toContain("Woman sets keys on table");
    const shot2Still = shotImagePromptText({ ...shot, id: "shot-2", shotNumber: 2, imagePrompt: "" }, currScene, chainedBoard, form);
    expect(shot2Still).toContain("Continuity from Shot 1 final state: She holds the cup");
  });

  it("populates bilingual English shot snapshots directly from single-call breakdown output", async () => {
    const { buildShotsFromGeneratedOutput } = await import("./multiShot");
    const parsed = shotBreakdownOutputSchema.parse({
      shots: [{
        shotNumber: 1,
        title: "မေကော်ဖီယူခြင်း",
        titleEn: "May reaches for coffee",
        purpose: "မနက်ခင်းအစကိုပြရန်",
        purposeEn: "Establish morning coffee beat",
        shotSize: "အနီးကပ်",
        shotSizeEn: "Medium close-up",
        cameraMovement: "တည်ငြိမ်",
        cameraMovementEn: "Gentle push-in",
        action: "မေခွက်ကိုလှမ်းယူသည်",
        actionEn: "May reaches toward the cup",
        durationSeconds: 8,
        openingFrame: "စားပွဲပေါ်ကခွက်",
        openingFrameEn: "Cup rests on wooden table",
        finalFrame: "ခွက်ကိုကိုင်ထားပုံ",
        finalFrameEn: "May holds cup steadily",
        imagePrompt: "GENERATE THE STORYBOARD IMAGE NOW. NO TEXT IN THE IMAGE. စားပွဲပေါ်ကခွက်",
        imagePromptEn: "GENERATE THE STORYBOARD IMAGE NOW. NO TEXT IN THE IMAGE. Cup on wooden table in Cafe.",
        flowPrompt: "NO TEXT IN THE IMAGE. (00:00-00:08) Cafe မှာ မေခွက်ကိုလှမ်းယူသည်။",
        flowPromptEn: longFlowPrompt.replace("quiet cafe", "Cafe"),
        referenceAssets: ["Cafe"],
        negativePrompt: "စာသားမပါစေရ",
        negativePromptEn: "No extra fingers or text",
        voiceover: "မင်္ဂလာမနက်ခင်း",
        audioNotes: "တိတ်ဆိတ်သောဆိုင်အသံ",
        audioNotesEn: "Quiet cafe ambience",
        sfx: "ခွက်သံ",
        sfxEn: "Soft ceramic contact",
        backgroundMusic: "တေးဂီတနူးညံ့",
        backgroundMusicEn: "Quiet acoustic guitar",
      }],
    });
    const burmeseBoard: Storyboard = { ...board, promptLanguage: "my" };
    const built = buildShotsFromGeneratedOutput(parsed.shots, scene, burmeseBoard, form, []);
    expect(built).toHaveLength(1);
    expect(built[0].promptLanguage).toBe("my");
    expect(built[0].flowPrompt).toContain("မေခွက်ကိုလှမ်းယူသည်");
    const en = translatedShot(built[0]);
    expect(en).not.toBeNull();
    expect(en!.title).toBe("May reaches for coffee");
    expect(en!.flowPrompt).toBe(longFlowPrompt.replace("quiet cafe", "Cafe"));
    expect(en!.voiceover).toBe("မင်္ဂလာမနက်ခင်း");

    // Editing Burmese draft invalidates the pre-populated English snapshot.
    expect(translatedShot({ ...built[0], action: "မေခွက်ကိုပြန်ချသည်" })).toBeNull();
  });

  it("generates direct English shots without Burmese draft mode when board.promptLanguage is undefined", async () => {
    const { buildShotsFromGeneratedOutput } = await import("./multiShot");
    const englishBoard: Storyboard = { ...board, promptLanguage: undefined };
    const req = shotBreakdownRequest(scene, englishBoard, { ...form, promptMode: "english" }, []);
    expect(req).toContain("ENGLISH ready for Google Flow");
    expect(req).not.toContain("IN BURMESE IN FULL");

    const parsed = shotBreakdownOutputSchema.parse({
      shots: [{
        shotNumber: 1,
        title: "May lifts the coffee cup",
        purpose: "Establish morning coffee beat",
        shotSize: "Medium close-up",
        cameraMovement: "Gentle push-in",
        action: "May reaches toward the ceramic cup",
        durationSeconds: 8,
        openingFrame: "Ceramic cup rests on warm wooden table",
        finalFrame: "May raises cup smoothly toward lips",
        imagePrompt: "GENERATE THE STORYBOARD IMAGE NOW. NO TEXT IN THE IMAGE. Cup on wooden table in Cafe.",
        flowPrompt: longFlowPrompt.replace("quiet cafe", "Cafe"),
        referenceAssets: ["Cafe"],
        negativePrompt: "No extra fingers or text",
        voiceover: "မင်္ဂလာမနက်ခင်း",
        audioNotes: "Quiet cafe ambience",
        sfx: "Soft ceramic contact",
        backgroundMusic: "Quiet acoustic guitar",
      }],
    });
    const built = buildShotsFromGeneratedOutput(parsed.shots, scene, englishBoard, { ...form, promptMode: "english" }, []);
    expect(built).toHaveLength(1);
    expect(built[0].promptLanguage).toBeUndefined();
    expect(built[0].title).toBe("May lifts the coffee cup");
    expect(built[0].voiceover).toBe("မင်္ဂလာမနက်ခင်း");
    expect(shotPromptText(built[0], scene, englishBoard, { ...form, promptMode: "english" }, [])).toContain("Prompt language: ENGLISH");
  });

  it("guides 5s+ scenes toward 2-3 varied camera setups instead of defaulting to one static shot", () => {
    const req = shotBreakdownRequest(scene, board, form);
    expect(req).toContain("plan 2 to 3 contrasting shots");
    expect(req).toContain("NEVER leave consecutive shots as passive 'Static' locked-off frames");
    expect(req).not.toContain("Prefer ONE shot for a simple action");
  });
});

