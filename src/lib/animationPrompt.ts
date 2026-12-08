import type { Platform, Scene, Storyboard, VideoForm } from "../types";

/**
 * Create a filmable one-clip animation prompt from already approved scene facts.
 * Existing time-coded beats are reused; legacy scenes without beats are divided
 * into opening/action/ending states without inventing new actions or dialogue.
 */
const stamp = (second: number) => String(Math.floor(second / 60)).padStart(2, "0") + ":" + String(second % 60).padStart(2, "0");
const shortStamp = (second: number) => Math.floor(second / 60) + ":" + String(second % 60).padStart(2, "0");

export function aspectRatioDirection(
  aspectRatio: VideoForm["aspectRatio"],
  language: "en" | "my",
  platform?: Platform,
): string {
  const target = platform ? (language === "my" ? platform + " အတွက် " : "for " + platform + " — ") : "";
  if (language === "my") {
    const label = aspectRatio === "9:16"
      ? "ဒေါင်လိုက် Vertical (9:16)"
      : "အလျားလိုက် Widescreen (16:9)";
    return "ပုံအချိုး (ASPECT RATIO): " + aspectRatio + " (" + target + label + " — " + aspectRatio + " မြင်ကွင်းအချိုးအတွင်း ဇာတ်ကောင်နှင့် ကင်မရာလှုပ်ရှားမှုကို သပ်ရပ်စွာ နေရာချပါ)";
  }
  const label = aspectRatio === "9:16"
    ? "Vertical portrait framing"
    : "Widescreen horizontal framing";
  return "ASPECT RATIO: " + aspectRatio + " (" + label + (platform ? " for " + platform : "") + " — compose subjects, framing and camera movement cleanly inside a " + aspectRatio + " frame)";
}

type Beat = { start: number; end: number; description: string };
// Accept ranges both at line starts and inline (AI often returns all three beats on one line).
const marker = /\b(\d{1,2}):([0-5]\d)\s*[-–]\s*(\d{1,2}):([0-5]\d)\b/g;

export function existingTimedBeats(prompt: string, duration: number): Beat[] {
  const matches = Array.from(prompt.matchAll(marker));
  if (matches.length < 2) return [];
  const beats = matches.map((match, index) => {
    const start = Number(match[1]) * 60 + Number(match[2]);
    const end = Number(match[3]) * 60 + Number(match[4]);
    const nextStart = index + 1 < matches.length ? matches[index + 1].index! : prompt.length;
    const description = prompt.slice(match.index! + match[0].length, nextStart)
      .replace(/^\s*[):.\]-]?\s*/, "")
      .split(/\n\s*(?=(?:CAMERA|CHARACTER CONTINUITY|AUDIO|DIALOGUE|ENDING FRAME|LIGHTING|VISUAL DESIGN|LOCATION|NO SUBTITLES):)/i)[0].trim();
    return { start, end, description };
  });
  if (beats[0].start !== 0 || beats[beats.length - 1].end !== duration) return [];
  if (beats.some((beat, i) => beat.end <= beat.start || (i > 0 && beat.start !== beats[i - 1].end) || !beat.description)) return [];
  return beats;
}

function safeBeats(scene: Scene): Beat[] {
  const duration = Math.max(1, Math.round(scene.durationSeconds));
  const source = existingTimedBeats(scene.flowPrompt, duration);
  if (source.length) return source;
  if (duration === 1) return [{ start: 0, end: 1, description: scene.action || scene.openingFrame || scene.visualDescription }];
  if (duration === 2) return [
    { start: 0, end: 1, description: scene.openingFrame || scene.visualDescription },
    { start: 1, end: 2, description: scene.action || scene.finalFrame || scene.visualDescription },
  ];
  const firstEnd = Math.max(1, Math.round(duration * .25));
  const secondEnd = Math.min(duration - 1, Math.max(firstEnd + 1, Math.round(duration * .625)));
  return [
    { start: 0, end: firstEnd, description: scene.openingFrame || scene.visualDescription },
    { start: firstEnd, end: secondEnd, description: scene.action || scene.visualDescription },
    { start: secondEnd, end: duration, description: scene.finalFrame || scene.action || scene.visualDescription },
  ];
}

