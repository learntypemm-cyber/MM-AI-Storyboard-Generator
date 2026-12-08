import type { FlowModel, GenerationMode, SavedStylePreset, VideoForm, VisualStyle } from "../types";
import type { UiLanguage } from "./i18n";

export type VisualSubStyle = {
  id: string;
  parent: VisualStyle;
  labelEn: string;
  labelMy: string;
  hintEn: string;
  hintMy: string;
  promptDirectiveEn: string;
  promptDirectiveMy: string;
};

export const VISUAL_SUB_STYLES: readonly VisualSubStyle[] = [
  // 1. 2D motion graphics
  {
    id: "2d-flat-vector",
    parent: "2D motion graphics",
    labelEn: "Flat Vector Explainer",
    labelMy: "Flat Vector ရှင်းပြပုံစံ",
    hintEn: "Clean geometric shapes, solid fills & crisp motion",
    hintMy: "သန့်ရှင်းသော vector ပုံသဏ္ဌာန်နှင့် ရှင်းပြပုံစံ",
    promptDirectiveEn: "Flat 2D vector motion graphics style, clean geometric shapes, crisp solid color fills, subtle layered shading, smooth easing curves, uncluttered negative space.",
    promptDirectiveMy: "သန့်ရှင်းပြတ်သားသော Flat 2D vector ဂရပ်ဖစ်ပုံစံ၊ ညီညာသော အရောင်ပြားများနှင့် ချောမွေ့သော လှုပ်ရှားမှု",
  },
  {
    id: "2d-character-cartoon",
    parent: "2D motion graphics",
    labelEn: "2D Character Storytelling",
    labelMy: "ဇာတ်ကောင်ပါ 2D ကာတွန်း",
    hintEn: "Expressive 2D illustrated characters & cel shading",
    hintMy: "အမူအရာပီပြင်သော 2D ကာတွန်းဇာတ်ကောင် ပုံပြောပုံစံ",
    promptDirectiveEn: "2D character-driven cartoon animation, expressive inked linework, cohesive cel shading, warm storybook framing, fluid character body language.",
    promptDirectiveMy: "အမူအရာပီပြင်သော 2D ကာတွန်းဇာတ်ကောင်များ၊ သေသပ်သော မျဉ်းကြောင်းနှင့် cel shading ပုံစံ",
  },
  {
    id: "2d-isometric-tech",
    parent: "2D motion graphics",
    labelEn: "Isometric Tech & Data",
    labelMy: "Isometric နည်းပညာပုံစံ",
    hintEn: "3/4 isometric perspective, clean modular blocks",
    hintMy: "စောင်းမြင်ကွင်း 3/4 isometric နည်းပညာ ရှင်းပြပုံစံ",
    promptDirectiveEn: "Crisp 3/4 isometric 2D motion design, modular geometric blocks, clean architectural/tech metaphor visuals without tiny illegible UI text, cool crisp rim accents.",
    promptDirectiveMy: "3/4 စောင်းမြင်ကွင်း Isometric 2D ဂရပ်ဖစ်၊ သပ်ရပ်သော နည်းပညာပုံစံတုံးများ",
  },
  {
    id: "2d-whiteboard-sketch",
    parent: "2D motion graphics",
    labelEn: "Whiteboard & Sketch",
    labelMy: "လက်ဆွဲ / Whiteboard ပုံစံ",
    hintEn: "Hand-drawn ink strokes on clean textured board",
    hintMy: "စက္ကူ/ဘုတ်ပေါ် လက်နဲ့ဆွဲပြသည့် သင်ခန်းစာပုံစံ",
    promptDirectiveEn: "Hand-drawn 2D sketch illustration style, crisp dark ink outlines and selective warm marker accents on matte off-white paper texture, tactile drawing rhythm.",
    promptDirectiveMy: "စက္ကူဖြူပေါ်တွင် မှင်နက်နှင့် ရောင်စုံမာကာတို့ဖြင့် လက်ဆွဲပုံဖော်ထားသော 2D ပုံစံ",
  },
  {
    id: "2d-paper-cutout",
    parent: "2D motion graphics",
    labelEn: "Paper Cutout Collage",
    labelMy: "စက္ကူညှပ် Collage ပုံစံ",
    hintEn: "Tactile craft paper layers & soft physical shadows",
    hintMy: "စက္ကူအလွှာလိုက် ညှပ်ကပ်ထားသည့် လက်မှုပုံစံ",
    promptDirectiveEn: "Tactile 2D paper-cutout collage aesthetic, layered textured craft cardstock planes, soft physical drop shadows between depth layers, warm handmade stop-motion feel.",
    promptDirectiveMy: "စက္ကူအထူအလွှာလိုက် ညှပ်ကပ်ထားသော Collage 2D ပုံစံနှင့် သဘာဝအရိပ်နု",
  },
  {
    id: "2d-anime-editorial",
    parent: "2D motion graphics",
    labelEn: "2D Anime / Illustrated",
    labelMy: "2D Anime / ပန်းချီဇာတ်လမ်း",
    hintEn: "Cel-shaded anime linework & painted backgrounds",
    hintMy: "Anime ဆန် 2D လိုင်းအနုပညာနှင့် ပန်းချီနောက်ခံ",
    promptDirectiveEn: "Cinematic 2D anime / illustrated drama style, crisp expressive cel-shaded linework, richly painted atmospheric backgrounds, dramatic rim light and wind/light particles.",
    promptDirectiveMy: "ရုပ်ရှင်ဆန်သော 2D Anime ပုံစံ၊ ပန်းချီနောက်ခံအလှနှင့် အလင်းအမှောင် အနုပညာ",
  },

  // 2. Realistic tutorial
  {
    id: "tut-studio-desk",
    parent: "Realistic tutorial",
    labelEn: "Bright Studio Desk",
    labelMy: "Studio စားပွဲ (အလင်းရှင်း)",
    hintEn: "Clean diffused key light, tidy modern workspace",
    hintMy: "အလင်းညီညာသန့်ရှင်းသော ခေတ်မီစားပွဲပုံစံ",
    promptDirectiveEn: "Realistic clean studio tutorial aesthetic, soft diffused key light, tidy modern desk setup, crisp foreground focus with natural shallow depth of field.",
    promptDirectiveMy: "အလင်းရှင်းလင်းသန့်ရှင်းသော ခေတ်မီ Studio စားပွဲတင် လမ်းညွှန်ပုံစံ",
  },
  {
    id: "tut-cozy-home",
    parent: "Realistic tutorial",
    labelEn: "Warm Cozy Home / Cafe",
    labelMy: "နွေးထွေးသော အိမ်/ဆိုင်ပုံစံ",
    hintEn: "Warm practical lamps, natural wood & lived-in mood",
    hintMy: "မီးအိမ်နွေးနွေးနှင့် သဘာဝကျသော အိမ်/ကော်ဖီဆိုင်ပုံစံ",
    promptDirectiveEn: "Realistic cozy indoor tutorial lifestyle look, warm tungsten practical lamp glow, natural wood grain surfaces, inviting lived-in room atmosphere.",
    promptDirectiveMy: "နွေးထွေးသော မီးရောင်၊ သဘာဝသစ်သားစားပွဲနှင့် နေချင်စဖွယ် အိမ်တွင်းပုံစံ",
  },
  {
    id: "tut-overhead-hands",
    parent: "Realistic tutorial",
    labelEn: "Overhead Hands-On Demo",
    labelMy: "အပေါ်စီး လက်တွေ့ပြသမှု",
    hintEn: "Top-down 90° flat-lay showing crisp hand steps",
    hintMy: "အပေါ်တည့်တည့်မှ လက်လှုပ်ရှားမှု အဆင့်လိုက်ပြသမှု",
    promptDirectiveEn: "Realistic overhead flat-lay / high-angle hands-on tutorial cinematography, even overhead softbox lighting, crisp tactile details on tools, ingredients, or product in hand.",
    promptDirectiveMy: "အပေါ်တည့်တည့်မှ လက်လှုပ်ရှားမှုနှင့် ပစ္စည်းအသေးစိတ်ကို ပြတ်သားစွာ ပြသသောပုံစံ",
  },
  {
    id: "tut-tech-minimal",
    parent: "Realistic tutorial",
    labelEn: "Minimalist Tech Bench",
    labelMy: "Minimalist Tech စားပွဲ",
    hintEn: "Neutral slate/stone desk, sleek product speculars",
    hintMy: "မီးခိုး/ကျောက်သား စားပွဲပေါ် ထုတ်ကုန်အသားပေးပုံစံ",
    promptDirectiveEn: "Minimalist realistic tech review studio aesthetic, neutral matte slate tabletop, controlled softbox edge reflections on metal and glass, crisp uncluttered frame.",
    promptDirectiveMy: "သပ်ရပ်ရိုးရှင်းသော မီးခိုးရောင်စားပွဲနှင့် ခေတ်မီနည်းပညာ ထုတ်ကုန်အသားပေးပုံစံ",
  },
  {
    id: "tut-outdoor-natural",
    parent: "Realistic tutorial",
    labelEn: "Natural Daylight Outdoor",
    labelMy: "သဘာဝနေရောင် ပြင်ပပုံစံ",
    hintEn: "Open-shade daylight, real outdoor depth & realism",
    hintMy: "သဘာဝနေရောင်အောက် ပြင်ပလက်တွေ့ရိုက်ချက်",
    promptDirectiveEn: "Authentic outdoor natural-daylight tutorial look, soft open-shade skin/surface illumination, real environmental depth and crisp realistic textures.",
    promptDirectiveMy: "သဘာဝနေရောင်အောက် ပြင်ပပတ်ဝန်းကျင်တွင် လက်တွေ့ကျကျ ပြသသောပုံစံ",
  },
  {
    id: "tut-kitchen-craft",
    parent: "Realistic tutorial",
    labelEn: "Culinary / Craft Bench",
    labelMy: "မီးဖိုချောင် / လက်မှုပုံစံ",
    hintEn: "Appetizing close textures, steam & warm backlight",
    hintMy: "အစားအသောက်/လက်မှု အသေးစိတ်နှင့် နွေးထွေးအလင်း",
    promptDirectiveEn: "Realistic culinary/craft workshop photography, crisp tactile textures, soft morning window backlight catching steam or craft dust, shallow macro focus.",
    promptDirectiveMy: "အစားအသောက်နှင့် လက်မှုပစ္စည်း အသားကို အနီးကပ်ပီပြင်စွာ ပြသသောပုံစံ",
  },

  // 3. Cinematic live action
  {
    id: "cin-warm-drama",
    parent: "Cinematic live action",
    labelEn: "Warm Anamorphic Drama",
    labelMy: "နွေးထွေးသော ရုပ်ရှင်ဇာတ်လမ်း",
    hintEn: "35mm anamorphic bokeh, golden key light & grain",
    hintMy: "35mm ရုပ်ရှင်မှန်ဘီလူး၊ ရွှေရောင်အလင်းနှင့် နူးညံ့သော bokeh",
    promptDirectiveEn: "35mm anamorphic live-action cinema aesthetic, warm golden key lighting, rich filmic shadow contrast, creamy optical bokeh and subtle organic film grain.",
    promptDirectiveMy: "35mm ရုပ်ရှင်ဆန်သော မှန်ဘီလူးအနက်၊ နွေးထွေးရွှေရောင်အလင်းနှင့် ရုပ်ရှင်အရောင်",
  },
  {
    id: "cin-moody-noir",
    parent: "Cinematic live action",
    labelEn: "Moody Chiaroscuro",
    labelMy: "အလင်းအမှောင်ပြင်း ရင်ခုန်ဖွယ်",
    hintEn: "Low-key window beams, deep shadows & suspense",
    hintMy: "အရိပ်နက်နက်နှင့် ပြတင်းပေါက်အလင်းတန်း ရင်ခုန်စရာပုံစံ",
    promptDirectiveEn: "Moody low-key dramatic cinema lighting, crisp directional window light beams cutting through subtle haze, deep rich shadows, cool slate vs warm tungsten tension.",
    promptDirectiveMy: "အလင်းအမှောင်ပြတ်သားသော low-key ရုပ်ရှင်အလင်းနှင့် စိတ်လှုပ်ရှားဖွယ် ခံစားချက်",
  },
  {
    id: "cin-documentary",
    parent: "Cinematic live action",
    labelEn: "Naturalistic Documentary",
    labelMy: "သဘာဝဆန် Documentary",
    hintEn: "Candid 35mm handheld realism & practical light",
    hintMy: "လက်တွေ့ဘဝနှင့် အနီးစပ်ဆုံး မှတ်တမ်းရုပ်ရှင်ပုံစံ",
    promptDirectiveEn: "Naturalistic observational documentary film style, subtle authentic handheld 35mm cadence, available practical lighting, candid unpolished human textures.",
    promptDirectiveMy: "လက်တွေ့ဘဝနှင့် အနီးစပ်ဆုံး သဘာဝအလင်းသုံး Documentary ရိုက်ချက်ပုံစံ",
  },
  {
    id: "cin-golden-lifestyle",
    parent: "Cinematic live action",
    labelEn: "Golden-Hour Editorial",
    labelMy: "နေဝင်ချိန် Editorial ပုံစံ",
    hintEn: "Airy sunlit rim glow, poetic shallow focus",
    hintMy: "နေရောင်ခြည်နွေးနွေး နောက်ခံအလင်းနှင့် ကဗျာဆန်ပုံစံ",
    promptDirectiveEn: "Sun-drenched editorial live-action film style, warm golden-hour rim illumination, airy natural skin tones, gentle lens flare restraint, lyrical shallow focus.",
    promptDirectiveMy: "နေဝင်ဆည်းဆာ ရွှေရောင်အလင်းနုနှင့် ခေတ်မီ Editorial ရုပ်ရှင်ပုံစံ",
  },
  {
    id: "cin-commercial-macro",
    parent: "Cinematic live action",
    labelEn: "Luxury Commercial Macro",
    labelMy: "ကြော်ငြာအဆင့် Macro",
    hintEn: "Ultra-crisp commercial prime & dramatic speculars",
    hintMy: "ကြော်ငြာအဆင့် ပြတ်သားသော အနီးကပ်ပုံရိပ်",
    promptDirectiveEn: "High-end commercial cinema photography, razor-sharp macro prime lens focus, sculpted studio rim highlights on glass/liquid/metal, ultra-clean slow-motion texture.",
    promptDirectiveMy: "အဆင့်မြင့် ကြော်ငြာရုပ်ရှင်ဆန်သော Macro အနီးကပ်အလင်းနှင့် အရောင်တောက်ပမှု",
  },
  {
    id: "cin-neon-night",
    parent: "Cinematic live action",
    labelEn: "Urban Rain & Night Glow",
    labelMy: "ညဘက် မြို့ပြမီးရောင်စုံ",
    hintEn: "Wet street reflections & warm/cool night contrast",
    hintMy: "မိုးစိုလမ်းမပေါ်က ညဘက်မြို့ပြမီးရောင် ရောင်ပြန်",
    promptDirectiveEn: "Atmospheric urban night live-action cinematography, rain-slick asphalt reflections, warm shopfront tungsten vs deep cool night indigo fill, rich depth.",
    promptDirectiveMy: "မိုးစိုနေသော ညဘက်မြို့ပြလမ်းမနှင့် နွေး/အေး မီးရောင်စုံ ရုပ်ရှင်ပုံစံ",
  },

  // 4. 3D animation
  {
    id: "3d-pixar-stylized",
    parent: "3D animation",
    labelEn: "Stylized Feature 3D",
    labelMy: "Pixar ဆန် 3D ဇာတ်ကောင်",
    hintEn: "Appealing stylized characters & warm global light",
    hintMy: "ချစ်စရာကောင်းသော 3D ဇာတ်ကောင်နှင့် နွေးထွေးအလင်း",
    promptDirectiveEn: "High-budget stylized 3D animated feature film look, appealing rounded character proportions, warm subsurface skin scattering, tactile fabric/hair grooming, soft GI bounce light.",
    promptDirectiveMy: "အရည်အသွေးမြင့် Feature 3D ကာတွန်းရုပ်ရှင်ဆန် ဇာတ်ကောင်နှင့် နွေးထွေးသော အလင်း",
  },
  {
    id: "3d-claymation",
    parent: "3D animation",
    labelEn: "Claymation / Stop-Motion",
    labelMy: "ရွှံ့စေး / Stop-Motion ပုံစံ",
    hintEn: "Handcrafted sculpted clay textures & miniature light",
    hintMy: "လက်ဖြင့်ပုံဖော်ထားသော ရွှံ့စေး/Stop-Motion လက်ရာ",
    promptDirectiveEn: "Tactile handcrafted claymation / miniature stop-motion style, subtle sculpted matte clay surface imperfections, soft miniature studio lighting, charming handmade scale.",
    promptDirectiveMy: "လက်ဖြင့်ဆုပ်နယ်ထားသလို ရွှံ့စေးအသားနှင့် ချစ်စရာ Miniature Stop-Motion ပုံစံ",
  },
  {
    id: "3d-clean-product",
    parent: "3D animation",
    labelEn: "Sleek 3D Product & UI",
    labelMy: "သပ်ရပ်သော 3D Product",
    hintEn: "Smooth ceramic, frosted glass & architectural light",
    hintMy: "ချောမွေ့သော ဖန်/ကြွေ/သတ္တု 3D ထုတ်ကုန်ပုံစံ",
    promptDirectiveEn: "Sleek modern 3D motion product render aesthetic, matte ceramic, brushed aluminum and frosted glass shaders, clean cyclorama studio lighting, architectural smoothness.",
    promptDirectiveMy: "ခေတ်မီ ဖန်/ကြွေ/သတ္တု အသားအရည်များဖြင့် သပ်ရပ်သော 3D Product ပုံစံ",
  },
  {
    id: "3d-toy-diorama",
    parent: "3D animation",
    labelEn: "Miniature Toy Diorama",
    labelMy: "3D Miniature ကမ္ဘာငယ်",
    hintEn: "Tilt-shift miniature sets, matte wood & vinyl look",
    hintMy: "ကစားစရာမြို့ငယ်လေးလို 3D Tilt-shift Diorama ပုံစံ",
    promptDirectiveEn: "Charming 3D isometric miniature diorama aesthetic, tilt-shift shallow depth, matte painted wood and soft vinyl toy materials, bright cheerful bounced illumination.",
    promptDirectiveMy: "Tilt-shift မြင်ကွင်းဖြင့် ချစ်စရာ 3D ကစားစရာ ကမ္ဘာငယ် Diorama ပုံစံ",
  },
  {
    id: "3d-unreal-cinematic",
    parent: "3D animation",
    labelEn: "Hyper-Real 3D Cinema",
    labelMy: "သရုပ်မှန်နီးပါး 3D ရုပ်ရှင်",
    hintEn: "Photoreal PBR textures, volumetric light shafts",
    hintMy: "သဘာဝနှင့်နီးစပ်သော 3D အသားအရည်နှင့် အလင်းတန်း",
    promptDirectiveEn: "Hyper-realistic cinematic 3D CGI look, detailed PBR surface weathering, atmospheric volumetric light shafts, realistic physical camera lens depth.",
    promptDirectiveMy: "သဘာဝနီးပါး PBR အသားအရည်နှင့် ရုပ်ရှင်အလင်းတန်းများပါသော 3D CGI ပုံစံ",
  },
  {
    id: "3d-lowpoly-playful",
    parent: "3D animation",
    labelEn: "Crisp Low-Poly Stylized",
    labelMy: "Low-Poly / ဂိမ်းဆန် 3D",
    hintEn: "Faceted geometric planes & bold curated colors",
    hintMy: "ထောင့်ချိုးဂျီသြမေတြီ 3D နှင့် တောက်ပသော အရောင်တုံးများ",
    promptDirectiveEn: "Playful stylized low-poly 3D art direction, clean faceted geometric planes, vibrant curated color blocking, crisp directional rim lighting.",
    promptDirectiveMy: "ထောင့်ချိုးပုံသဏ္ဌာန်များနှင့် တောက်ပသောအရောင်များသုံးသည့် Low-Poly 3D ပုံစံ",
  },

  // 5. Presenter-led
  {
    id: "pres-desk-creator",
    parent: "Presenter-led",
    labelEn: "Modern Creator Studio",
    labelMy: "ခေတ်မီ Creator Studio",
    hintEn: "Desk host, warm rim accent & clean bokeh shelf",
    hintMy: "စားပွဲတင် တင်ဆက်သူ၊ နောက်ခံအလင်းနုနှင့် bokeh",
    promptDirectiveEn: "Polished home creator studio presenter look, soft key light on host face, subtle warm practical accent lamp in clean out-of-focus bookshelf background.",
    promptDirectiveMy: "ခေတ်မီ Studio စားပွဲတွင် တင်ဆက်သူ ဦးဆောင်ပြောကြားသော ပုံစံ",
  },
  {
    id: "pres-walk-talk",
    parent: "Presenter-led",
    labelEn: "Walk & Talk Dynamic",
    labelMy: "လမ်းလျှောက်ရင်း တင်ဆက်မှု",
    hintEn: "Smooth gimbal tracking through live environment",
    hintMy: "Gimbal ဖြင့် လမ်းလျှောက်ရင်း ရိုက်ကူးတင်ဆက်ပုံစံ",
    promptDirectiveEn: "Energetic walk-and-talk presenter style, smooth gimbal tracking movement keeping host crisp against moving natural environment parallax.",
    promptDirectiveMy: "လမ်းလျှောက်ရင်း ပြင်ပ/ပတ်ဝန်းကျင်အလှနှင့် တွဲဖက်တင်ဆက်သော ပုံစံ",
  },
  {
    id: "pres-podcast-set",
    parent: "Presenter-led",
    labelEn: "Warm Podcast / Interview",
    labelMy: "Podcast / စကားဝိုင်း Studio",
    hintEn: "Moody acoustic lounge, 3/4 rim light & depth",
    hintMy: "Podcast စားပွဲ၊ နွေးထွေးအလင်းနှင့် 3/4 ထောင့်ရိုက်ချက်",
    promptDirectiveEn: "Warm editorial podcast / talk-show studio look, dark acoustic wood backdrop, flattering soft key + warm rim light, dynamic 3/4 conversational framing.",
    promptDirectiveMy: "စကားဝိုင်း/Podcast Studio အလင်းအမှောင်နှင့် ရင်းနှီးပွင့်လင်းသော ရိုက်ချက်",
  },
  {
    id: "pres-whiteboard-teacher",
    parent: "Presenter-led",
    labelEn: "Educator / Visual Coach",
    labelMy: "ဆရာ / ရှင်းပြတင်ဆက်သူ",
    hintEn: "Approachable teacher beside clean visual props",
    hintMy: "သင်ကြားရေးပစ္စည်းများနှင့် ရှင်းလင်းတင်ဆက်သူပုံစံ",
    promptDirectiveEn: "Bright approachable educator-presenter framing, host interacting naturally with clean physical props or uncluttered visual models (no tiny unreadable text).",
    promptDirectiveMy: "အလင်းကောင်းပြီး သင်ထောက်ကူပစ္စည်းများဖြင့် ရှင်းပြတင်ဆက်သော ပုံစံ",
  },
  {
    id: "pres-field-reporter",
    parent: "Presenter-led",
    labelEn: "On-Location Field Host",
    labelMy: "ပြင်ပနေရာစစ် တင်ဆက်သူ",
    hintEn: "Authentic on-site storytelling & wide context",
    hintMy: "ဖြစ်ရပ်နေရာအစစ်တွင် တင်ဆက်ပြသသော Documentary ပုံစံ",
    promptDirectiveEn: "Authentic on-location field presenter look, crisp natural outdoor/interior daylight balancing host and real surrounding environment context.",
    promptDirectiveMy: "ပြင်ပနေရာအစစ်အမှန်တွင် ပတ်ဝန်းကျင်နှင့်တွဲဖက် တင်ဆက်သော ပုံစံ",
  },

  // 6. Fast-paced social video
  {
    id: "soc-ugc-authentic",
    parent: "Fast-paced social video",
    labelEn: "Authentic Handheld UGC",
    labelMy: "သဘာဝ Handheld UGC ပုံစံ",
    hintEn: "Immediate close-up energy & relatable phone feel",
    hintMy: "လက်ကိုင်ဖုန်းဖြင့် ရိုက်သလို ရင်းနှီးသွက်လက်သောပုံစံ",
    promptDirectiveEn: "Authentic creator-shot UGC vertical social look, lively subtle handheld energy, immediate close-up eye contact, bright natural everyday setting.",
    promptDirectiveMy: "နေ့စဉ်ဘဝထဲကလို ရင်းနှီးသွက်လက်သော Handheld UGC Social ပုံစံ",
  },
  {
    id: "soc-ad-punchy",
    parent: "Fast-paced social video",
    labelEn: "High-Impact Hook Ad",
    labelMy: "အမြန်ဆွဲဆောင် ကြော်ငြာ",
    hintEn: "Bold lighting contrast & snappy whip/zoom cuts",
    hintMy: "အလင်းအရောင်ထင်းရှားပြီး အမြန်ဆွဲဆောင်သော ကြော်ငြာပုံစံ",
    promptDirectiveEn: "High-impact scroll-stopping social commercial style, bold crisp lighting contrast, dynamic push-in / match-cut momentum, vivid focal product separation.",
    promptDirectiveMy: "ပထမစက္ကန့်မှာတင် မျက်စိကျစေမည့် အရောင်ထင်းပြီး သွက်လက်သော ကြော်ငြာပုံစံ",
  },
  {
    id: "soc-montage-lifestyle",
    parent: "Fast-paced social video",
    labelEn: "Aesthetic Quick Montage",
    labelMy: "Aesthetic အမြန်ဖြတ်တောက်",
    hintEn: "Curated warm/cool color grade & tactile rhythm",
    hintMy: "အရောင်လှပပြီး စည်းချက်ကျကျ အမြန်ကူးပြောင်းမှု",
    promptDirectiveEn: "Aesthetic fast-cut lifestyle reel style, curated cohesive color grading, crisp sensory close-up inserts, rhythmic kinetic match-cuts.",
    promptDirectiveMy: "အရောင်စပ်ဟပ်မှုလှပပြီး စည်းချက်မြန်မြန် ဖြတ်တောက်ထားသော Aesthetic ပုံစံ",
  },
  {
    id: "soc-street-interview",
    parent: "Fast-paced social video",
    labelEn: "Street / Dynamic Reaction",
    labelMy: "လမ်းမပေါ် / အမြန်တုံ့ပြန်မှု",
    hintEn: "Lively urban energy & brisk shoulder tracking",
    hintMy: "မြို့ပြလမ်းမပေါ်က သွက်လက်မြန်ဆန်သော ရိုက်ချက်",
    promptDirectiveEn: "Vibrant urban street social video energy, brisk shoulder-level handheld movement, crisp natural daylight, expressive reaction close-ups.",
    promptDirectiveMy: "လမ်းမပေါ်/မြို့ပြပတ်ဝန်းကျင်တွင် သွက်လက်စွာ ရိုက်ကူးသော Social ပုံစံ",
  },
  {
    id: "soc-before-after",
    parent: "Fast-paced social video",
    labelEn: "Before / After Reveal",
    labelMy: "Before / After ပြောင်းလဲမှု",
    hintEn: "Clear problem-to-polish lighting & contrast shift",
    hintMy: "မတိုင်ခင်နှင့် ပြီးနောက် ပြတ်သားစွာ နှိုင်းယှဉ်ပြသမှု",
    promptDirectiveEn: "Dramatic before-and-after transformation social style, stark visual contrast between cluttered/dim problem state and bright crisp polished payoff.",
    promptDirectiveMy: "မတိုင်ခင်အခြေအနေနှင့် ပြောင်းလဲပြီးနောက် ရလဒ်ကို သိသာစွာ ပြသသောပုံစံ",
  },
] as const;

