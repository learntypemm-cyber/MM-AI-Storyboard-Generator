import { CheckCircle2, RotateCcw } from "lucide-react";
import type { Storyboard } from "../types";
import { flowProgressSummary } from "../lib/flowChecklist";
import type { UiLanguage } from "../lib/i18n";

type Props = {
  board: Storyboard;
  uiLang: UiLanguage;
  onReset: () => void;
  onSelectSection?: (section: "references" | "scenes" | "broll") => void;
};

export default function FlowProgressBar({ board, uiLang, onReset, onSelectSection }: Props) {
  const stats = flowProgressSummary(board);
  if (stats.totalItems === 0) return null;
  const allDone = stats.totalDone === stats.totalItems;

  return (
    <div className={allDone ? "flow-progress-bar all-done" : "flow-progress-bar"} aria-label={uiLang === "my" ? "Flow ထုတ်လုပ်မှု မှတ်တမ်း" : "Flow production checklist"}>
      <div className="flow-progress-head">
        <div className="flow-progress-title">
          <CheckCircle2 size={15} className={allDone ? "flow-progress-icon done" : "flow-progress-icon"} />
          <strong>
            {uiLang === "my" ? "Flow မှာထုတ်ပြီးသား" : "Done in Flow"}
          </strong>
          <span className="flow-progress-total">
            {stats.totalDone} / {stats.totalItems} ({stats.percent}%)
          </span>
        </div>
        <div className="flow-progress-counts">
          {stats.refsTotal > 0 && (
            <button
              type="button"
              className={stats.refsDone === stats.refsTotal ? "flow-progress-chip done" : "flow-progress-chip"}
              onClick={() => onSelectSection?.("references")}
            >
              <span>{uiLang === "my" ? "References" : "Refs"}</span>
              <strong>{stats.refsDone}/{stats.refsTotal}</strong>
            </button>
          )}
          <button
            type="button"
            className={stats.scenesDone === stats.scenesTotal && stats.scenesTotal > 0 ? "flow-progress-chip done" : "flow-progress-chip"}
            onClick={() => onSelectSection?.("scenes")}
          >
            <span>Scenes</span>
            <strong>{stats.scenesDone}/{stats.scenesTotal}</strong>
          </button>
          {stats.bRollsTotal > 0 && (
            <button
              type="button"
              className={stats.bRollsDone === stats.bRollsTotal ? "flow-progress-chip done" : "flow-progress-chip"}
              onClick={() => onSelectSection?.("broll")}
            >
              <span>B-Roll</span>
              <strong>{stats.bRollsDone}/{stats.bRollsTotal}</strong>
            </button>
          )}
          {stats.totalDone > 0 && (
            <button
              type="button"
              className="flow-progress-reset"
              onClick={onReset}
              title={uiLang === "my" ? "အမှတ်အသားအားလုံး ဖြုတ်မယ်" : "Clear all checkmarks"}
            >
              <RotateCcw size={12} />
              <span>{uiLang === "my" ? "အားလုံးဖြုတ်" : "Clear ✓"}</span>
            </button>
          )}
        </div>
      </div>
      <div className="flow-progress-track" role="progressbar" aria-valuenow={stats.percent} aria-valuemin={0} aria-valuemax={100}>
        <div className="flow-progress-fill" style={{ width: `${stats.percent}%` }} />
      </div>
    </div>
  );
}
