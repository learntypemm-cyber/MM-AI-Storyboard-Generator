import type { Scene, Storyboard } from "../types";

export type AdjacentScenes = {
  previous?: Scene;
  next?: Scene;
};

export type SceneNeighborSummary = {
  previousScene: {
    sceneNumber: number;
    title: string;
    handoff: Scene["handoff"];
    transition: string;
    backgroundAngle?: Scene["backgroundAngle"];
    lighting: string;
    finalFrame: string;
  } | null;
  nextScene: {
    sceneNumber: number;
    title: string;
    backgroundAngle?: Scene["backgroundAngle"];
    lighting: string;
    openingFrame: string;
  } | null;
};

const ANGLE_LABEL_EN: Record<"A" | "B" | "C" | "D", string> = {
  A: "A / front",
  B: "B / right side",
  C: "C / back / reverse",
  D: "D / left side",
};

const ANGLE_LABEL_MY: Record<"A" | "B" | "C" | "D", string> = {
  A: "A / ရှေ့ဘက်",
  B: "B / ညာဘက်",
  C: "C / နောက်ဘက်",
  D: "D / ဘယ်ဘက်",
};

export function adjacentScenes(scene: Scene, board: Storyboard): AdjacentScenes {
  const index = board.scenes.findIndex((item) => item.id === scene.id);
  if (index < 0) return {};
  return {
    previous: index > 0 ? board.scenes[index - 1] : undefined,
    next: index + 1 < board.scenes.length ? board.scenes[index + 1] : undefined,
  };
}

export function previousContinuousScene(scene: Scene, board: Storyboard): Scene | undefined {
  const { previous } = adjacentScenes(scene, board);
  return previous?.handoff === "CONTINUATION" ? previous : undefined;
}

export function sharesBackgroundReference(first: Scene, second: Scene, board: Storyboard): boolean {
  const backgrounds = (board.referencePlan || []).filter((ref) => ref.kind === "background");
  return backgrounds.some((ref) => ref.sceneIds.includes(first.id) && ref.sceneIds.includes(second.id));
}

/**
 * Build explicit, self-contained incoming continuity directions from the preceding scene
 * so each clip preserves subject pose, held props, wardrobe, lighting and spatial geography
 * without relying on hidden model memory or vague "same as before" wording.
 */
export function incomingContinuityContext(scene: Scene, board: Storyboard, language: "en" | "my"): string {
  const { previous } = adjacentScenes(scene, board);
  if (!previous) return "";
  const my = language === "my";
  const previousEnd = previous.finalFrame.trim();
  const transition = previous.transition.trim();

  if (previous.handoff === "CONTINUATION") {
    const parts = [
      my
        ? `ဆက်တိုက်အကူးအပြောင်း (Scene ${previous.sceneNumber} မှ ဆက်သည်): ယခင် scene ၏ အဆုံးအနေအထားအတိုင်း ဇာတ်ကောင်နေရာ၊ ကိုယ်ဟန်၊ ကိုင်ထားသောပစ္စည်း၊ အဝတ်အစား၊ မျက်လုံးဦးတည်ချက်နှင့် အလင်းရောင်ကို မပြောင်းလဲဘဲ တိုက်ရိုက်ဆက်ပါ။`
        : `Continuous handoff from Scene ${previous.sceneNumber}: preserve the exact character posture, screen position, held props, wardrobe, gaze direction and lighting from the preceding end state.`,
      previousEnd
        ? (my ? `ယခင် scene အဆုံးအနေအထား: ${previousEnd}` : `Preceding end state: ${previousEnd}`)
        : "",
      transition && !/^cut$/i.test(transition)
        ? (my ? `ချိတ်ဆက်ပုံ: ${transition}` : `Transition bridge: ${transition}`)
        : "",
    ];
    return parts.filter(Boolean).join(" ");
  }

  if (sharesBackgroundReference(previous, scene, board)) {
    const prevAngle = previous.backgroundAngle || "A";
    const nextAngle = scene.backgroundAngle || "A";
    const angleShift = my
      ? `ကင်မရာထောင့်ပြောင်းလဲမှု (${ANGLE_LABEL_MY[prevAngle]} → ${ANGLE_LABEL_MY[nextAngle]})`
      : `Camera angle cut (${ANGLE_LABEL_EN[prevAngle]} -> ${ANGLE_LABEL_EN[nextAngle]})`;
    const parts = [
      my
        ? `တစ်နေရာတည်းအတွင်း ဖြတ်ပြောင်းချိတ်ဆက်မှု (Scene ${previous.sceneNumber} မှ): ${angleShift} ဖြစ်သော်လည်း ဝတ်စုံ၊ ပစ္စည်းတည်နေရာ၊ အလင်းဦးတည်ချက်နှင့် အခန်းဖွဲ့စည်းပုံကို တူညီစွာထိန်းပါ။`
        : `Same-location cut from Scene ${previous.sceneNumber}: ${angleShift}. Keep wardrobe, prop placement, light direction and room geography continuous across the cut.`,
      previousEnd
        ? (my ? `ယခင်အခိုက်အတန့်အဆုံး: ${previousEnd}` : `Immediately following: ${previousEnd}`)
        : "",
      transition && !/^cut$/i.test(transition)
        ? (my ? `အကူးအပြောင်း: ${transition}` : `Cut motivation: ${transition}`)
        : "",
    ];
    return parts.filter(Boolean).join(" ");
  }

  return "";
}

