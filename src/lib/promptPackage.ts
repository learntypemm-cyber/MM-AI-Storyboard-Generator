import { referencePromptMM, sceneImagePromptMM, sceneVideoPromptMM } from "./fullPrompts";
import { cinematicAnimationPrompt } from "./animationPrompt";
import JSZip from "jszip";
import type { ImageAsset, ReferencePlanItem, Scene, Storyboard, VideoForm } from "../types";
import { referenceImagePrompt, referenceImagePromptMyanmar } from "./automaticAssets";
import { translatedBoard } from "./draftTranslation";
import { shotPackageText, shotPromptText, shotImagePromptText, translatedShot } from "./multiShot";
import { adjacentScenes, incomingContinuityContext, outgoingContinuityContext, previousContinuousScene } from "./sceneContinuity";
import { flowCustomToolBuilderPrompt, type FlowToolBRoll, type FlowToolBundle, type FlowToolReference, type FlowToolScene, type FlowToolShot } from "./flowCustomTool";
import { bRollCode, bRollImagePrompt, bRollPackageText, bRollVideoPrompt, resolveExportBRolls } from "./bRoll";
import { findSubStyle, resolveVisualStyleSummary } from "./visualStyles";

export { previousContinuousScene, flowCustomToolBuilderPrompt };
export type { FlowToolBRoll, FlowToolBundle, FlowToolReference, FlowToolScene, FlowToolShot };