export function getSubStylesFor(mainStyle: VisualStyle): VisualSubStyle[] {
  return VISUAL_SUB_STYLES.filter((item) => item.parent === mainStyle);
}

export function findSubStyle(mainStyle: VisualStyle, subStyleId?: string): VisualSubStyle | undefined {
  if (!subStyleId || subStyleId === "custom") return undefined;
  return VISUAL_SUB_STYLES.find((item) => item.id === subStyleId && item.parent === mainStyle);
}

export function normalizeVisualSubStyle(mainStyle: VisualStyle, subStyleId?: string): string | undefined {
  const clean = subStyleId?.trim();
  if (!clean) return undefined;
  if (clean === "custom") return "custom";
  return findSubStyle(mainStyle, clean)?.id;
}

export type ResolvedVisualStyleSummary = {
  mainStyle: VisualStyle;
  subStyleId?: string;
  subStyle?: VisualSubStyle;
  customStyle: string;
  lockedVisualBible: string;
  /** Concise style phrase suitable for English image/video prompts */
  englishPromptStyle: string;
  /** Concise style phrase suitable for Burmese image/video prompts */
  myanmarPromptStyle: string;
  /** Combined multi-line guidance injected into LLM system/prompt requests */
  combinedPromptRule: string;
};

const MAIN_STYLE_MYANMAR: Record<VisualStyle, string> = {
  "Realistic tutorial": "လက်တွေ့ဆန်သော သင်ခန်းစာဗီဒီယိုပုံစံ",
  "Cinematic live action": "ရုပ်ရှင်ဆန်သော လက်တွေ့ရိုက်ကူးမှုပုံစံ",
  "3D animation": "အရည်အသွေးမြင့် 3D ကာတွန်းပုံစံ",
  "2D motion graphics": "2D motion graphics ပုံစံ",
  "Presenter-led": "တင်ဆက်သူဦးဆောင်သော ဗီဒီယိုပုံစံ",
  "Fast-paced social video": "လျင်မြန်သွက်လက်သော လူမှုကွန်ရက်ဗီဒီယိုပုံစံ",
};