/**
 * Describe how a CONTINUATION scene's ending frame should set up the next clip
 * so two adjacent clips lock together cleanly in Flow.
 */
export function outgoingContinuityContext(scene: Scene, board: Storyboard, language: "en" | "my"): string {
  const { next } = adjacentScenes(scene, board);
  if (!next || scene.handoff !== "CONTINUATION") return "";
  const my = language === "my";
  const nextOpening = next.openingFrame.trim();
  const transition = scene.transition.trim();
  const parts = [
    my
      ? `နောက် Scene ${next.sceneNumber} သို့ ဆက်တိုက်ချိတ်ဆက်ရန်: နောက်ဆုံး frame တွင် ဇာတ်ကောင်အနေအထား၊ ပစ္စည်းနှင့် ကင်မရာကို တည်ငြိမ်စွာရပ်တန့်ပြီး နောက် clip စတင်ရန် အသင့်ဖြစ်စေပါ။`
      : `Continuous handoff into Scene ${next.sceneNumber}: settle the final frame cleanly on the exact pose, prop state and framing needed to launch the next clip.`,
    nextOpening
      ? (my ? `နောက် scene အဖွင့်ပုံနှင့် ကိုက်ညီရန်: ${nextOpening}` : `Target next opening state: ${nextOpening}`)
      : "",
    transition && !/^cut$/i.test(transition)
      ? (my ? `အကူးအပြောင်း: ${transition}` : `Outgoing bridge: ${transition}`)
      : "",
  ];
  return parts.filter(Boolean).join(" ");
}

/**
 * Compact summary of neighboring scenes for single-scene regeneration and
 * multi-shot breakdown requests so edits stay anchored to adjacent scenes.
 */
export function sceneNeighborSummary(scene: Scene, board: Storyboard): SceneNeighborSummary {
  const { previous, next } = adjacentScenes(scene, board);
  return {
    previousScene: previous ? {
      sceneNumber: previous.sceneNumber,
      title: previous.title,
      handoff: previous.handoff,
      transition: previous.transition,
      backgroundAngle: previous.backgroundAngle,
      lighting: previous.lighting,
      finalFrame: previous.finalFrame,
    } : null,
    nextScene: next ? {
      sceneNumber: next.sceneNumber,
      title: next.title,
      backgroundAngle: next.backgroundAngle,
      lighting: next.lighting,
      openingFrame: next.openingFrame,
    } : null,
  };
}