export function referenceCode(item: ReferencePlanItem, board: Storyboard): string {
  const peers = (board.referencePlan || []).filter((entry) => entry.kind === item.kind);
  return ({ character: "C", background: "B", prop: "P" }[item.kind]) + String(peers.findIndex((entry) => entry.id === item.id) + 1).padStart(2, "0");
}
export const scenePlanReferences = (scene: Scene, board: Storyboard) => (board.referencePlan || []).filter((item) => item.sceneIds.includes(scene.id));
export const scenePreparationMode = (scene: Scene, board: Storyboard) => scene.preparationMode || (scenePlanReferences(scene, board).length || previousContinuousScene(scene, board) ? "image-to-video" : "text-to-video");
export const angleNames = { A: "front", B: "right side", C: "back / reverse", D: "left side" };
export function sceneBackground(scene: Scene, board: Storyboard): string {
  const angle = scene.backgroundAngle || "A";
  return scenePlanReferences(scene, board).filter((item) => item.kind === "background").map((item) => referenceCode(item, board) + " — " + item.title + " — " + angle + " / " + angleNames[angle]).join("; ") || "Use the scene's described environment; no separate background sheet.";
}
export function workflowGuideMM(): string {
  return "Flow မှာလုပ်ရန် အစီအစဉ်\n\n၁။ references ထဲက Character / Background prompt များဖြင့် 16:9 reference sheet များထုတ်ပါ။ ဇာတ်ကောင်တူ၊ နေရာတူလျှင် ရှိပြီးသားပုံကို ပြန်သုံးပါ။\n၂။ Scene တစ်ခုချင်းစီမှာ ဖော်ပြထားတဲ့ C01 / B01 စတဲ့ reference ပုံများကို တွဲထည့်ပါ။ Background A = ရှေ့၊ B = ညာ၊ C = နောက်၊ D = ဘယ် ဖြစ်ပါတယ်။\n၃။ scene-image-prompt ဖြင့် တစ်ကွက်တည်း opening image ထုတ်ပါ။ Reference sheet ကို video start frame အဖြစ် တိုက်ရိုက်မသုံးပါနှင့်။\n၄။ Opening image ကို start frame အဖြစ်ထည့်ပြီး video-prompt ကိုသုံးပါ။ Flow မှာ ရနိုင်တဲ့ duration နှင့် aspect ratio ကိုရွေးပါ။\n၅။ ဆက်တိုက် scene ဖြစ်လျှင် အရင် clip နောက်ဆုံး frame ကို နောက် clip start frame အဖြစ် ပြန်သုံးပါ။ ဝတ်စုံ၊ ပစ္စည်း၊ နေရာ၊ လှုပ်ရှားမှု ဆက်စပ်မှုကိုစစ်ပါ။\n၆။ SFX နှင့် Voiceover ကိုစစ်ပါ (စာတန်းထိုးနှင့် နောက်ခံတေးဂီတ/တီးလုံး မပါစေရ)။ App က prompt များသာထုတ်ပေးပြီး ပုံနှင့် video ကို Flow မှာ ကိုယ်တိုင်ထုတ်ရပါမယ်။";
}
export function sceneReferenceList(scene: Scene, board: Storyboard): string {
  return scenePlanReferences(scene, board).map((item) => referenceCode(item, board) + " — " + item.title).join("; ") || "No separate reference images required.";
}
function referenceSheetDirections(scene: Scene, board: Storyboard): string {
  const backgrounds = scenePlanReferences(scene, board).filter((item) => item.kind === "background");
  return ["Reference sheets are design guides only. Render ONE full-screen shot, never a turnaround, grid, name tag, panel label or border.",
    ...backgrounds.map((item) => referenceCode(item, board) + " (" + item.title + ") angle key: A = front, B = right side, C = back/reverse, D = left side. Use the named location and panel angle specified in the shot; all four panels show the same space."),
  ].join("\n");
}
function referenceDescriptions(scene: Scene, board: Storyboard): string {
  return scenePlanReferences(scene, board).map((item) => referenceCode(item, board) + " (" + item.title + "): " + item.prompt).join("\n");
}
export function sceneImagePrompt(scene: Scene, board: Storyboard, form: VideoForm): string {
  if (scene.fullImagePrompt !== undefined) return scene.fullImagePrompt;
  const incomingBridge = incomingContinuityContext(scene, board, "en");
  return ["GENERATE ONE FINISHED SCENE IMAGE NOW. NO TEXT IN THE IMAGE. STRICTLY NO SUBTITLES, NO CAPTIONS, NO TEXT OVERLAYS.",
    "Create a single opening-frame still, not a collage or written plan. Do not render reference codes as text.",
    "Opening frame: " + (scene.openingFrame || scene.visualDescription),
    incomingBridge ? "SCENE CONTINUITY FROM PREVIOUS SCENE: " + incomingBridge : "",
    "BACKGROUND / OPENING ANGLE: " + sceneBackground(scene, board),
    "Composition: " + scene.visualDescription, "Shot size: " + scene.shotSize,
    "Lighting: " + scene.lighting + ". Mood: " + scene.mood,
    "Visual style: " + resolveVisualStyleSummary(form).englishPromptStyle + ". Aspect ratio: " + form.aspectRatio,
    "Visual bible: " + board.visualBible,
    "Use the attached reference images to preserve character identity, wardrobe, location and product details. Reference descriptions:\n" + referenceDescriptions(scene, board),
    referenceSheetDirections(scene, board),
    "Depict only the opening moment, before the action develops. No extra people, duplicate subjects, subtitles, captions, on-screen text or watermarks.",
    "Avoid: " + [scene.negativePrompt, "subtitles, captions, on-screen text, watermarks"].filter(Boolean).join("; "),
  ].filter(Boolean).join("\n\n");
}
export function sceneVideoPrompt(
  scene: Scene,
  board: Storyboard,
  form?: Pick<VideoForm, "aspectRatio" | "platform">,
): string {
  if (scene.fullVideoPrompt !== undefined) return scene.fullVideoPrompt;
  const previous = previousContinuousScene(scene, board);
  const descriptions = referenceDescriptions(scene, board);
  const angleKey = scenePlanReferences(scene, board)
    .filter((item) => item.kind === "background")
    .map((item) => referenceCode(item, board) + " (" + item.title + ") angle key: A=front, B=right, C=back, D=left.");
  return cinematicAnimationPrompt(scene, board, {
    language: "en",
    background: "[Background / opening angle] " + sceneBackground(scene, board),
    startFromPrevious: previous && scenePreparationMode(scene, board) === "image-to-video" ? previous.finalFrame : undefined,
    incomingContinuity: incomingContinuityContext(scene, board, "en"),
    outgoingContinuity: outgoingContinuityContext(scene, board, "en"),
    references: [descriptions, ...angleKey, "Render ONE single-camera continuous frame; never draw grids, panel labels, or borders."].filter(Boolean).join("\n"),
    imageMode: scenePreparationMode(scene, board) === "image-to-video",
    aspectRatio: form?.aspectRatio,
    platform: form?.platform,
  });
}
export function sceneInstructions(
  scene: Scene,
  board: Storyboard,
  form?: Pick<VideoForm, "aspectRatio" | "platform">,
): string {
  const previous = previousContinuousScene(scene, board);
  const { next } = adjacentScenes(scene, board);
  const imageMode = scenePreparationMode(scene, board) === "image-to-video";
  const outgoingNote = next
    ? "\nNext scene handoff (to Scene " + next.sceneNumber + "): " + (scene.handoff === "CONTINUATION" ? "CONTINUATION — export this clip's final frame as the start frame of Scene " + next.sceneNumber : "CUT") + (scene.transition.trim() ? " (" + scene.transition.trim() + ")" : "")
    : "";
  const ratioLine = form ? "\nAspect ratio: " + form.aspectRatio + " (" + form.platform + ")" : "";
  return "Scene " + scene.sceneNumber + ": " + scene.title + "\nDuration target: " + scene.durationSeconds + " seconds" + ratioLine + "\nReferences: " + sceneReferenceList(scene, board) + "\nBackground: " + sceneBackground(scene, board) + "\n" +
    (imageMode ? previous ? "၁။ Scene " + previous.sceneNumber + " clip ၏ နောက်ဆုံး frame ကို ထုတ်ယူပြီး ဒီ scene အတွက် start frame အဖြစ်သုံးပါ။\n၂။ video-prompt.txt ကိုသုံးပြီး လှုပ်ရှားမှုကို ဆက်ပါ။ Opening image prompt ကို အစားထိုးပုံလိုမှသုံးပါ။" : "၁။ အထက်ပါ reference sheet များကို Flow မှာ ထုတ်ပါ / ပြန်သုံးပါ။\n၂။ Reference ပုံများတွဲထည့်ပြီး scene-image-prompt.txt ဖြင့် တစ်ကွက်တည်း opening still ထုတ်ပါ။\n၃။ အဲဒီပုံကို start frame အဖြစ်သုံးပြီး video-prompt.txt ဖြင့် video ထုတ်ပါ။" : "video-prompt.txt ကို Flow text-to-video မှာသုံးပါ။ Scene image prompt သည် optional ဖြစ်ပါတယ်။" ) +
    (previous && !imageMode ? "\nဆက်တိုက် scene ဖြစ်ပါတယ်။ နောက်ဆုံး frame ပြန်သုံးရန် image-to-video ကိုရွေးပါ။" : "") +
    outgoingNote +
    "\nဝတ်စုံ၊ ပစ္စည်း၊ နေရာ၊ အလင်းနှင့် လှုပ်ရှားမှုကို စစ်ပြီးမှ နောက် scene ဆက်ပါ။ Flow မှာ ရနိုင်သော duration / aspect ratio ကိုရွေးပါ။";
}
export function completePromptText(board: Storyboard, form: VideoForm): string {
  return ["FLOW PROMPT PACKAGE", workflowGuideMM(), board.projectTitle, "PLATFORM & ASPECT RATIO: " + form.platform + " · " + form.aspectRatio, "STORY: " + board.logline, "VISUAL BIBLE: " + board.visualBible,
    "ORDER: Generate reusable references first, then follow each scene's instructions. Images and videos are created manually in Flow.",
    ...(board.referencePlan || []).map((item) => referenceCode(item, board) + " — " + item.title + "\nUse in scenes: " + board.scenes.filter((scene) => item.sceneIds.includes(scene.id)).map((scene) => scene.sceneNumber).join(", ") + "\n" + referenceImagePrompt(item, form)),
    ...board.scenes.map((scene) => sceneInstructions(scene, board, form) + "\n\nSCENE IMAGE PROMPT:\n" + sceneImagePrompt(scene, board, form) + "\n\nVIDEO PROMPT:\n" + sceneVideoPrompt(scene, board, form)),
    ...resolveExportBRolls(board, form).map((clip) => bRollCode(clip) + " — B-ROLL CUTAWAY (" + clip.category + (clip.targetSceneNumber ? " · For Scene " + clip.targetSceneNumber : "") + "): " + clip.title + "\nPurpose: " + clip.purpose + "\nDuration: " + clip.durationSeconds + "s · Aspect ratio: " + form.aspectRatio + "\n\nB-ROLL OPENING STILL PROMPT (OPTIONAL):\n" + bRollImagePrompt(clip, board, form) + "\n\nB-ROLL VIDEO PROMPT:\n" + bRollVideoPrompt(clip, board, form)),
  ].join("\n\n--------------------\n\n");
}

