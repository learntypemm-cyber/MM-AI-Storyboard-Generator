import type { Language, Platform, VideoForm, VisualStyle } from "../types";
import type { UiLanguage } from "./i18n";

export type QuickBriefTemplateId =
  | "reels-story"
  | "product-ad"
  | "edu-3d"
  | "youtube-explainer";

export type QuickBriefTemplate = {
  id: QuickBriefTemplateId;
  badge: string;
  labelMy: string;
  labelEn: string;
  summaryMy: string;
  summaryEn: string;
  platform: Platform;
  aspectRatio: VideoForm["aspectRatio"];
  targetDuration: number;
  visualStyle: VisualStyle;
  language: Language;
  topicMy: string;
  topicEn: string;
  goalMy: string;
  goalEn: string;
  audienceMy: string;
  audienceEn: string;
  referenceNotesMy: string;
  referenceNotesEn: string;
};

export const QUICK_BRIEF_TEMPLATES: readonly QuickBriefTemplate[] = [
  {
    id: "reels-story",
    badge: "9:16 · 30s",
    labelMy: "Facebook Reels ဇာတ်လမ်းတို",
    labelEn: "Facebook Reels Short Story",
    summaryMy: "စိတ်ခံစားမှုနဲ့ ဇာတ်လမ်းအတို",
    summaryEn: "Emotional mini-story for mobile",
    platform: "Facebook Reels",
    aspectRatio: "9:16",
    targetDuration: 30,
    visualStyle: "Cinematic live action",
    language: "Burmese",
    topicMy:
      "မိုးရွာနေတဲ့ ညနေခင်းတစ်ခုမှာ လက်ဖက်ရည်ဆိုင်လေးထဲ ပြန်ဆုံတွေ့ကြတဲ့ သူငယ်ချင်းနှစ်ယောက်ရဲ့ နွေးထွေးတဲ့ ဇာတ်လမ်းတို",
    topicEn:
      "Two old friends unexpectedly reunite inside a warm, rain-streaked teashop at dusk and reconnect over a steaming cup of tea",
    goalMy: "ကြည့်ရှုသူတွေ ရင်ထဲနွေးထွေးသွားစေမယ့် Short story တစ်ပုဒ်ဖန်တီးရန်",
    goalEn: "Tell a heartfelt 30-second story that resonates emotionally on Reels",
    audienceMy: "Facebook Reels ကြည့်ရှုသူ လူငယ်များနှင့် မိသားစုပရိသတ်",
    audienceEn: "Social media viewers who enjoy relatable emotional short stories",
    referenceNotesMy: "Warm tungsten cafe lighting, Burmese teashop wooden table, ceramic teacups.",
    referenceNotesEn: "Warm tungsten cafe lighting, wooden teashop table, ceramic teacups.",
  },
  {
    id: "product-ad",
    badge: "9:16 · 30s",
    labelMy: "Product ကြော်ငြာ",
    labelEn: "Product Commercial",
    summaryMy: "ထုတ်ကုန်အသားပေး ကြော်ငြာတို",
    summaryEn: "High-impact vertical product spot",
    platform: "TikTok",
    aspectRatio: "9:16",
    targetDuration: 30,
    visualStyle: "Fast-paced social video",
    language: "Burmese",
    topicMy:
      "မနက်ခင်း အလုပ်သွားခါနီး ၁ မိနစ်အတွင်း အသားအရေ ကြည်လင်စိုပြေစေတဲ့ Herbal Vitamin C Serum ထုတ်ကုန်ကြော်ငြာ",
    topicEn:
      "Morning skincare routine showcasing a sleek glass bottle of Herbal Vitamin C Serum giving instant fresh glow before work",
    goalMy: "ထုတ်ကုန်၏ ထူးခြားချက်နှင့် အသုံးပြုပုံကို ရှင်းရှင်းလင်းလင်း ဆွဲဆောင်ပြသရန်",
    goalEn: "Highlight product texture, morning benefit, and boost purchase interest",
    audienceMy: "အလှအပနဲ့ Skincare စိတ်ဝင်စားသူ TikTok / Reels ပရိသတ်",
    audienceEn: "Skincare shoppers watching TikTok and Reels product reviews",
    referenceNotesMy: "Clear amber glass dropper bottle product prop, soft morning sunlight, clean vanity countertop.",
    referenceNotesEn: "Clear amber glass dropper bottle prop, bright morning sunlight, clean vanity countertop.",
  },
  {
    id: "edu-3d",
    badge: "9:16 · 45s",
    labelMy: "3D ပညာပေး",
    labelEn: "3D Educational",
    summaryMy: "နားလည်လွယ်တဲ့ 3D Animation ရှင်းပြချက်",
    summaryEn: "Visual 3D explainer animation",
    platform: "YouTube Shorts",
    aspectRatio: "9:16",
    targetDuration: 45,
    visualStyle: "3D animation",
    language: "Burmese",
    topicMy:
      "နေ့စဉ် ရေလုံလောက်အောင် သောက်ခြင်းက ဦးနှောက်နဲ့ ခန္ဓာကိုယ်စွမ်းအင်ကို ဘယ်လိုကူညီပေးသလဲဆိုတာ 3D ဇာတ်ကောင်လေးနဲ့ ရှင်းပြခြင်း",
    topicEn:
      "A cute stylized 3D guide showing how drinking enough water each day energizes brain focus, circulation, and cellular vitality",
    goalMy: "ကျန်းမာရေးဗဟုသုတကို 3D ရုပ်ပုံများဖြင့် လွယ်ကူစွာ နားလည်စေရန်",
    goalEn: "Explain hydration science simply with clear 3D visual metaphors",
    audienceMy: "ကျန်းမာရေးနဲ့ ဗဟုသုတ ရှာဖွေသူများ",
    audienceEn: "General audiences learning health and science habits on Shorts",
    referenceNotesMy: "Friendly stylized 3D character guide, glowing blue water droplets, clean pastel studio environment.",
    referenceNotesEn: "Friendly stylized 3D character guide, glowing clean water droplets, bright stylized studio.",
  },
  {
    id: "youtube-explainer",
    badge: "16:9 · 60s",
    labelMy: "YouTube ရှင်းလင်းတင်ဆက်မှု",
    labelEn: "YouTube Explainer",
    summaryMy: "Presenter ဦးဆောင် ရှင်းလင်းချက်",
    summaryEn: "Widescreen host & cutaway explainer",
    platform: "YouTube",
    aspectRatio: "16:9",
    targetDuration: 60,
    visualStyle: "Presenter-led",
    language: "Burmese",
    topicMy:
      "AI Video Tools များကို အသုံးပြုပြီး တစ်ယောက်တည်း ဝင်ငွေရ Content များ ဖန်တီးနိုင်မည့် လက်တွေ့အဆင့် ၃ ဆင့် လမ်းညွှန်",
    topicEn:
      "A practical 3-step creator guide showing how a solo filmmaker plans, prompts, and edits consistent AI short videos from a home studio",
    goalMy: "တင်ဆက်သူ ဦးဆောင်၍ လက်တွေ့အဆင့်များကို စနစ်တကျ ရှင်းပြပေးရန်",
    goalEn: "Teach a structured 3-step creative workflow clearly on widescreen YouTube",
    audienceMy: "Content Creator များနှင့် Online လုပ်ငန်းရှင်များ",
    audienceEn: "Aspiring content creators and solo digital marketers",
    referenceNotesMy: "Creator host in cozy modern desk studio with soft rim light and clean minimal bookshelf backdrop.",
    referenceNotesEn: "Creator host in cozy modern desk studio with soft rim light and clean minimal bookshelf backdrop.",
  },
] as const;

export function applyBriefTemplate(
  currentForm: VideoForm,
  templateId: QuickBriefTemplateId,
  uiLang: UiLanguage,
): VideoForm {
  const template = QUICK_BRIEF_TEMPLATES.find((item) => item.id === templateId);
  if (!template) return currentForm;
  const useMy = uiLang === "my";
  return {
    ...currentForm,
    topic: useMy ? template.topicMy : template.topicEn,
    goal: useMy ? template.goalMy : template.goalEn,
    audience: useMy ? template.audienceMy : template.audienceEn,
    platform: template.platform,
    aspectRatio: template.aspectRatio,
    targetDuration: template.targetDuration,
    visualStyle: template.visualStyle,
    language: template.language,
    referenceNotes: useMy ? template.referenceNotesMy : template.referenceNotesEn,
    // Preserve user-uploaded reference images across template selection.
    referenceImages: currentForm.referenceImages,
  };
}
