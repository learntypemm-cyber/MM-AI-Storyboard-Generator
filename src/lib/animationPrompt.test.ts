import { describe, expect, it } from "vitest";
import type { Scene, Storyboard, VideoForm } from "../types";
import { cinematicAnimationPrompt, existingTimedBeats } from "./animationPrompt";
import { auditScene } from "./audit";
import { flowPromptPack, storyboardMarkdown } from "./export";
import { sceneDetailRequirements } from "./promptGuidance";
import { buildFlowToolBundle, completePromptText, completePromptTextMyanmar, sceneVideoPrompt } from "./promptPackage";

const scene = {
  id: "scene-1", sceneNumber: 1, title: "At the bus stop", durationSeconds: 8,
  openingFrame: "Bobo holds his wallet and Mohmoh waits beside the blue travel bag",
  action: "Bobo looks for money in the wallet while Mohmoh speaks",
  finalFrame: "Bobo holds the ticket and smiles at Mohmoh",
  flowPrompt: "Keep the ticket counter and bus in the shot",
  voiceover: 'Mohmoh: "ဘိုဘိုရေ မြန်မြန်လုပ်၊ ကားထွက်တော့မယ်။"',
  shotSize: "Medium", cameraMovement: "A gentle slow push-in",
  audioNotes: "Quiet bus engine", sfx: "Distant station chatter", backgroundMusic: "Subtle upbeat music",
  onscreenText: "", visualDescription: "Bus station ticket counter", lighting: "Warm daylight", mood: "Excited",
  negativePrompt: "No extra passengers", handoff: "CUT",
  referenceAssets: [], transition: "Cut", objective: "Get ticket",
} as Scene;
const board = {
  scenes: [scene], visualBible: "3D animation", continuityRules: ["Keep Bobo's wallet brown", "Keep Mohmoh's bag blue"],
  globalNegativePrompt: "No duplicate characters", referencePlan: [],
} as unknown as Storyboard;
const settings = { language: "en" as const, background: "Bus station", imageMode: true, references: "BOBO; MOHMOH" };