const angleNamesMyanmar: Record<"A" | "B" | "C" | "D", string> = {
  A: "ရှေ့ဘက်", B: "ညာဘက်", C: "နောက်ဘက် / ပြောင်းပြန်", D: "ဘယ်ဘက်",
};
const visualStyleNamesMyanmar: Record<VideoForm["visualStyle"], string> = {
  "Realistic tutorial": "လက်တွေ့ဆန်သော သင်ခန်းစာပုံစံ",
  "Cinematic live action": "ရုပ်ရှင်ဆန်သော လက်တွေ့ရိုက်ကူးမှု",
  "3D animation": "3D ကာတွန်းပုံစံ",
  "2D motion graphics": "2D motion graphics ပုံစံ",
  "Presenter-led": "တင်ဆက်သူဦးဆောင်သည့် ပုံစံ",
  "Fast-paced social video": "လျင်မြန်သွက်လက်သော လူမှုကွန်ရက်ဗီဒီယိုပုံစံ",
};
function sceneBackgroundMyanmar(scene: Scene, board: Storyboard): string {
  const angle = scene.backgroundAngle || "A";
  const rows = scenePlanReferences(scene, board).filter((item) => item.kind === "background")
    .map((item) => referenceCode(item, board) + " — " + item.title + " — " + angle + " / " + angleNamesMyanmar[angle]);
  return rows.join("၊ ") || "သီးခြား background reference sheet မလိုပါ။ Scene ထဲမှာ ဖော်ပြထားသော နေရာကိုသာ သုံးပါ။";
}
function referenceDescriptionsMyanmar(scene: Scene, board: Storyboard): string {
  return scenePlanReferences(scene, board).map((item) => referenceCode(item, board) + " (" + item.title + "): " + item.prompt).join("\n");
}
export function sceneImagePromptMyanmar(scene: Scene, board: Storyboard, form: VideoForm): string {
  if (scene.fullImagePrompt !== undefined) return scene.fullImagePrompt;
  const incomingBridge = incomingContinuityContext(scene, board, "my");
  return [
    "ဤဇာတ်ကွက်အတွက် အပြီးသတ်အဖွင့်ပုံတစ်ပုံတည်းကို ဖန်တီးပါ။ ပုံထဲတွင် စာတန်းထိုး၊ caption နှင့် မည်သည့်စာသားမျှ လုံးဝမပါစေရ။",
    "Collage သို့မဟုတ် စာဖြင့်ရှင်းပြထားသော plan မဟုတ်ဘဲ ဗီဒီယိုစတင်ချိန်၏ တစ်ကွက်တည်း still image ဖြစ်ရမည်။ Reference code များကို ပုံထဲတွင် မရေးပါနှင့်။",
    "အဖွင့်ပုံ: " + (scene.openingFrame || scene.visualDescription),
    incomingBridge ? "ယခင် Scene နှင့် ချိတ်ဆက်မှု: " + incomingBridge : "",
    "နောက်ခံ / အဖွင့်ကင်မရာထောင့်: " + sceneBackgroundMyanmar(scene, board),
    "ဖွဲ့စည်းပုံနှင့် မြင်ကွင်း: " + scene.visualDescription,
    "ရိုက်ကွက်အရွယ်အစား: " + scene.shotSize,
    "အလင်းရောင်: " + scene.lighting + "။ ခံစားချက်: " + scene.mood,
    "ရုပ်ပုံပုံစံ: " + (resolveVisualStyleSummary(form).myanmarPromptStyle || visualStyleNamesMyanmar[form.visualStyle]) + "။ ပုံအချိုး: " + form.aspectRatio,
    "အဓိကရုပ်ပုံလမ်းညွှန်: " + board.visualBible,
    "ပေးထားသော reference ပုံများကို အသုံးပြုပြီး ဇာတ်ကောင်၏ မျက်နှာ၊ အဝတ်အစား၊ နေရာနှင့် ပစ္စည်းများကို တူညီစွာ ထိန်းပါ။ Reference ဖော်ပြချက်များ:\n" + referenceDescriptionsMyanmar(scene, board),
    ...scenePlanReferences(scene, board).filter((item) => item.kind === "background").map((item) =>
      referenceCode(item, board) + " (" + item.title + ") အတွက် A = ရှေ့၊ B = ညာ၊ C = နောက်၊ D = ဘယ် ဖြစ်သည်။ နောက်ခံ reference sheet သည် တစ်နေရာတည်း၏ ထောင့်လေးခုဖြစ်ကြောင်း ထိန်းထားပါ။"),
    "ဖြစ်နိုင်သည့် အဖွင့်အခိုက်အတန့်ကိုသာ ပြပါ။ လူထပ်တိုးခြင်း၊ ဇာတ်ကောင်နှစ်ထပ်ဖြစ်ခြင်း၊ စာတန်းထိုး၊ caption သို့မဟုတ် watermark လုံးဝမပါစေရ။",
    "မပါစေလိုသည့်အရာများ: " + [scene.negativePrompt, "စာတန်းထိုးများ, subtitles, captions, on-screen text, watermark"].filter(Boolean).join("; "),
  ].filter(Boolean).join("\n\n");
}
export function sceneVideoPromptMyanmar(
  scene: Scene,
  board: Storyboard,
  form?: Pick<VideoForm, "aspectRatio" | "platform">,
): string {
  if (scene.fullVideoPrompt !== undefined) return scene.fullVideoPrompt;
  const previous = previousContinuousScene(scene, board);
  return cinematicAnimationPrompt(scene, board, {
    language: "my",
    background: "နောက်ခံ / အဖွင့်ထောင့်: " + sceneBackgroundMyanmar(scene, board),
    startFromPrevious: previous && scenePreparationMode(scene, board) === "image-to-video" ? previous.finalFrame : undefined,
    incomingContinuity: incomingContinuityContext(scene, board, "my"),
    outgoingContinuity: outgoingContinuityContext(scene, board, "my"),
    references: referenceDescriptionsMyanmar(scene, board),
    imageMode: scenePreparationMode(scene, board) === "image-to-video",
    aspectRatio: form?.aspectRatio,
    platform: form?.platform,
  });
}
export function completePromptTextMyanmar(board: Storyboard, form: VideoForm): string {
  board = { ...board, referencePlan: board.referencePlan?.map(r => ({ ...r, fullPrompt: r.fullPrompt ?? referencePromptMM(r, form) })), scenes: board.scenes.map(s => ({ ...s, fullImagePrompt: s.fullImagePrompt ?? sceneImagePromptMM(s, board, form), fullVideoPrompt: s.fullVideoPrompt ?? sceneVideoPromptMM(s, board, form) })) };
  return [
    "မြန်မာဗားရှင်း — ပြည့်စုံသော Flow Prompt Package",
    workflowGuideMM(),
    "ပရောဂျက်: " + board.projectTitle,
    "Platform နှင့် ပုံအချိုး: " + form.platform + " · " + form.aspectRatio,
    "ဇာတ်လမ်းအကျဉ်း: " + board.logline,
    "ရုပ်ပုံပုံစံလမ်းညွှန်: " + board.visualBible,
    "လုပ်ဆောင်ရန်အစီအစဉ်: ပထမဦးစွာ ပြန်သုံးနိုင်သော Character / Background reference ပုံများကို ထုတ်ပါ။ ထို့နောက် ဇာတ်ကွက်တစ်ခုချင်းစီအတွက် အဖွင့်ပုံနှင့် video prompt များကို အသုံးပြုပါ။ ပုံနှင့် video ကို Google Flow တွင် ကိုယ်တိုင်ထုတ်ရပါမည်။",
    ...(board.referencePlan || []).map((item) => referenceCode(item, board) + " — " + item.title + "\nအသုံးပြုမည့် ဇာတ်ကွက်များ: " + board.scenes.filter((scene) => item.sceneIds.includes(scene.id)).map((scene) => scene.sceneNumber).join(", ") + "\n\n" + referenceImagePromptMyanmar(item, form)),
    ...board.scenes.map((scene) => {
      const previous = previousContinuousScene(scene, board);
      const mode = scenePreparationMode(scene, board) === "image-to-video";
      const instructions = "ဇာတ်ကွက် " + scene.sceneNumber + ": " + scene.title +
        "\nကြာချိန်: " + scene.durationSeconds + " စက္ကန့် · ပုံအချိုး: " + form.aspectRatio + " (" + form.platform + ")" +
        "\nအသုံးပြုမည့် reference: " + (sceneReferenceList(scene, board)) +
        "\nနောက်ခံ: " + sceneBackgroundMyanmar(scene, board) +
        "\n" + (mode ? previous
          ? "၁။ ယခင်ဇာတ်ကွက်၏ နောက်ဆုံး frame ကို သိမ်းယူပြီး ဒီဇာတ်ကွက်၏ အစပုံအဖြစ်သုံးပါ။\n၂။ အောက်ပါ မြန်မာ video prompt ဖြင့် လှုပ်ရှားမှုကို ဆက်ပါ။"
          : "၁။ သက်ဆိုင်ရာ Character / Background reference ပုံများကို Flow ထဲသို့ ထည့်ပါ။\n၂။ အောက်ပါ အဖွင့်ပုံ prompt ဖြင့် still image တစ်ပုံ ထုတ်ပါ။\n၃။ အဲဒီပုံကို start frame အဖြစ်သုံးပြီး အောက်ပါ video prompt ဖြင့် clip ထုတ်ပါ။"
          : "အောက်ပါ video prompt ကို text-to-video အဖြစ်သုံးပါ။ အဖွင့်ပုံသည် ရွေးချယ်နိုင်သော အပိုအဆင့်ဖြစ်သည်။") +
        "\nအဝတ်အစား၊ ပစ္စည်း၊ နေရာ၊ အလင်းရောင်နှင့် လှုပ်ရှားမှု ဆက်စပ်မှုကို စစ်ပါ။";
      return instructions + "\n\nအဖွင့်ပုံ prompt (မြန်မာ):\n" + sceneImagePromptMyanmar(scene, board, form) +
        "\n\nVideo prompt (မြန်မာ):\n" + sceneVideoPromptMyanmar(scene, board, form);
    }),
    ...resolveExportBRolls(board, form).map((clip) =>
      bRollCode(clip) + " — B-ROLL (" + clip.category + (clip.targetSceneNumber ? " · Scene " + clip.targetSceneNumber + " အတွက်" : "") + "): " + clip.title +
      "\nရည်ရွယ်ချက်: " + clip.purpose + "\nကြာချိန်: " + clip.durationSeconds + " စက္ကန့် · ပုံအချိုး: " + form.aspectRatio +
      "\n\nB-ROLL အဖွင့်ပုံ prompt (မြန်မာ):\n" + bRollImagePrompt(clip, board, form) +
      "\n\nB-ROLL Video prompt (မြန်မာ):\n" + bRollVideoPrompt(clip, board, form),
    ),
  ].join("\n\n--------------------\n\n");
}
export function completePromptTextBilingual(burmeseBoard: Storyboard, form: VideoForm, englishBoard: Storyboard): string {
  return [
    "==================== MYANMAR VERSION / မြန်မာဗားရှင်း ====================",
    completePromptTextMyanmar(burmeseBoard, form),
    "",
    "==================== ENGLISH VERSION / အင်္ဂလိပ်ဗားရှင်း ====================",
    completePromptText(englishBoard, form),
  ].join("\n\n");
}