export function resolveVisualStyleSummary(
  form: Pick<VideoForm, "visualStyle" | "visualSubStyle" | "customVisualStyle" | "lockedVisualBible">,
): ResolvedVisualStyleSummary {
  const subStyle = findSubStyle(form.visualStyle, form.visualSubStyle);
  const customStyle = (form.customVisualStyle || "").trim();
  const lockedVisualBible = (form.lockedVisualBible || "").trim();

  const englishParts: string[] = [
    form.visualStyle === "3D animation" && !subStyle
      ? "3D Pixar/Disney animation style, warm color palette, high-detail smooth glossy 3D render, expressive skin and hair"
      : form.visualStyle,
  ];
  if (subStyle) {
    englishParts.push(`${subStyle.labelEn} — ${subStyle.promptDirectiveEn}`);
  }
  if (customStyle) {
    englishParts.push(`Custom style look: ${customStyle}`);
  }
  if (lockedVisualBible) {
    englishParts.push(`Channel Style Lock DNA: ${lockedVisualBible}`);
  }

  const myanmarParts: string[] = [MAIN_STYLE_MYANMAR[form.visualStyle] || form.visualStyle];
  if (subStyle) {
    myanmarParts.push(`${subStyle.labelMy} (${subStyle.promptDirectiveMy})`);
  }
  if (customStyle) {
    myanmarParts.push(`ကိုယ်ပိုင်စတိုင်: ${customStyle}`);
  }
  if (lockedVisualBible) {
    myanmarParts.push(`ပုံသေသတ်မှတ်ထားသော Channel Visual DNA: ${lockedVisualBible}`);
  }

  const ruleLines: string[] = [
    `MAIN VISUAL STYLE: ${form.visualStyle}`,
    subStyle ? `SUB-STYLE: ${subStyle.labelEn} — ${subStyle.promptDirectiveEn}` : "",
    customStyle ? `CUSTOM VISUAL STYLE LOOK (apply across every scene & reference): ${customStyle}` : "",
    lockedVisualBible
      ? `LOCKED CHANNEL STYLE DNA / VISUAL BIBLE (MANDATORY — preserve exact color palette, lighting, texture, rendering rules & atmosphere consistently across scenes while adapting only subjects/actions to the new topic): ${lockedVisualBible}`
      : "",
  ].filter(Boolean);

  return {
    mainStyle: form.visualStyle,
    subStyleId: form.visualSubStyle === "custom" ? "custom" : subStyle?.id,
    subStyle,
    customStyle,
    lockedVisualBible,
    englishPromptStyle: englishParts.join(". "),
    myanmarPromptStyle: myanmarParts.join(" — "),
    combinedPromptRule: ruleLines.join("\n"),
  };
}