const CAPTION_LINE_PATTERN = /^\s*(?:captions?(?:\s+for\s+editing)?|subtitles?|on-?screen\s+(?:text|captions?)|စာတန်းထိုး|editing\s*တွင်\s*ထည့်ရန်\s*caption)\s*:.*$/gim;
const INLINE_ONSCREEN_TEXT_PATTERN = /(?:Only render the explicitly requested on-screen text|သတ်မှတ်ထားသော မျက်နှာပြင်စာသားသာ အသုံးပြုပါ)\s*:[^\n]*/gi;
const MUSIC_LINE_PATTERN = /^\s*(?:background\s+music|music|bgm|soundtrack|musical\s+score|score|နောက်ခံတေးဂီတ|တေးဂီတ|တီးလုံး)\s*:.*$/gim;
const INLINE_MUSIC_SENTENCE_PATTERN = /[^.\n]*\b(?:background\s+music|musical\s+score|instrumental\s+(?:music|track|bed|score)|soundtrack|upbeat\s+music|soft\s+piano|acoustic\s+guitar(?:\s+swell)?|bgm)\b[^.\n]*\.?/gi;
const INLINE_MUSIC_CLAUSE_PATTERN = /,?\s*(?:subtle\s+)?(?:upbeat\s+|soft\s+|warm\s+|gentle\s+|light\s+)?(?:background\s+music|musical\s+score|instrumental(?:\s+(?:music|track|bed))?|soundtrack|bgm)\b/gi;