describe("cinematic animation prompts", () => {
  it("formats an 8-second one-clip animation with three timecoded action beats and exact dialogue", () => {
    const text = sceneVideoPrompt(scene, board);
    for (const label of ["0:00–0:02", "0:02–0:05", "0:05–0:08", "CAMERA:", "CHARACTER CONTINUITY:", "AUDIO:", "DIALOGUE:", "ENDING FRAME:"]) expect(text).toContain(label);
    expect(text).toContain(scene.voiceover);
    expect(text).toContain("No subtitles, on-screen text or watermarks.");
    expect(text).toContain(scene.openingFrame);
    expect(text).toContain(scene.action);
    expect(text).toContain(scene.finalFrame);
    expect(text).not.toContain("0:08–0:10");
    expect(text).not.toContain("00:00–00:08\n\n00:00");
  });

  it("uses contiguous authored beats without inventing extra actions", () => {
    const authored = [
      "00:00-00:02\nBobo looks toward the counter.",
      "00:02-00:05\nBobo searches inside the wallet.",
      "00:05-00:08\nBobo takes the ticket.",
    ].join("\n\n");
    expect(existingTimedBeats(authored, 8)).toHaveLength(3);
    const output = cinematicAnimationPrompt({ ...scene, flowPrompt: authored }, board, settings);
    expect(output).toContain("Bobo searches inside the wallet.");
    expect(output).toContain("Bobo takes the ticket.");
    expect(output).not.toContain("SCENE DIRECTION:");
    expect((output.match(/0:02–0:05/g) || [])).toHaveLength(1);
  });

  it("reads AI-generated inline action times rather than duplicating an invented competing timeline", () => {
    const inline = "00:00-00:03 Bobo walks toward the entrance. 00:03-00:06 Myamya turns and says hello. 00:06-00:08 Bobo raises his arms.";
    const parsed = existingTimedBeats(inline, 8);
    expect(parsed).toHaveLength(3);
    expect(parsed[0].description).toBe("Bobo walks toward the entrance.");
    expect(parsed[1].description).toBe("Myamya turns and says hello.");
    const video = cinematicAnimationPrompt({ ...scene, flowPrompt: inline }, board, settings);
    for (const range of ["0:00–0:03", "0:03–0:06", "0:06–0:08"]) expect(video).toContain(range);
    expect(video).not.toContain("0:00–0:02");
    expect(video).not.toContain("SCENE DIRECTION:");
    expect(video).not.toContain("ADDITIONAL SCENE DETAIL:");
    expect((video.match(/Myamya turns and says hello\./g) || [])).toHaveLength(1);
  });

  it("rejects malformed timeline ranges and adapts legacy scenes to clip duration without new events", () => {
    expect(existingTimedBeats("00:00-00:02\nFirst\n00:04-00:08\nSecond", 8)).toHaveLength(0);
    const short = cinematicAnimationPrompt({ ...scene, durationSeconds: 4 }, board, settings);
    expect(short).toContain("0:00–0:01");
    expect(short).toContain("0:01–0:03");
    expect(short).toContain("0:03–0:04");
    expect(short).not.toContain("0:05–0:08");
    expect(short).not.toContain("a second ticket");
  });

  it("uses the previous final frame instead of contradicting the starting image", () => {
    const output = cinematicAnimationPrompt(scene, board, { ...settings, startFromPrevious: "Both standing at the bus door" });
    expect(output).toContain("Use the actual final frame of the preceding clip");
    expect(output).toContain("not a different opening still");
    expect(output).toContain("Both standing at the bus door");
  });

  it("preserves approved custom full video prompts", () => {
    const userPrompt = "User approved scene video prompt; preserve verbatim.";
    expect(sceneVideoPrompt({ ...scene, fullVideoPrompt: userPrompt }, board)).toBe(userPrompt);
  });

  it("supports director-judged 1-shot or 2-shot scene timelines without forcing cuts or text bleed", () => {
    expect(sceneDetailRequirements).toContain("decide per scene whether 1 continuous shot or 2 motivated shots/angles");
    expect(sceneDetailRequirements).toContain("Never force a cut when unnecessary");
    expect(sceneDetailRequirements).toContain("NEVER write literal labels like 'Shot 1', 'Shot 2'");
    expect(sceneDetailRequirements).toContain("120-190 English words");
    expect(sceneDetailRequirements).toContain("AUDIO & DIALOGUE PACING");

    const twoShotFlowPrompt = [
      "NO TEXT IN THE IMAGE.",
      "Opening frame: Medium shot at eye level of Bobo holding his brown wallet at the bus station ticket counter while Mohmoh waits beside the blue travel bag.",
      "00:00-00:04 Medium shot pushing in slowly as Bobo opens his brown wallet at the ticket counter and Mohmoh leans in to urge him.",
      "00:04-00:08 Clean reaction cut to an intimate close-up of Bobo's relieved smile as his hand lifts the printed bus ticket toward Mohmoh.",
      "Final frame: Close-up of Bobo holding the ticket and smiling at Mohmoh in warm daylight.",
    ].join("\n");

    const enOutput = cinematicAnimationPrompt({ ...scene, flowPrompt: twoShotFlowPrompt }, board, settings);
    expect(enOutput).toContain("0:00–0:04");
    expect(enOutput).toContain("0:04–0:08");
    expect(enOutput).toContain("Clean reaction cut to an intimate close-up");
    expect(enOutput).toContain("Execute any motivated cut or angle shift specified in the timed beats cleanly on cue; otherwise drive purposeful continuous camera motion rather than a frozen static frame");
    expect(enOutput).not.toContain("without sudden cuts");
    expect(enOutput).not.toContain("not separate edits");

    const myOutput = cinematicAnimationPrompt({ ...scene, flowPrompt: twoShotFlowPrompt }, board, { ...settings, language: "my" });
    expect(myOutput).toContain("ရှုထောင့်ပြောင်း (cut) ဖော်ပြထားပါက");
    expect(myOutput).not.toContain("မလိုအပ်သော cut မပါစေရ");

    const emptyCameraFallback = cinematicAnimationPrompt({ ...scene, cameraMovement: "" }, board, settings);
    expect(emptyCameraFallback).toContain("Subtle living-frame dolly push-in");
    expect(emptyCameraFallback).not.toContain("CAMERA:\nStatic.");

    const videoText = sceneVideoPrompt(scene, board);
    expect(videoText).not.toContain("never a turnaround");

    const checks = auditScene({ ...scene, flowPrompt: twoShotFlowPrompt });
    expect(checks.every((item) => item.ok)).toBe(true);
  });

  it("never includes captions, subtitles, or onscreenText in video prompts or exported prompt packages", () => {
    const legacyScene: Scene = {
      ...scene,
      onscreenText: "မနက်ခင်း ကော်ဖီ စာတန်းထိုး",
      flowPrompt: [
        "00:00-00:04 Bobo opens his brown wallet at the ticket counter.",
        "Caption: Unwanted caption line",
        "00:04-00:08 Bobo smiles while holding the ticket.",
        "Subtitle: Unwanted subtitle line",
      ].join("\n"),
    };
    const legacyBoard = {
      ...board,
      projectTitle: "Bus Stop",
      logline: "Bobo buys a bus ticket.",
      productionNotes: [],
      scenes: [legacyScene],
    } as unknown as Storyboard;
    const form: VideoForm = {
      topic: "Bus Stop",
      goal: "Short story",
      platform: "Facebook Reels",
      targetDuration: 8,
      language: "Burmese",
      audience: "Myanmar viewers",
      visualStyle: "3D animation",
      aspectRatio: "9:16",
      flowModel: "Veo 3.1 Fast",
      generationMode: "Text to Video",
      clipDuration: 8,
      audioPolicy: "Natural voiceover",
      textPolicy: "No readable text, captions, subtitles, or watermarks in the video.",
      referenceNotes: "",
      referenceImages: [],
    };

    const enVideo = cinematicAnimationPrompt(legacyScene, legacyBoard, settings);
    expect(enVideo).toContain("No subtitles, on-screen text or watermarks.");
    expect(enVideo).not.toContain("Only render the explicitly requested on-screen text");
    expect(enVideo).not.toContain("မနက်ခင်း ကော်ဖီ စာတန်းထိုး");
    expect(enVideo).not.toContain("Unwanted caption line");
    expect(enVideo).not.toContain("Unwanted subtitle line");

    const myVideo = cinematicAnimationPrompt(legacyScene, legacyBoard, { ...settings, language: "my" });
    expect(myVideo).toContain("စာတန်းထိုး၊ caption၊ မျက်နှာပြင်စာသားနှင့် watermark မထည့်ပါနှင့်။");
    expect(myVideo).not.toContain("သတ်မှတ်ထားသော မျက်နှာပြင်စာသားသာ အသုံးပြုပါ");
    expect(myVideo).not.toContain("မနက်ခင်း ကော်ဖီ စာတန်းထိုး");

    const completeEn = completePromptText(legacyBoard, form);
    expect(completeEn).not.toContain("CAPTION FOR EDITING");
    expect(completeEn).not.toContain("မနက်ခင်း ကော်ဖီ စာတန်းထိုး");

    const completeMy = completePromptTextMyanmar(legacyBoard, form);
    expect(completeMy).not.toContain("Editing တွင် ထည့်ရန် caption");
    expect(completeMy).not.toContain("မနက်ခင်း ကော်ဖီ စာတန်းထိုး");

    const md = storyboardMarkdown(form, undefined, legacyBoard);
    expect(md).not.toContain("On-screen text");
    expect(md).not.toContain("မနက်ခင်း ကော်ဖီ စာတန်းထိုး");

    const pack = flowPromptPack(form, undefined, legacyBoard);
    expect(pack).not.toContain("ON-SCREEN CAPTION");
    expect(pack).not.toContain("မနက်ခင်း ကော်ဖီ စာတန်းထိုး");

    const bundle = buildFlowToolBundle(legacyBoard, form);
    expect(bundle.scenes[0].caption).toBe("");
    expect(bundle.scenes[0].videoPrompt).not.toContain("မနက်ခင်း ကော်ဖီ စာတန်းထိုး");
    expect(bundle.scenes[0].videoPrompt).toContain("ASPECT RATIO: 9:16");
    expect(bundle.scenes[0].videoPrompt).toContain("Facebook Reels");
  });

  it("explicitly includes platform and aspect ratio in English and Myanmar video prompts for Facebook Reels and Facebook Video", () => {
    const fbReelsForm: VideoForm = {
      topic: "Bus Stop",
      goal: "Short story",
      platform: "Facebook Reels",
      targetDuration: 8,
      language: "Burmese",
      audience: "Myanmar viewers",
      visualStyle: "3D animation",
      aspectRatio: "9:16",
      flowModel: "Veo 3.1 Fast",
      generationMode: "Text to Video",
      clipDuration: 8,
      audioPolicy: "Natural voiceover",
      textPolicy: "No text",
      referenceNotes: "",
      referenceImages: [],
    };
    const fbVideoForm: VideoForm = { ...fbReelsForm, platform: "Facebook Video", aspectRatio: "16:9" };

    const reelsPrompt = sceneVideoPrompt(scene, board, fbReelsForm);
    expect(reelsPrompt).toContain("ASPECT RATIO: 9:16 (Vertical portrait framing for Facebook Reels");

    const fbLandscapePrompt = sceneVideoPrompt(scene, board, fbVideoForm);
    expect(fbLandscapePrompt).toContain("ASPECT RATIO: 16:9 (Widescreen horizontal framing for Facebook Video");

    const myReelsPrompt = cinematicAnimationPrompt(scene, board, {
      ...settings,
      language: "my",
      aspectRatio: "9:16",
      platform: "Facebook Reels",
    });
    expect(myReelsPrompt).toContain("ပုံအချိုး (ASPECT RATIO): 9:16 (Facebook Reels အတွက် ဒေါင်လိုက် Vertical (9:16)");
  });

  it("enforces strict top-of-prompt no-subtitles & no-music lock, audio-only dialogue tag, and exclusions in AVOID", () => {
    const bareScene: Scene = { ...scene, negativePrompt: "" };
    const bareBoard = { ...board, globalNegativePrompt: "" } as unknown as Storyboard;

    const enPrompt = cinematicAnimationPrompt(bareScene, bareBoard, settings);
    expect(enPrompt.startsWith("STRICTLY NO SUBTITLES, NO CAPTIONS, NO ON-SCREEN TEXT, NO WATERMARKS. STRICTLY NO BACKGROUND MUSIC, NO MUSICAL SCORE, NO INSTRUMENTAL TRACK.")).toBe(true);
    expect(enPrompt).toContain("SPOKEN AUDIO ONLY (NEVER display these spoken words as subtitles, captions, or on-screen text — voice audio only):\nDIALOGUE:\n");
    expect(enPrompt).toContain("Music: STRICTLY NONE — no background music, no musical score, no instrumental track, no singing.");
    expect(enPrompt).toContain("AVOID:");
    expect(enPrompt).toContain("subtitles, burned-in captions, closed captions, on-screen text, Burmese text overlays, lower-thirds, watermarks, background music, musical score, instrumental soundtrack, BGM, singing");

    const myPrompt = cinematicAnimationPrompt(bareScene, bareBoard, { ...settings, language: "my" });
    expect(myPrompt.startsWith("ဗီဒီယိုထဲတွင် စာတန်းထိုး (subtitles)၊ caption၊ မျက်နှာပြင်စာသားနှင့် watermark လုံးဝမပါစေရ။ နောက်ခံတေးဂီတ (background music) နှင့် တီးလုံးများ လုံးဝမပါစေရ။")).toBe(true);
    expect(myPrompt).toContain("အသံသက်သက်သာ");
    expect(myPrompt).toContain("နောက်ခံတေးဂီတ / တီးလုံး: လုံးဝမပါစေရ");
    expect(myPrompt).toContain("စာတန်းထိုးများ (subtitles), burned-in captions, မျက်နှာပြင်စာသား, lower-thirds, watermark, နောက်ခံတေးဂီတ, တီးလုံး, background music, musical score, instrumental track, BGM");
  });

  it("strips legacy background music directives from audioNotes, backgroundMusic, and flowPrompt across EN, MY, and Flow bundle exports", () => {
    const musicLegacyScene: Scene = {
      ...scene,
      backgroundMusic: "Subtle upbeat acoustic guitar score",
      audioNotes: "Natural Burmese voiceover, subtle upbeat background music, quiet bus engine",
      flowPrompt: [
        "00:00-00:04 Bobo opens his brown wallet at the ticket counter.",
        "Music: Soft piano melody in the background",
        "Background music: Upbeat instrumental track",
        "တီးလုံး: ဂီတာတီးလုံးဖြင့်",
        "00:04-00:08 Bobo smiles while holding the ticket.",
      ].join("\n"),
    };
    const legacyBoard = {
      ...board,
      projectTitle: "Bus Stop",
      logline: "Bobo buys a bus ticket.",
      productionNotes: [],
      scenes: [musicLegacyScene],
    } as unknown as Storyboard;
    const form: VideoForm = {
      topic: "Bus Stop",
      goal: "Short story",
      platform: "Facebook Reels",
      targetDuration: 8,
      language: "Burmese",
      audience: "Myanmar viewers",
      visualStyle: "3D animation",
      aspectRatio: "9:16",
      flowModel: "Veo 3.1 Fast",
      generationMode: "Text to Video",
      clipDuration: 8,
      audioPolicy: "Natural Burmese voiceover and realistic ambient sound effects (SFX) only. Strictly NO background music, NO musical score, NO instrumental track.",
      textPolicy: "Strictly NO subtitles, NO captions, NO on-screen text, and NO watermarks anywhere in the video.",
      referenceNotes: "",
      referenceImages: [],
    };

    const enVideo = cinematicAnimationPrompt(musicLegacyScene, legacyBoard, settings);
    expect(enVideo).not.toContain("Subtle upbeat acoustic guitar");
    expect(enVideo).not.toContain("subtle upbeat background music");
    expect(enVideo).not.toContain("Soft piano melody");
    expect(enVideo).not.toContain("Upbeat instrumental track");
    expect(enVideo).not.toContain("ဂီတာတီးလုံး");
    expect(enVideo).toContain("quiet bus engine");
    expect(enVideo).toContain("Music: STRICTLY NONE");

    const myVideo = cinematicAnimationPrompt(musicLegacyScene, legacyBoard, { ...settings, language: "my" });
    expect(myVideo).not.toContain("Subtle upbeat acoustic guitar");
    expect(myVideo).not.toContain("Soft piano melody");
    expect(myVideo).not.toContain("ဂီတာတီးလုံး");
    expect(myVideo).toContain("နောက်ခံတေးဂီတ / တီးလုံး: လုံးဝမပါစေရ");

    const completeEn = completePromptText(legacyBoard, form);
    expect(completeEn).not.toContain("Subtle upbeat acoustic guitar");
    expect(completeEn).toContain("STRICTLY NO BACKGROUND MUSIC");

    const completeMy = completePromptTextMyanmar(legacyBoard, form);
    expect(completeMy).not.toContain("Subtle upbeat acoustic guitar");
    expect(completeMy).toContain("နောက်ခံတေးဂီတ / တီးလုံး: လုံးဝမပါစေရ");

    const bundle = buildFlowToolBundle(legacyBoard, form);
    expect(bundle.scenes[0].backgroundMusic).toBe("");
    expect(bundle.scenes[0].caption).toBe("");
    expect(bundle.scenes[0].videoPrompt).not.toContain("Subtle upbeat acoustic guitar");
    expect(bundle.scenes[0].videoPrompt).toContain("Music: STRICTLY NONE");
  });
});