export function effectiveVisualStyleLabel(
  form: Pick<VideoForm, "visualStyle" | "visualSubStyle" | "customVisualStyle" | "lockedVisualBible">,
  uiLang: UiLanguage,
): string {
  const sub = findSubStyle(form.visualStyle, form.visualSubStyle);
  const custom = (form.customVisualStyle || "").trim();
  const base = form.visualStyle;
  if (sub && custom) {
    return `${base} · ${uiLang === "my" ? sub.labelMy : sub.labelEn} (${custom})`;
  }
  if (sub) {
    return `${base} · ${uiLang === "my" ? sub.labelMy : sub.labelEn}`;
  }
  if (custom) {
    return `${base} · ${custom}`;
  }
  return base;
}

export function buildSavedStylePreset(input: {
  id: string;
  name: string;
  form: Pick<VideoForm, "visualStyle" | "visualSubStyle" | "customVisualStyle" | "lockedVisualBible" | "aspectRatio" | "flowModel" | "generationMode">;
  lockedVisualBible?: string;
  includeProductionDefaults?: boolean;
  createdAt?: string;
}): SavedStylePreset {
  const cleanName = input.name.trim().slice(0, 80);
  const customVisualStyle = (input.form.customVisualStyle || "").trim() || undefined;
  const visualSubStyle = normalizeVisualSubStyle(input.form.visualStyle, input.form.visualSubStyle);
  const bible = (input.lockedVisualBible ?? input.form.lockedVisualBible ?? "").trim() || undefined;
  return {
    id: input.id,
    name: cleanName,
    createdAt: input.createdAt || new Date().toISOString(),
    visualStyle: input.form.visualStyle,
    ...(visualSubStyle ? { visualSubStyle } : {}),
    ...(customVisualStyle ? { customVisualStyle } : {}),
    ...(bible ? { lockedVisualBible: bible } : {}),
    ...(input.includeProductionDefaults
      ? {
          aspectRatio: input.form.aspectRatio as VideoForm["aspectRatio"],
          flowModel: input.form.flowModel as FlowModel,
          generationMode: input.form.generationMode as GenerationMode,
        }
      : {}),
  };
}

export function applySavedStylePreset(
  currentForm: VideoForm,
  preset: SavedStylePreset,
): VideoForm {
  return {
    ...currentForm,
    visualStyle: preset.visualStyle,
    visualSubStyle: normalizeVisualSubStyle(preset.visualStyle, preset.visualSubStyle),
    customVisualStyle: preset.customVisualStyle || "",
    lockedVisualBible: preset.lockedVisualBible || "",
    ...(preset.aspectRatio ? { aspectRatio: preset.aspectRatio } : {}),
    ...(preset.flowModel ? { flowModel: preset.flowModel } : {}),
    ...(preset.generationMode ? { generationMode: preset.generationMode } : {}),
  };
}
