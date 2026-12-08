import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { z } from "zod";
import type { ScreenplayWorkflow, ScriptReference, Storyboard, VideoForm } from "../types";
import { generateJson, isAbortError } from "../lib/gemini";
import { scriptSource, scriptApproved, inventorySource, inventoryCurrent, inventoryApproved, scriptInventorySchema, bilingualStoryboardOutputSchema, bilingualSceneChunkSchema, inventoryRequest, approvedSceneRequest, approvedSceneChunkRequest, bindApprovedBoard, pipelineCurrent, requiredScreenplaySceneCount, screenplaySceneCount, screenplayCompletenessIssues, normalizeInventoryReferenceIds, isEnglishPromptMode, type BilingualStoryboardOutput } from "../lib/screenplayWorkflow";
import { maxFlowClipDuration, streamlineStoryboardScenes } from "../lib/sceneMerge";
import { referencePromptMM, referencePromptSource } from "../lib/fullPrompts";
import { referenceTranslationSource, translatedBoard } from "../lib/draftTranslation";
import { referenceImagePrompt } from "../lib/automaticAssets";
import { copyToClipboard } from "../lib/clipboard";
import { downloadText, fileSlug } from "../lib/export";
import { UI_COPY, type UiLanguage } from "../lib/i18n";
import { formatUserFacingError } from "../lib/errorFormat";

type Props = { value: ScreenplayWorkflow; form: VideoForm; board: Storyboard | null; busy: boolean; busyTask?: string | null; model: string; uiLang?: UiLanguage; acquireSignal?: () => AbortSignal; onChange: (v: ScreenplayWorkflow) => void; onBoard: (b: Storyboard) => void; onBusy: (v: string | null) => void; onError: (v: string) => void };
const englishCharacterName = (value: string) => /^[A-Za-z][A-Za-z0-9 _'-]{0,79}$/.test(value.trim());
const scriptHookExcerpt = (screenplay: string) => screenplay
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter((line) => line && !/^[\d\u1040-\u1049]+[.)။]?\s*(INT\.|EXT\.)/i.test(line))
  .slice(0, 2)
  .join(" ");