function stripCaptionAndMusicDirectives(value: string): string {
  return value
    .replace(CAPTION_LINE_PATTERN, "")
    .replace(INLINE_ONSCREEN_TEXT_PATTERN, "")
    .replace(MUSIC_LINE_PATTERN, "")
    .replace(INLINE_MUSIC_SENTENCE_PATTERN, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function sanitizeAudioNotes(value: string | undefined): string {
  if (!value?.trim()) return "";
  return value
    .replace(MUSIC_LINE_PATTERN, "")
    .replace(INLINE_MUSIC_CLAUSE_PATTERN, "")
    .replace(/\s*,\s*,+/g, ", ")
    .replace(/^\s*,\s*|\s*,\s*$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** The full custom prompt is never overwritten; callers decide when to opt in. */
export function cinematicAnimationPrompt(
  scene: Scene,
  board: Storyboard,
  options: {
    language: "en" | "my";
    background: string;
    startFromPrevious?: string;
    incomingContinuity?: string;
    outgoingContinuity?: string;
    references: string;
    imageMode: boolean;
    aspectRatio?: VideoForm["aspectRatio"];
    platform?: Platform;
  },
): string {
  const my = options.language === "my";
  const duration = Math.max(1, Math.round(scene.durationSeconds));
  const previous = options.startFromPrevious?.trim();
  const incomingBridge = options.incomingContinuity?.trim();
  const outgoingBridge = options.outgoingContinuity?.trim();
  const sceneStart = previous ? (my
    ? "ယခင် clip ၏ တကယ့်နောက်ဆုံး frame ကို စတင်ပုံအဖြစ် သုံးပါ။ အခြား opening still ကို အစားထိုးမသုံးပါနှင့်။"
    : "Use the actual final frame of the preceding clip as the start frame, not a different opening still.")
    : options.imageMode ? (my ? "ပေးထားသော opening frame ကို အသက်သွင်းပါ။" : "Animate the supplied opening frame")
    : (my ? "ဖော်ပြချက်အတိုင်း video ကို တိုက်ရိုက်ဖန်တီးပါ။" : "Generate the scene directly from the description");
  const intro = my
    ? sceneStart + " " + duration + " စက္ကန့်ကြာ ရုပ်ရှင်ဆန်သော video clip တစ်ခု ဖန်တီးပါ။ အောက်ပါ အချိန်အပိုင်းအခြားအလိုက် လှုပ်ရှားမှုနှင့် ကင်မရာညွှန်ကြားချက်များကို တိကျစွာ လိုက်နာပါ။"
    : sceneStart + " into a " + duration + "-second cinematic video clip following the exact timed progression below.";
  const authoredBeats = existingTimedBeats(scene.flowPrompt, duration);
  const beats = (authoredBeats.length ? authoredBeats : safeBeats(scene))
    .map(beat => shortStamp(beat.start) + "–" + shortStamp(beat.end) + "\n" + stripCaptionAndMusicDirectives(beat.description)).join("\n\n");
  // A malformed legacy timeline must not introduce a second, contradictory set of timings.
  const untimedDirection = authoredBeats.length ? "" : stripCaptionAndMusicDirectives(scene.flowPrompt)
    .replace(marker, " ").replace(/\s+/g, " ").trim();
  const camera = scene.cameraMovement?.trim() || (my ? "နူးညံ့သော dolly ရှေ့တိုးလှုပ်ရှားမှုဖြင့် ဇာတ်ဝင်ခန်းကို အသက်ဝင်စေပါ။" : "Subtle living-frame dolly push-in with natural cinematic motion.");
  const continuity = [
    my ? "ဇာတ်ကောင်အမည်၊ မျက်နှာ၊ ကိုယ်ခန္ဓာ၊ ဝတ်စုံနှင့် accessories များကို ပေးထားသော reference နှင့် အတိအကျတူစေပါ။" : "Keep character identity, anatomy, costumes and accessories identical to the attached reference images.",
    ...board.continuityRules,
  ].join(" ");
  const cleanAudioNotes = sanitizeAudioNotes(scene.audioNotes);
  const audio = [
    cleanAudioNotes,
    "SFX: " + (scene.sfx?.trim() || (my ? "သဘာဝပတ်ဝန်းကျင်အသံ (SFX) သက်သက်သာ။" : "Realistic ambient room tone and natural foley only.")),
    my
      ? "နောက်ခံတေးဂီတ / တီးလုံး: လုံးဝမပါစေရ (STRICTLY NO background music, NO musical score, NO instrumental track)။"
      : "Music: STRICTLY NONE — no background music, no musical score, no instrumental track, no singing.",
  ].filter(Boolean).join("\n");
  const dialogueText = scene.voiceover?.trim();
  const dialogueBlock = dialogueText
    ? (my
      ? "အသံသက်သက်သာ (အောက်ပါစကားပြောကို ဗီဒီယိုပေါ်တွင် စာတန်းထိုး / subtitle အဖြစ် လုံးဝမပြပါနှင့် — အသံဖြင့်သာပြောပါ):\nDIALOGUE:\n" + dialogueText
      : "SPOKEN AUDIO ONLY (NEVER display these spoken words as subtitles, captions, or on-screen text — voice audio only):\nDIALOGUE:\n" + dialogueText)
    : "DIALOGUE:\n" + (my ? "မပါ။" : "None.");
  const ending = scene.finalFrame?.trim() || scene.action?.trim() || (my ? "ဇာတ်ဝင်ခန်းအဆုံးအနေအထားကို ထိန်းပါ။" : "Hold the described final state.");
  const topNoSubtitlesOrMusic = my
    ? "ဗီဒီယိုထဲတွင် စာတန်းထိုး (subtitles)၊ caption၊ မျက်နှာပြင်စာသားနှင့် watermark လုံးဝမပါစေရ။ နောက်ခံတေးဂီတ (background music) နှင့် တီးလုံးများ လုံးဝမပါစေရ။ သန့်ရှင်းသော ရုပ်ရှင်မြင်ကွင်းနှင့် သဘာဝစကားပြော/ပတ်ဝန်းကျင်အသံ (SFX) သက်သက်သာ ထုတ်ပါ။"
    : "STRICTLY NO SUBTITLES, NO CAPTIONS, NO ON-SCREEN TEXT, NO WATERMARKS. STRICTLY NO BACKGROUND MUSIC, NO MUSICAL SCORE, NO INSTRUMENTAL TRACK. Clean full-bleed cinematic footage with natural spoken dialogue/voiceover and realistic ambient SFX only — never render any letters, words, Burmese script, subtitles, lower-thirds, or text overlays, and never add background music, songs, or instrumental tunes.";
  const avoidTerms = my
    ? "စာတန်းထိုးများ (subtitles), burned-in captions, မျက်နှာပြင်စာသား, lower-thirds, watermark, နောက်ခံတေးဂီတ, တီးလုံး, background music, musical score, instrumental track, BGM"
    : "subtitles, burned-in captions, closed captions, on-screen text, Burmese text overlays, lower-thirds, watermarks, background music, musical score, instrumental soundtrack, BGM, singing";
  const avoidParts = [board.globalNegativePrompt, scene.negativePrompt, avoidTerms]
    .map((part) => part?.trim())
    .filter(Boolean);
  return [
    topNoSubtitlesOrMusic,
    intro,
    "DURATION: " + duration + " seconds",
    options.aspectRatio ? aspectRatioDirection(options.aspectRatio, options.language, options.platform) : "",
    scene.openingFrame?.trim() ? "OPENING FRAME:\n" + scene.openingFrame : "",
    beats,
    untimedDirection ? "ADDITIONAL SCENE DETAIL:\n" + untimedDirection : "",
    "CAMERA:\n" + camera + ". " + (my ? "အဖွင့်ရိုက်ကွက်: " : "Opening shot size: ") + scene.shotSize + ". " + (my ? "အချိန်အပိုင်းအခြားထဲတွင် ရှုထောင့်ပြောင်း (cut) ဖော်ပြထားပါက ရုပ်ရှင်ဆန်ဆန် သဘာဝကျကျ ချိတ်ဆက်ဖြတ်ပြောင်းပြီး မဖော်ပြထားလျှင် ငြိမ်သက်အသေမထားဘဲ သဘာဝကျသော ကင်မရာလှုပ်ရှားမှုဖြင့် ဇာတ်ကောင်၊ ဝတ်စုံ၊ ပစ္စည်းနှင့် အလင်းတူညီမှုကို ထိန်းပါ။" : "Execute any motivated cut or angle shift specified in the timed beats cleanly on cue; otherwise drive purposeful continuous camera motion rather than a frozen static frame. Always preserve character identity, wardrobe, props, lighting and spatial continuity."),
    "CHARACTER CONTINUITY:\n" + continuity + "\n" + (my ? "Reference များ:" : "References:") + "\n" + options.references,
    (my ? "LOCATION & LOOK:" : "LOCATION & LOOK:") + "\n" + scene.visualDescription + "\n" + options.background + "\n" + board.visualBible + "\n" + (my ? "အလင်း: " : "Lighting: ") + scene.lighting + ". " + (my ? "ခံစားချက်: " : "Mood: ") + scene.mood,
    previous ? (my ? "ယခင် clip ၏ အဆုံးအနေအထား: " : "Incoming state from previous clip: ") + previous : "",
    incomingBridge ? (my ? "SCENE ချိတ်ဆက်မှု (အဝင်):\n" : "SCENE CONTINUITY BRIDGE (INCOMING):\n") + incomingBridge : "",
    "AUDIO:\n" + audio,
    dialogueBlock,
    "ENDING FRAME:\n" + ending + (outgoingBridge ? "\n" + outgoingBridge : ""),
    my ? "စာတန်းထိုး၊ caption၊ မျက်နှာပြင်စာသားနှင့် watermark မထည့်ပါနှင့်။ နောက်ခံတေးဂီတ၊ တီးလုံးနှင့် background music လုံးဝမထည့်ပါနှင့်။" : "No subtitles, on-screen text or watermarks. No background music, musical score, or instrumental tracks. Do not generate any captions, burned-in subtitles, lower-thirds, text overlays, or music.",
    my ? "ဇာတ်ကောင်အသစ်၊ ပစ္စည်းအသစ်၊ နေရာအသစ် သို့မဟုတ် dialog အသစ် မတီထွင်ပါနှင့်။" : "Do not invent character identities, actions, props, locations or dialogue.",
    "AVOID: " + avoidParts.join("; "),
    my ? "အဖွင့်အချိန်မှ အဆုံးအချိန်အထိ လှုပ်ရှားမှုဆက်စပ်မှုရှိပါစေ။" : "Preserve continuous action and the exact starting and ending states.",
  ].filter(Boolean).join("\n\n");
}

export const animationPromptTime = (scene: Scene) => stamp(Math.max(1, Math.round(scene.durationSeconds)));