export function completePromptTextForExport(board: Storyboard, form: VideoForm): string {
  const english = translatedBoard(board, form);
  if (english) return completePromptTextBilingual(board, form, english);
  if (board.promptLanguage === "my") return completePromptTextMyanmar(board, form);
  return completePromptText(board, form);
}

export function buildFlowToolBundle(
  englishBoard: Storyboard,
  form: VideoForm,
  sourceBoard?: Storyboard,
  assets: ImageAsset[] = [],
): FlowToolBundle {
  const references: FlowToolReference[] = (englishBoard.referencePlan || []).map((item) => ({
    code: referenceCode(item, englishBoard),
    id: item.id,
    kind: item.kind,
    title: item.title,
    aspectRatio: "16:9",
    imagePrompt: referenceImagePrompt(item, form),
    usedInScenes: englishBoard.scenes
      .filter((scene) => item.sceneIds.includes(scene.id))
      .map((scene) => scene.sceneNumber),
  }));

  const scenes: FlowToolScene[] = englishBoard.scenes.map((scene) => {
    const previous = previousContinuousScene(scene, englishBoard);
    const sourceScene = sourceBoard?.scenes.find((entry) => entry.id === scene.id);
    const sourceShots = sourceScene?.shots?.length ? sourceScene.shots : scene.shots;
    const shots: FlowToolShot[] | undefined = sourceShots?.length
      ? sourceShots.map((shot) => {
          const englishShot = translatedShot(shot) || shot;
          return {
            shotNumber: shot.shotNumber,
            title: englishShot.title || shot.title,
            durationSeconds: shot.durationSeconds,
            openingImagePrompt: shotImagePromptText(englishShot, scene, englishBoard, form, assets),
            videoPrompt: englishShot.flowPrompt,
            voiceover: englishShot.voiceover || shot.voiceover,
            sfx: englishShot.sfx || shot.sfx,
            backgroundMusic: "",
          };
        })
      : undefined;
    return {
      sceneNumber: scene.sceneNumber,
      id: scene.id,
      title: scene.title,
      durationSeconds: scene.durationSeconds,
      aspectRatio: form.aspectRatio,
      flowModel: form.flowModel,
      preparationMode: scenePreparationMode(scene, englishBoard),
      referenceCodes: scenePlanReferences(scene, englishBoard).map((item) => referenceCode(item, englishBoard)),
      backgroundAngle: scene.backgroundAngle || "A",
      handoffToNext: scene.handoff,
      startFromPreviousSceneNumber: previous ? previous.sceneNumber : null,
      openingImagePrompt: sceneImagePrompt(scene, englishBoard, form),
      videoPrompt: sceneVideoPrompt(scene, englishBoard, form),
      voiceover: scene.voiceover,
      caption: "",
      sfx: scene.sfx ?? scene.audioNotes ?? "",
      backgroundMusic: "",
      transition: scene.transition,
      ...(shots ? { shots } : {}),
    };
  });

  const resolvedBRolls = resolveExportBRolls(englishBoard, form);
  const bRolls: FlowToolBRoll[] | undefined = resolvedBRolls.length
    ? resolvedBRolls.map((clip) => ({
      code: bRollCode(clip),
      bRollNumber: clip.bRollNumber,
      targetSceneNumber: clip.targetSceneNumber,
      category: clip.category,
      title: clip.title,
      purpose: clip.purpose,
      durationSeconds: clip.durationSeconds,
      aspectRatio: form.aspectRatio,
      flowModel: form.flowModel,
      preparationMode: clip.preparationMode || (clip.referenceIds.length ? "image-to-video" : "text-to-video"),
      referenceCodes: (englishBoard.referencePlan || [])
        .filter((ref) => clip.referenceIds.includes(ref.id))
        .map((ref) => referenceCode(ref, englishBoard)),
      openingImagePrompt: bRollImagePrompt(clip, englishBoard, form),
      videoPrompt: bRollVideoPrompt(clip, englishBoard, form),
      sfx: clip.sfx,
      negativePrompt: clip.negativePrompt,
    }))
    : undefined;

  return {
    schema: "myanmar-storyboard-flow-bundle/v1",
    projectTitle: englishBoard.projectTitle || form.topic,
    logline: englishBoard.logline,
    aspectRatio: form.aspectRatio,
    flowModel: form.flowModel,
    visualStyle: form.visualStyle,
    ...(findSubStyle(form.visualStyle, form.visualSubStyle) ? { visualSubStyle: findSubStyle(form.visualStyle, form.visualSubStyle)!.labelEn } : {}),
    ...(form.customVisualStyle?.trim() ? { customVisualStyle: form.customVisualStyle.trim() } : {}),
    visualBible: englishBoard.visualBible,
    continuityRules: englishBoard.continuityRules,
    globalNegativePrompt: englishBoard.globalNegativePrompt,
    references,
    scenes,
    ...(bRolls ? { bRolls } : {}),
  };
}