export default function ScreenplayStudio({ value, form, board, busy, busyTask = null, model, uiLang = "my", acquireSignal, onChange, onBoard, onBusy, onError }: Props) {
  const t = UI_COPY[uiLang].screenplay;
  const englishDirect = isEnglishPromptMode(form);
  const [message, setMessage] = useState("");
  const [localTask, setLocalTask] = useState<string | null>(null);
  const activeTask = busyTask ?? localTask;
  const [studioTab, setStudioTab] = useState<"concepts" | "script" | "setup">(value.inventory && inventoryCurrent(value, form) ? "setup" : value.selectedId ? "script" : "concepts");
  const [selectedRefId, setSelectedRefId] = useState<string | null>(null);
  const [selectedInventorySceneId, setSelectedInventorySceneId] = useState<string | null>(null);
  const selected = value.choices.find(c => c.id === value.selectedId);
  const expectedSceneCount = requiredScreenplaySceneCount(form);
  const selectedSceneCount = selected ? screenplaySceneCount(selected.screenplay) : 0;
  const selectedScriptIssues = selected ? (selected.sourceType === "existing" ? (selectedSceneCount > 0 ? [] : ["Scene heading မတွေ့ပါ။ Scene တစ်ခုစီကို INT./EXT. heading သို့မဟုတ် 1. / ၁။ နဲ့စပါ။"]) : screenplayCompletenessIssues(selected.screenplay, form)) : [];
  const current = inventoryCurrent(value, form);
  const approved = inventoryApproved(value, form);
  const hasCurrentInventory = Boolean(current && value.inventory);
  const effectiveTab: "concepts" | "script" | "setup" =
    studioTab === "setup" && !hasCurrentInventory
      ? (selected ? "script" : "concepts")
      : studioTab === "script" && !selected
        ? "concepts"
        : studioTab;
  const activeRef = value.inventory?.references.find(ref => ref.id === selectedRefId) || value.inventory?.references[0] || null;
  const activeInventoryScene = value.inventory?.scenes.find(scene => scene.id === selectedInventorySceneId) || value.inventory?.scenes[0] || null;
  useEffect(() => {
    if (effectiveTab !== studioTab) setStudioTab(effectiveTab);
  }, [effectiveTab, studioTab]);
  useEffect(() => {
    if (selectedRefId && !value.inventory?.references.some(ref => ref.id === selectedRefId)) setSelectedRefId(null);
  }, [selectedRefId, value.inventory]);
  useEffect(() => {
    if (selectedInventorySceneId && !value.inventory?.scenes.some(scene => scene.id === selectedInventorySceneId)) setSelectedInventorySceneId(null);
  }, [selectedInventorySceneId, value.inventory]);
  const run = async (label: string, action: (signal?: AbortSignal) => Promise<void>) => {
    if (busy) return;
    const signal = acquireSignal?.();
    setLocalTask(label);
    onBusy(label); onError(""); setMessage("");
    try { await action(signal); } catch (e) { if (!isAbortError(e) && !signal?.aborted) onError(formatUserFacingError(e, uiLang, "Could not complete this step.")); } finally { setLocalTask(null); onBusy(null); }
  };
  const editChoice = (patch: Partial<NonNullable<typeof selected>>) => { if (!selected) return; onChange({ ...value, choices: value.choices.map(c => c.id === selected.id ? { ...c, ...patch } : c) }); };
  const polish = () => run("polish", async (signal) => {
    if (!selected?.screenplay.trim()) return;
    const polishSceneCount = selected.sourceType === "existing" ? selectedSceneCount : expectedSceneCount;
    const scriptInEnglishOnly = form.language === "English";
    const raw = await generateJson<unknown>(
      model,
      scriptInEnglishOnly
        ? "Polish this user-edited screenplay while preserving its plot, ending, cast, scene count and intended dialogue (keep spoken dialogue in " + form.language + "). Keep exactly " + polishSceneCount + " numbered scenes. Do not summarize or remove scenes. Sharpen Scene 1's opening hook so it grabs attention immediately with strong visual action and punchy dialogue (cut slow greetings or filler), and improve filmable English action and transitions throughout. Return JSON {screenplay:string}.\n" + selected.screenplay
        : "Polish this user-edited Burmese screenplay while preserving its plot, ending, cast, scene count and intended dialogue. Keep exactly " + polishSceneCount + " numbered scenes. Do not summarize or remove scenes. Sharpen Scene 1's opening hook so it grabs attention immediately with strong visual action and punchy natural Burmese dialogue (cut slow greetings or filler), and improve filmable Burmese action, dialogue and transitions throughout (NEVER switch descriptions into English). Return JSON {screenplay:string}.\n" + selected.screenplay,
      [],
      signal,
    );
    const result = z.object({ screenplay: z.string().trim().min(1).max(100000) }).parse(raw);
    const issues = selected.sourceType === "existing"
      ? (screenplaySceneCount(result.screenplay) > 0 ? [] : ["Scene heading မတွေ့ပါ။"])
      : screenplayCompletenessIssues(result.screenplay, form);
    if (issues.length) throw new Error("ချောရေးမူက မပြည့်စုံသေးပါ။ " + issues.join(" "));
    editChoice({ polishCandidate: result.screenplay, polishFor: selected.screenplay });
  });
  const extract = () => run("inventory", async (signal) => {
    if (!selected?.screenplay.trim() || current) return;
    const screenplayIssues = selected.sourceType === "existing"
      ? (screenplaySceneCount(selected.screenplay) > 0 ? [] : ["Scene heading မတွေ့ပါ။"])
      : screenplayCompletenessIssues(selected.screenplay, form);
    if (screenplayIssues.length) {
      throw new Error("ဇာတ်ညွှန်းမပြည့်စုံသေးပါ။ Expected " + expectedSceneCount + " scenes, found " + screenplaySceneCount(selected.screenplay) + ". " + screenplayIssues.join(" "));
    }
    const next = { ...value, approvedScript: scriptSource(value, form) };
    onChange(next);
    const raw = await generateJson<unknown>(model, inventoryRequest(next, form), form.referenceImages, signal);
    const normalized = normalizeInventoryReferenceIds(raw);
    const parsed = scriptInventorySchema.parse(normalized.value);
    const expectedInventoryScenes = selected.sourceType === "existing" ? selectedSceneCount : expectedSceneCount;
    if (parsed.scenes.length !== expectedInventoryScenes) {
      throw new Error("Scene စာရင်းက " + parsed.scenes.length + " ခုပဲ ရလာပါတယ်။ ဒီဇာတ်ညွှန်းအတွက် " + expectedInventoryScenes + " ခုလိုအပ်ပါတယ်။ ပြန်စမ်းကြည့်ပါ။");
    }
    const ids = new Map(parsed.references.map(r => [r.id, crypto.randomUUID()]));
    const extractedRefs: ScriptReference[] = parsed.references.map(r => {
      const newId = ids.get(r.id)!;
      const baseRef = { id: newId, title: r.title, kind: r.kind, description: r.description };
      const summary = r.englishDescription?.trim() || (englishDirect ? r.description.trim() : "");
      return summary
        ? {
            ...baseRef,
            englishSummary: summary,
            englishDescription: referenceImagePrompt({ id: newId, kind: r.kind, title: r.title, prompt: summary, sceneIds: [] }, form),
            englishSource: referenceTranslationSource(baseRef, form),
          }
        : baseRef;
    });
    onChange({ ...next, approvedInventory: undefined, inventory: { source: scriptSource(next, form), references: extractedRefs, scenes: parsed.scenes.map(s => ({ ...s, id: crypto.randomUUID(), referenceIds: s.referenceIds.map(id => ids.get(id)!) })) } });
    setStudioTab("setup");
    if (normalized.trimmedReferenceCount > 0 || normalized.trimmedSceneNumbers.length) {
      const notes: string[] = [];
      if (normalized.trimmedReferenceCount > 0) {
        notes.push(
          uiLang === "my"
            ? `AI က reference ၁၂ ခုထက်ပိုထုတ်ထားသဖြင့် အရေးကြီးဆုံး ၁၂ ခုကိုသာ ရွေးချယ်သိမ်းဆည်းထားပါတယ် (${normalized.trimmedReferenceCount} ခု လျှော့ထားပါတယ်)။`
            : `AI returned more than 12 references; kept the 12 most-used references (${normalized.trimmedReferenceCount} trimmed).`,
        );
      }
      if (normalized.trimmedSceneNumbers.length) {
        notes.push(
          uiLang === "my"
            ? "AI က reference ၃ ခုထက်ပိုထည့်ထားတဲ့ Scene " + normalized.trimmedSceneNumbers.join(", ") + " ကို တစ်ခုလျှင် reference ၃ ခုအထိ အလိုအလျောက်လျှော့ထားပါတယ်။"
            : "Trimmed Scene " + normalized.trimmedSceneNumbers.join(", ") + " to at most 3 references per scene.",
        );
      }
      setMessage(notes.join(" "));
    } else if (englishDirect && extractedRefs.length > 0) {
      setMessage(uiLang === "my"
        ? `Reference ${extractedRefs.length} ခုအတွက် English prompt များ တစ်ခါတည်း ထုတ်ပြီးပါပြီ။`
        : `Extracted ${extractedRefs.length} reference(s) with English Flow prompts ready.`);
    } else if (extractedRefs.length > 0 && extractedRefs.every(ref => Boolean(ref.englishDescription))) {
      setMessage(uiLang === "my"
        ? `Reference ${extractedRefs.length} ခုအတွက် မြန်မာနှင့် English prompt နှစ်မျိုးလုံး တစ်ခါတည်း ထုတ်ပြီးပါပြီ။`
        : `Extracted ${extractedRefs.length} reference(s) with both Burmese and English prompts ready in 1 API call.`);
    }
  });
  const generateScenesInChunks = async (target: ScreenplayWorkflow, chunkSize: number, signal?: AbortSignal): Promise<BilingualStoryboardOutput> => {
    const totalScenes = target.inventory?.scenes.length ?? 0;
    const chunkState: { combined: BilingualStoryboardOutput | null } = { combined: null };
    const allScenes: BilingualStoryboardOutput["scenes"] = [];
    const runRange = async (rangeStart: number, rangeEnd: number): Promise<void> => {
      if (signal?.aborted) throw new DOMException("The operation was aborted.", "AbortError");
      const lastGenerated = allScenes[allScenes.length - 1];
      const previousScene = lastGenerated
        ? {
            sceneNumber: lastGenerated.sceneNumber,
            title: lastGenerated.title,
            finalFrame: lastGenerated.finalFrame,
            handoff: lastGenerated.handoff,
            transition: lastGenerated.transition,
            backgroundAngle: lastGenerated.backgroundAngle,
            lighting: lastGenerated.lighting,
          }
        : undefined;
      const chunkPrompt = approvedSceneChunkRequest(target, form, {
        startIndex: rangeStart,
        endIndex: rangeEnd,
        previousScene,
      });
      try {
        const rawChunk = await generateJson<unknown>(model, chunkPrompt, form.referenceImages, signal);
        if (rangeStart === 0) {
          const parsedHead = bilingualStoryboardOutputSchema.parse(rawChunk);
          chunkState.combined = parsedHead;
          allScenes.push(...parsedHead.scenes);
        } else {
          const parsedTail = bilingualSceneChunkSchema.parse(rawChunk);
          allScenes.push(...parsedTail.scenes);
        }
      } catch (caught) {
        if (isAbortError(caught) || signal?.aborted) throw caught;
        const errMsg = caught instanceof Error ? caught.message : "";
        const rangeLen = rangeEnd - rangeStart;
        if (rangeLen > 1 && /incomplete JSON|output token limit|output limit/i.test(errMsg)) {
          const mid = rangeStart + Math.ceil(rangeLen / 2);
          await runRange(rangeStart, mid);
          await runRange(mid, rangeEnd);
          return;
        }
        throw caught;
      }
    };
    for (let startIndex = 0; startIndex < totalScenes; startIndex += chunkSize) {
      if (signal?.aborted) throw new DOMException("The operation was aborted.", "AbortError");
      const endIndex = Math.min(totalScenes, startIndex + chunkSize);
      await runRange(startIndex, endIndex);
    }
    if (!chunkState.combined) throw new Error("Scene generation returned no scenes. Please retry.");
    return { ...chunkState.combined, scenes: allScenes };
  };
  const generateFromWorkflow = (target: ScreenplayWorkflow) => run("storyboard", async (signal) => {
    if (!inventoryApproved(target, form)) return;
    const totalScenes = target.inventory?.scenes.length ?? 0;
    const maxSingleCallScenes = englishDirect ? 8 : 6;
    const chunkSize = englishDirect ? 6 : 4;
    let parsed: BilingualStoryboardOutput;
    if (totalScenes > maxSingleCallScenes) {
      parsed = await generateScenesInChunks(target, chunkSize, signal);
    } else {
      try {
        const raw = await generateJson<unknown>(model, approvedSceneRequest(target, form), form.referenceImages, signal);
        parsed = bilingualStoryboardOutputSchema.parse(raw);
      } catch (caught) {
        if (isAbortError(caught) || signal?.aborted) throw caught;
        const errMsg = caught instanceof Error ? caught.message : "";
        if (totalScenes > 1 && /incomplete JSON|output token limit|output limit/i.test(errMsg)) {
          parsed = await generateScenesInChunks(target, Math.max(1, Math.ceil(totalScenes / 2)), signal);
        } else {
          throw caught;
        }
      }
    }
    const bound = bindApprovedBoard(parsed, target, form);
    // Preserve edited shots for stable scenes; their snapshots flag stale inputs.
    const withShots: Storyboard = {
      ...bound,
      scenes: bound.scenes.map(scene => ({ ...scene, shots: board?.scenes.find(previous => previous.id === scene.id)?.shots })),
    };
    const { storyboard: nextBoard, analysis } = streamlineStoryboardScenes(withShots, {
      maxCombinedDurationSeconds: maxFlowClipDuration(form),
      form,
    });
    const hasEnglish = nextBoard.promptLanguage !== "my" || Boolean(translatedBoard(nextBoard, form));
    onBoard(nextBoard);
    if (englishDirect) {
      setMessage(analysis.mergeCount > 0
        ? (uiLang === "my"
          ? `English Flow storyboard prompt များကို တိုက်ရိုက်ထုတ်ပြီး ဆင်တူသော ဆက်တိုက် Scene ${analysis.mergeCount} ခုကို အလိုအလျောက် ပေါင်းစည်းပေးပြီးပါပြီ (${analysis.originalCount} → ${analysis.streamlinedCount} scenes)။`
          : `Generated direct English Flow storyboard and merged ${analysis.mergeCount} consecutive scene(s) (${analysis.originalCount} -> ${analysis.streamlinedCount} scenes).`)
        : (uiLang === "my"
          ? "English Flow storyboard prompt များကို တစ်ခါတည်း တိုက်ရိုက်ထုတ်ပြီးပါပြီ — Copy / Export / Flow Runner ချက်ချင်းသုံးနိုင်ပါပြီ။"
          : "Generated direct English Flow storyboard in 1 call — Copy / Export / Flow Runner is ready now."));
      return;
    }
    if (analysis.mergeCount > 0) {
      setMessage(uiLang === "my"
        ? `အတည်ပြုထားသော ဇာတ်ညွှန်းမှ ${hasEnglish ? "မြန်မာမူကြမ်းနှင့် English Flow prompts နှစ်မျိုးလုံး တစ်ခါတည်း" : "Scene prompts"} ထုတ်ပြီး ဆင်တူသော ဆက်တိုက် Scene ${analysis.mergeCount} ခုကို အလိုအလျောက် ပေါင်းစည်းပေးပြီးပါပြီ (${analysis.originalCount} → ${analysis.streamlinedCount} scenes)။`
        : `Generated ${hasEnglish ? "both Burmese draft & ready English Flow prompts" : "Burmese scene prompts"} in 1 call and merged ${analysis.mergeCount} consecutive scene(s) (${analysis.originalCount} -> ${analysis.streamlinedCount} scenes).`);
    } else {
      setMessage(uiLang === "my"
        ? (hasEnglish
          ? "အတည်ပြုထားသော ဇာတ်ညွှန်းမှ မြန်မာမူကြမ်းနှင့် English Flow prompts နှစ်မျိုးလုံး တစ်ခါတည်း ထုတ်ပြီးပါပြီ — API ထပ်မကုန်ဘဲ Copy / ZIP ယူနိုင်ပါပြီ။"
          : "အတည်ပြုထားသော ဇာတ်ညွှန်းနှင့် reference စာရင်းအတိုင်း မြန်မာ scene prompts ထုတ်ပြီးပါပြီ။")
        : (hasEnglish
          ? "Generated both Burmese draft and ready English Flow prompts in 1 call — Copy / ZIP export is ready now."
          : "Generated Burmese scene prompts from the approved screenplay and reference list."));
    }
  });
  const generate = () => generateFromWorkflow(value);
  const patchRef = (id: string, patch: Partial<NonNullable<ScreenplayWorkflow['inventory']>['references'][number]>) => onChange({ ...value, inventory: { ...value.inventory!, references: value.inventory!.references.map(r => r.id === id ? { ...r, ...patch } : r) } });
  const patchScene = (id: string, patch: Partial<NonNullable<ScreenplayWorkflow['inventory']>['scenes'][number]>) => onChange({ ...value, inventory: { ...value.inventory!, scenes: value.inventory!.scenes.map(s => s.id === id ? { ...s, ...patch } : s) } });
  const validateAndApproveInventory = (): ScreenplayWorkflow | null => {
    const inventory = value.inventory;
    if (!inventory) return null;
    if (inventory.references.some((ref) => ref.kind === "character" && !englishCharacterName(ref.title))) {
      onError(uiLang === "my"
        ? "Character name များကို English / Latin letters ဖြင့်သာရေးပါ။ ဥပမာ LEO, LILI, MAY."
        : "Use English / Latin letters for character names (e.g. LEO, LILI, MAY).");
      return null;
    }
    if (inventory.references.some((ref) => ref.fullPrompt !== undefined && (!ref.fullPrompt.trim() || ref.fullPromptSource !== referencePromptSource({ ...ref, prompt: ref.description }, form)))) {
      onError(uiLang === "my"
        ? "Reference prompt အပြည့်အစုံကို ပြန်စစ်ပြီး အတည်ပြုပါ။"
        : "Verify and mark all edited reference prompts checked before approving.");
      return null;
    }
    const parsed = scriptInventorySchema.safeParse(inventory);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const detail = firstIssue ? " (" + [firstIssue.path.join("."), firstIssue.message].filter(Boolean).join(": ") + ")" : "";
      onError((uiLang === "my" ? "နာမည်၊ ဖော်ပြချက်နှင့် scene စာရင်းကို အပြည့်ဖြည့်ပါ။" : "Fill out all names, descriptions, and scenes.") + detail);
      return null;
    }
    onError("");
    const approvedWorkflow = { ...value, approvedInventory: inventorySource(value, form) };
    onChange(approvedWorkflow);
    return approvedWorkflow;
  };
  const approveAndGenerate = () => {
    const approvedWorkflow = approved ? value : validateAndApproveInventory();
    if (!approvedWorkflow) return;
    void generateFromWorkflow(approvedWorkflow);
  };
  const referenceSource = (r: NonNullable<ScreenplayWorkflow['inventory']>['references'][number]) => referenceTranslationSource(r, form);
  const translateAllReferences = () => run("reference-translation-all", async (signal) => {
    const refs = value.inventory?.references || [];
    if (!refs.length) throw new Error(uiLang === "my" ? "English ပြောင်းရန် Reference မရှိသေးပါ။" : "No references to translate.");
    const inputs = refs.map(ref => ({
      id: ref.id,
      kind: ref.kind,
      title: ref.title,
      prompt: ref.fullPrompt ?? referencePromptMM({ ...ref, prompt: ref.description }, form),
    }));
    const raw = await generateJson<unknown>(model, [
      "Translate EVERY reference image prompt in the input in ONE batch. Do not make separate requests. Return JSON only: {references:[{id:string, englishPrompt:string}]}.",
      "Return exactly one result for each input reference, preserving its ID exactly and preserving the complete prompt structure, layout, dimensions, labels, identity, appearance, lighting, camera views, continuity constraints and negative instructions.",
      "Translate all Burmese instructions into precise natural English. Do not summarize, shorten, skip details, add ideas, change names or translate IDs. The englishPrompt must be the full usable image-generation prompt, not just the description.",
      "INPUT REFERENCES:",
      JSON.stringify({ references: inputs }),
    ].join("\n"), [], signal);
    const result = z.object({
      references: z.array(z.object({
        id: z.string().min(1).max(200),
        englishPrompt: z.string().trim().min(1).max(100000),
      })).max(12),
    }).parse(raw);
    const expectedIds = new Set(refs.map(ref => ref.id));
    const returnedIds = result.references.map(ref => ref.id);
    if (result.references.length !== refs.length || new Set(returnedIds).size !== refs.length || returnedIds.some(id => !expectedIds.has(id))) {
      throw new Error(uiLang === "my"
        ? "Gemini က Reference အားလုံးကို မပြည့်စုံဘဲ ပြန်ပေးထားပါတယ်။ မူရင်း Prompt များမပျက်ပါ။ ပြန်ကြိုးစားပါ။"
        : "Gemini did not return every reference translation cleanly. Your original prompts were kept; please retry.");
    }
    const translatedById = new Map(result.references.map(ref => [ref.id, ref.englishPrompt]));
    onChange({
      ...value,
      inventory: {
        ...value.inventory!,
        references: refs.map(ref => ({
          ...ref,
          englishDescription: translatedById.get(ref.id)!,
          englishSource: referenceSource(ref),
        })),
      },
    });
    setMessage(uiLang === "my"
      ? "Reference " + refs.length + " ခုလုံးကို တစ်ခါတည်း English ပြောင်းပြီးပါပြီ။"
      : "Translated all " + refs.length + " references to English.");
  });
  return <section className="storyboard-section screenplay-studio focused-script-studio">
    <nav className="script-studio-tabs" aria-label="Script production workspace">
      {([
        ["concepts", t.tabConcepts],
        ["script", t.tabScript],
        ["setup", t.tabSetup],
      ] as const).map(([id, label]) =>
        <button type="button" key={id} className={effectiveTab === id ? "active" : ""} aria-current={effectiveTab === id ? "step" : undefined}
          disabled={(id === "script" && !selected) || (id === "setup" && !hasCurrentInventory)}
          onClick={() => setStudioTab(id)}>{label}</button>
      )}
    </nav>
    {effectiveTab === "concepts" && <div className="script-stage">
    <h2>{selected?.sourceType === "existing"
      ? t.step1HeadingExisting
      : value.choices.length === 3
        ? (form.language === "English" ? t.step1HeadingGenEnglish : t.step1HeadingGen)
        : uiLang === "my"
          ? `၁။ ဇာတ်ညွှန်း ${value.choices.length} မျိုးထဲမှ ရွေးပါ`
          : `1. Choose from ${value.choices.length} ${form.language === "English" ? "English " : ""}screenplay option${value.choices.length === 1 ? "" : "s"}`}</h2>
    <p>{selected?.sourceType === "existing" ? t.step1DescExisting : `${t.step1DescGenPrefix} ${form.targetDuration}s ÷ ${form.clipDuration}s = ${expectedSceneCount} ${uiLang === "my" ? "scenes per screenplay ဖြစ်ရပါမယ်။ Scene တစ်ခုက Flow clip တစ်ခုစီ ဖြစ်ပါတယ်။" : "scenes per screenplay. Each scene is one Flow clip."}`}</p>
    <div className="concept-grid">{value.choices.map((c, i) => {
      const excerpt = scriptHookExcerpt(c.screenplay);
      return <article className={value.selectedId === c.id ? "concept-card selected" : "concept-card"} key={c.id}>
        <h3>{i + 1}. {c.title}</h3>
        <p className="concept-meta">{t.sceneCountLabel} <strong>{screenplaySceneCount(c.screenplay)}{c.sourceType === "existing" ? ` ${t.originalLabel}` : " / " + expectedSceneCount}</strong> {c.sourceType === "existing" ? (screenplaySceneCount(c.screenplay) > 0 ? t.usableLabel : t.needsHeadingLabel) : (screenplayCompletenessIssues(c.screenplay, form).length ? t.incompleteLabel : t.completeLabel)}</p>
        {excerpt && <p className="concept-excerpt">{excerpt}</p>}
        <details className="script-preview-details"><summary>{t.readFullScript}</summary><pre className="script-preview-pre">{c.screenplay}</pre></details>
        <button className="primary-button" disabled={busy} aria-pressed={value.selectedId === c.id} onClick={() => { onChange({ ...value, selectedId: c.id }); setStudioTab("script"); }}>{uiLang === "my" ? `${t.chooseScript} ${i + 1} ရွေးမယ်` : `${t.chooseScript} ${i + 1}`}</button>
      </article>;
    })}</div>
    </div>}
    {effectiveTab === "script" && selected && <div className="script-stage">
      <h3>{t.step2Heading}</h3>
      <fieldset className="scene-fieldset" disabled={busy}>
        <label className="field"><span className="field-label">{t.scriptTitleLabel}</span><input className="input" value={selected.title} onChange={e => editChoice({ title: e.target.value })} /></label>
        <label className="field"><span className="field-label">{form.language === "English" ? t.scriptBodyLabelEnglish : t.scriptBodyLabel}</span><textarea className="input" rows={22} value={selected.screenplay} onChange={e => editChoice({ screenplay: e.target.value })} /></label>
        <div className="inline-action-row">
          <button className="secondary-button" disabled={!selected.screenplay.trim()} onClick={() => void polish()}>{busy && activeTask === "polish" && <Loader2 size={14} className="spinning" />}{busy && activeTask === "polish" ? t.polishingBtn : t.polishBtn}</button>
          <button className="quiet-button" onClick={() => downloadText(fileSlug(selected.title) + (form.language === "English" ? "-screenplay-EN.txt" : "-screenplay-MM.txt"), selected.screenplay, "text/plain;charset=utf-8")}>{t.saveTxtBtn}</button>
          {!!selected.versions.length && <button className="quiet-button" onClick={() => editChoice({ screenplay: selected.versions[0], versions: [selected.screenplay, ...selected.versions.slice(1)].slice(0, 20), polishCandidate: undefined })}>{t.restorePrevBtn}</button>}
        </div>
        {selected.polishCandidate && selected.polishFor === selected.screenplay && <div className="field polish-candidate-box"><strong>{t.polishReadyBanner}</strong><textarea className="input" readOnly rows={16} value={selected.polishCandidate} /><div className="inline-action-row"><button className="primary-button" onClick={() => editChoice({ screenplay: selected.polishCandidate!, versions: [selected.screenplay, ...selected.versions].slice(0, 20), polishCandidate: undefined, polishFor: undefined })}>{t.acceptPolishBtn}</button><button className="secondary-button" onClick={() => editChoice({ polishCandidate: undefined, polishFor: undefined })}>{t.keepOriginalBtn}</button></div></div>}
      </fieldset>
      <p className={scriptApproved(value, form) ? "studio-inline-status" : "studio-meta-line"} role="status">{scriptApproved(value, form) ? t.scriptApprovedStatus : t.scriptPendingStatus}</p>
      {selectedScriptIssues.length > 0 && <p className="studio-inline-alert" role="alert">{t.scriptIssuesPrefix} {selectedSceneCount}/{expectedSceneCount} scenes. {selectedScriptIssues.join(" ")}</p>}
      <div className="inline-action-row">
        <button className="primary-button" disabled={busy || !selected.screenplay.trim() || current} onClick={() => void extract()}>{busy && activeTask === "inventory" && <Loader2 size={14} className="spinning" />}{busy && activeTask === "inventory" ? t.extractingBtn : t.extractBtn}</button>
        {hasCurrentInventory && <button className="secondary-button" type="button" onClick={() => setStudioTab("setup")}>{t.reviewSetupBtn}</button>}
      </div>
    </div>}
    {value.inventory && !current && <p className="studio-inline-alert studio-stage-banner" role="alert">{t.staleScriptBanner}</p>}
    {hasCurrentInventory && value.inventory && effectiveTab === "setup" && <>
      <div className="studio-stage-head">
        <h2>{t.step3Heading}</h2>
        <p>{t.step3Desc}</p>
        <div className="workflow-toolbar">
          {englishDirect ? (
            <div className="field-hint">{uiLang === "my"
              ? "English prompt တန်းထုတ်ပုံစံ — Reference prompt များကို English ဖြင့် တိုက်ရိုက်ပြင်ဆင်ထားပြီးဖြစ်ပါသည်။"
              : "Direct English mode — Reference prompts are generated directly in English ready for Google Flow."}</div>
          ) : (
            <>
              <div className="field-hint">{value.inventory.references.filter(ref => ref.englishDescription && ref.englishSource === referenceSource(ref)).length} / {value.inventory.references.length} {t.translatedCountSuffix}</div>
              <button className="secondary-button" disabled={busy || value.inventory.references.length === 0 || value.inventory.references.every(ref => Boolean(ref.englishDescription && ref.englishSource === referenceSource(ref)))} onClick={() => void translateAllReferences()}>
                {busy && activeTask === "reference-translation-all" && <Loader2 size={14} className="spinning" />}
                {busy ? (activeTask === "reference-translation-all" ? t.translatingRefsBtn : t.working) : t.translateAllRefsBtn}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="script-reference-workspace">
        <nav className="script-reference-list" aria-label="Reference library">
          {value.inventory.references.map(ref => <button type="button" key={ref.id} className={activeRef?.id === ref.id ? "active" : ""} onClick={() => setSelectedRefId(ref.id)}>
            <strong>{ref.title}</strong><small>{ref.kind}</small>
          </button>)}
        </nav>
        {activeRef && [activeRef].map((ref) => {
          const i = value.inventory!.references.findIndex(item => item.id === ref.id);
          const peers = value.inventory!.references.filter(r => r.kind === ref.kind);
          const code = ({ character: 'C', background: 'B', prop: 'P' }[ref.kind]) + String(peers.findIndex(r => r.id === ref.id) + 1).padStart(2, '0');
          const englishReady = englishDirect || Boolean(ref.englishDescription && ref.englishSource === referenceSource(ref));
          const imagePromptEn = englishDirect
            ? (ref.fullPrompt ?? referenceImagePrompt({ id: ref.id, kind: ref.kind, title: ref.title, prompt: ref.description, sceneIds: [] }, form))
            : (englishReady ? ref.englishDescription! : "");
          const imagePromptMy = ref.fullPrompt ?? referencePromptMM({ ...ref, prompt: ref.description }, form);
          return <article className="scene-card" key={ref.id}><div className="v2-scene-editor-head"><h3>{code} · {ref.kind}</h3></div><fieldset className="scene-content scene-fieldset" disabled={busy}>
            <label className="field"><span className="field-label">{ref.kind === "character" ? t.refNameChar : `${t.refNameOtherPrefix} ${i + 1} ${t.refNameOtherSuffix}`}</span><input className="input" value={ref.title} onChange={e => patchRef(ref.id, { title: e.target.value })} placeholder={ref.kind === "character" ? "e.g. LEO, LILI, MAY" : undefined} /></label>
            {ref.kind === "character" && !englishCharacterName(ref.title) && <p className="studio-inline-alert" role="alert">{t.charNameAlert}</p>}
            <label className="field"><span className="field-label">{`${t.refNameOtherPrefix} ${i + 1} ${t.refDescSuffix}`}</span><textarea className="input" rows={5} value={ref.description} onChange={e => patchRef(ref.id, { description: e.target.value })} /></label>
            {!englishDirect && <details className="script-prompt-details"><summary>{`${t.refNameOtherPrefix} ${i + 1} ${t.refFullPromptSummaryPrefix}`}</summary>
              <label className="field"><span className="field-label">{`${t.refFullPromptLabelPrefix} ${i + 1} ${uiLang === "my" ? "မြန်မာ prompt အပြည့်အစုံ" : "reference prompt"}`}</span><textarea className="input" rows={10} value={imagePromptMy} onChange={e => patchRef(ref.id, { fullPrompt: e.target.value, fullPromptSource: ref.fullPromptSource ?? referencePromptSource({ ...ref, prompt: ref.description }, form) })} /></label>
              {ref.fullPrompt !== undefined && ref.fullPromptSource !== referencePromptSource({ ...ref, prompt: ref.description }, form) && <p className="studio-inline-alert" role="alert">{t.refChangedAlert}</p>}
              <div className="inline-action-row">
                <button className="secondary-button" onClick={() => patchRef(ref.id, { fullPromptSource: referencePromptSource({ ...ref, prompt: ref.description }, form) })}>{t.markRefChecked}</button>
                <button className="secondary-button" onClick={() => patchRef(ref.id, { fullPrompt: undefined, fullPromptSource: undefined })}>{t.rebuildRefPrompt}</button>
                <button className="secondary-button" onClick={() => { void copyToClipboard(imagePromptMy, uiLang === "my" ? `${code} ${ref.title} Prompt Copy ယူပြီးပါပြီ ✓` : `Copied ${code} ${ref.title} draft prompt ✓`).then((ok) => { if (ok) setMessage(uiLang === "my" ? "မြန်မာ Reference prompt copied." : "Reference prompt copied."); else onError("Copy failed. Select and copy manually."); }); }}>{t.copyDraftPrompt}</button>
                <button className="secondary-button" onClick={() => downloadText(code + "-my.txt", imagePromptMy, "text/plain;charset=utf-8")}>{t.draftTxt}</button>
              </div>
            </details>}
            <p className="studio-meta-line">{uiLang === "my"
              ? `Scene ${value.inventory!.scenes.map((s, n) => s.referenceIds.includes(ref.id) ? n + 1 : null).filter(Boolean).join(', ')} တွင်သုံးမယ်။`
              : `${t.usedInScenesPrefix} ${value.inventory!.scenes.map((s, n) => s.referenceIds.includes(ref.id) ? n + 1 : null).filter(Boolean).join(', ')}${t.usedInScenesSuffix}`}</p>
            {englishReady && <details className="script-prompt-details"><summary>{t.englishRefSummary}</summary><textarea className="input" rows={8} readOnly value={imagePromptEn} /><div className="inline-action-row"><button className="secondary-button" onClick={() => { void copyToClipboard(imagePromptEn, uiLang === "my" ? `${code} ${ref.title} Reference Prompt Copy ယူပြီးပါပြီ ✓` : `Copied ${code} ${ref.title} Reference Prompt ✓`).then((ok) => { if (ok) setMessage(uiLang === "my" ? "English Reference prompt Copy ယူပြီးပါပြီ။" : "English reference prompt copied."); else onError(uiLang === "my" ? "Copy မရပါ။ Reference TXT download ကိုသုံးပါ။" : "Copy failed. Use the Reference TXT download."); }); }}>{t.copyEnglishPrompt}</button><button className="secondary-button" onClick={() => downloadText(code + "-en.txt", imagePromptEn, "text/plain;charset=utf-8")}>{t.englishRefTxt}</button></div></details>}
          </fieldset></article>;
        })}
      </div>

      <details className="workspace-advanced script-scenes-review-collapse">
        <summary>{t.reviewScenesToggle} ({value.inventory.scenes.length} scenes · {value.inventory.scenes.reduce((sum, s) => sum + s.durationSeconds, 0)}s / {t.targetLabel} {form.targetDuration}s)</summary>
        <div className="script-review-workspace">
          <nav className="script-inventory-scene-list" aria-label="Review inventory scenes">
            {value.inventory.scenes.map((scene, i) => <button type="button" key={scene.id} className={activeInventoryScene?.id === scene.id ? "active" : ""} onClick={() => setSelectedInventorySceneId(scene.id)}>Scene {i + 1} · {scene.title}</button>)}
          </nav>
          {activeInventoryScene && [activeInventoryScene].map((scene) => {
            const i = value.inventory!.scenes.findIndex(item => item.id === scene.id);
            const sceneFieldLabels: Record<"title" | "location" | "action" | "dialogue", string> = uiLang === "my"
              ? { title: "Scene ခေါင်းစဉ်", location: "တည်နေရာ", action: "လှုပ်ရှားမှု", dialogue: "ပြောစကား / Dialogue" }
              : { title: "Scene title", location: "Location", action: "Action", dialogue: "Dialogue" };
            return <article className="scene-card script-review-card" key={scene.id}>
              <div className="v2-scene-editor-head">
                <h3>Scene {i + 1} · {scene.title}</h3>
                <span className="studio-meta-line">{scene.durationSeconds}s</span>
              </div>
              <fieldset className="scene-content scene-fieldset" disabled={busy}>
                <div className="form-grid two-columns">
                  {(['title', 'location'] as const).map(key => <label className="field" key={key}><span className="field-label">{sceneFieldLabels[key]}</span><input className="input" value={scene[key]} onChange={e => patchScene(scene.id, { [key]: e.target.value })} /></label>)}
                </div>
                <div className="form-grid two-columns">
                  {(['action', 'dialogue'] as const).map(key => <label className="field" key={key}><span className="field-label">{sceneFieldLabels[key]}</span><textarea className="input" rows={3} value={scene[key]} onChange={e => patchScene(scene.id, { [key]: e.target.value })} /></label>)}
                </div>
                <label className="field"><span className="field-label">{t.sceneDurationLabel}</span><input className="input" type="number" min={1} max={600} value={scene.durationSeconds} onChange={e => patchScene(scene.id, { durationSeconds: Math.max(1, Math.min(600, Number(e.target.value) || 1)) })} /></label>
                <div className="ref-check-grid">{value.inventory!.references.map(ref => <label className="ref-check-item" key={ref.id}><input type="checkbox" checked={scene.referenceIds.includes(ref.id)} onChange={e => { if (e.target.checked && scene.referenceIds.length >= 3) { onError(uiLang === "my" ? 'Scene တစ်ခုမှာ reference ၃ ခုအထိရွေးနိုင်ပါတယ်။' : 'Up to 3 references can be selected per scene.'); return; } patchScene(scene.id, { referenceIds: e.target.checked ? [...scene.referenceIds, ref.id] : scene.referenceIds.filter(id => id !== ref.id) }); }} /><span>{ref.title}</span></label>)}</div>
              </fieldset>
            </article>;
          })}
        </div>
      </details>

      <div className="script-review-actions">
        <div className="script-review-summary-row">
          <span className="studio-meta-line">{t.totalDurationLabel} <strong>{value.inventory.scenes.reduce((sum, s) => sum + s.durationSeconds, 0)}s</strong> · {t.targetLabel} {form.targetDuration}s</span>
          <span className={approved ? "studio-inline-status" : "studio-meta-line"} role="status">{approved ? t.inventoryApprovedStatus : t.inventoryPendingStatus}</span>
        </div>
        {board && !pipelineCurrent(value, form, board) && <p className="studio-inline-alert" role="alert">{t.boardStaleAlert}</p>}
        <div className="inline-action-row">
          <button className="primary-button" disabled={busy} onClick={approved ? () => void generate() : approveAndGenerate}>
            {busy && activeTask === "storyboard" && <Loader2 size={14} className="spinning" />}
            {busy && activeTask === "storyboard" ? t.generatingPromptsBtn : (approved ? t.generatePromptsBtn : t.approveAndGenBtn)}
          </button>
        </div>
      </div>
    </>}
    {message && <p className="studio-inline-status studio-stage-banner" role="status">{message}</p>}
  </section>;
}