export function flowToolBundleJson(
  englishBoard: Storyboard,
  form: VideoForm,
  sourceBoard?: Storyboard,
  assets: ImageAsset[] = [],
): string {
  return JSON.stringify(buildFlowToolBundle(englishBoard, form, sourceBoard, assets), null, 2);
}

export async function promptPackageZip(board: Storyboard, form: VideoForm, assets: ImageAsset[] = [], burmeseSource?: Storyboard): Promise<Blob> {
  const english = translatedBoard(board, form);
  const primary = english || board;
  const burmese = burmeseSource || (english ? board : null);
  const shotSourceBoard = burmese || board;
  const primaryBRolls = resolveExportBRolls(primary, form);
  const burmeseBRolls = burmese ? resolveExportBRolls(burmese, form) : null;
  const primaryForExport: Storyboard = primary.bRolls?.length ? primary : { ...primary, bRolls: primaryBRolls };
  const burmeseForExport: Storyboard | null = burmese
    ? (burmese.bRolls?.length ? burmese : { ...burmese, bRolls: burmeseBRolls ?? [] })
    : null;
  const zip = new JSZip();
  zip.file("START-HERE-MM.txt", workflowGuideMM());
  zip.file("FLOW-CUSTOM-TOOL-PROMPT.txt", flowCustomToolBuilderPrompt());
  zip.file("flow-tool-bundle.json", flowToolBundleJson(primaryForExport, form, shotSourceBoard, assets));
  if (burmeseForExport) {
    zip.file("complete-prompts.txt", completePromptTextBilingual(burmeseForExport, form, primaryForExport));
    zip.file("complete-prompts-en.txt", completePromptText(primaryForExport, form));
    zip.file("complete-prompts-my.txt", completePromptTextMyanmar(burmeseForExport, form));
  } else {
    zip.file("complete-prompts.txt", primaryForExport.promptLanguage === "my" ? completePromptTextMyanmar(primaryForExport, form) : completePromptText(primaryForExport, form));
  }
  zip.file("shot-prompts.txt", shotPackageText(shotSourceBoard, form, assets));
  zip.file("broll-prompts.txt", bRollPackageText(primaryForExport, form, burmeseForExport ?? undefined));
  for (const item of primary.referencePlan || []) {
    const code = referenceCode(item, primary);
    const primaryRefPrompt = primary.promptLanguage === "my" ? referenceImagePromptMyanmar(item, form) : referenceImagePrompt(item, form);
    zip.file("references/" + code + ".txt", item.title + "\n\n" + primaryRefPrompt);
    const burmeseItem = burmese?.referencePlan?.find((entry) => entry.id === item.id);
    if (burmeseItem) {
      zip.file("references/" + code + "-my.txt", burmeseItem.title + "\n\n" + referenceImagePromptMyanmar(burmeseItem, form));
    }
  }
  for (const scene of primary.scenes) {
    const burmeseScene = burmese?.scenes.find((entry) => entry.id === scene.id);
    const shotSourceScene = burmeseScene || scene;
    const folder = zip.folder("scene-" + String(scene.sceneNumber).padStart(2, "0"))!;
    folder.file("instructions.txt", sceneInstructions(scene, primary, form));
    folder.file("scene-image-prompt.txt", primary.promptLanguage === "my" ? sceneImagePromptMyanmar(scene, primary, form) : sceneImagePrompt(scene, primary, form));
    folder.file("video-prompt.txt", primary.promptLanguage === "my" ? sceneVideoPromptMyanmar(scene, primary, form) : sceneVideoPrompt(scene, primary, form));
    if (burmese && burmeseScene) {
      folder.file("scene-image-prompt-my.txt", sceneImagePromptMyanmar(burmeseScene, burmese, form));
      folder.file("video-prompt-my.txt", sceneVideoPromptMyanmar(burmeseScene, burmese, form));
    }
    folder.file("voiceover.txt", scene.voiceover);
    folder.file("caption.txt", "");
    folder.file("audio.txt", "SFX: " + (scene.sfx ?? scene.audioNotes) + "\nBackground Music: None (strictly no background music or instrumental score)");
    for (const shot of shotSourceScene.shots || []) {
      const englishShot = translatedShot(shot);
      const exportShot = englishShot || shot;
      const shotFolder = folder.folder("shots")!;
      const shotName = "shot-" + String(shot.shotNumber).padStart(2, "0");
      shotFolder.file(shotName + "-image-prompt.txt", shotImagePromptText(exportShot, scene, primary, form, assets));
      shotFolder.file(shotName + "-video-prompt.txt", exportShot.flowPrompt);
      shotFolder.file(shotName + "-details.txt", shotPromptText(shot, shotSourceScene, shotSourceBoard, form, assets));
      if (englishShot && shot.promptLanguage === "my") {
        shotFolder.file(shotName + "-image-prompt-my.txt", shotImagePromptText(shot, shotSourceScene, shotSourceBoard, form, assets));
        shotFolder.file(shotName + "-video-prompt-my.txt", shot.flowPrompt);
      }
    }
  }
  if (primaryBRolls.length) {
    const bRollFolder = zip.folder("b-roll")!;
    primaryBRolls.forEach((clip, index) => {
      const code = bRollCode(clip);
      const burmeseClip = burmeseBRolls?.find((entry) => entry.id === clip.id) || burmeseBRolls?.[index];
      bRollFolder.file(code + "-video-prompt.txt", bRollVideoPrompt(clip, primaryForExport, form));
      bRollFolder.file(code + "-image-prompt.txt", bRollImagePrompt(clip, primaryForExport, form));
      bRollFolder.file(
        code + "-details.txt",
        `${code} — ${clip.title}\nCategory: ${clip.category}\nFor Scene: ${clip.targetSceneNumber ?? "General"}\nPurpose: ${clip.purpose}\nDuration: ${clip.durationSeconds}s\nAspect ratio: ${form.aspectRatio} (${form.platform})\nSFX: ${clip.sfx}\n\nOPENING IMAGE PROMPT:\n${bRollImagePrompt(clip, primaryForExport, form)}\n\nVIDEO PROMPT:\n${bRollVideoPrompt(clip, primaryForExport, form)}`,
      );
      if (burmeseForExport && burmeseClip) {
        bRollFolder.file(code + "-video-prompt-my.txt", bRollVideoPrompt(burmeseClip, burmeseForExport, form));
        bRollFolder.file(code + "-image-prompt-my.txt", bRollImagePrompt(burmeseClip, burmeseForExport, form));
      }
    });
  }
  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}
