"use client";
import { useState } from "react";
import type { Item } from "@/lib/specpack";
import { RichText } from "@/components/RichText";
import { Figure } from "@/lib/figures";

const tierColor: Record<string, string> = {
  Easy: "bg-ok/20 text-ok", Medium: "bg-warn/20 text-warn", Hard: "bg-bad/20 text-bad",
};

export interface CardActions {
  onRegenerate?: (it: Item) => void;
  onVariant?: (it: Item) => void;
  onNudge?: (it: Item, dir: "harder" | "easier") => void;
  onDelete?: (it: Item) => void;
  onToggleStar?: (it: Item) => void;
  onEdit?: (it: Item, patch: Partial<Item>) => void;
  busy?: boolean;
  starred?: boolean;
}

export function QuestionCard({
  item, index, showAnswer, actions,
}: { item: Item; index: number; showAnswer: boolean; actions?: CardActions }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.stem);
  const fail = item.qa?.verification === "failed" || item.qa?.verify_pass === false;
  const confirmed = item.qa?.verification === "confirmed";
  const a = actions;

  return (
    <div className={`card p-4 ${fail ? "border-bad/60" : ""} ${a?.busy ? "opacity-60" : ""}`}>
      <div className="flex items-center gap-2 mb-2 text-xs">
        <span className="text-gray-500">#{index + 1}</span>
        <span className="pill bg-white/5 text-gray-300">{item.format}</span>
        <span className={`pill ${tierColor[item.tier] ?? "bg-white/5"}`}>{item.tier}</span>
        <span className="pill bg-accent2/15 text-accent2">{item.type_tag}</span>
        {fail ? <span className="pill bg-bad/20 text-bad">verify ✗</span> : confirmed ? <span className="pill bg-ok/15 text-ok">answer confirmed ✓</span> : <span className="pill bg-warn/15 text-warn">review required</span>}
        {item.qa?.from_bank && <span className="pill bg-brass/15 text-brass">instant</span>}
        <span className="ml-auto text-gray-600">{item.item_id}</span>
      </div>

      {item.passage && (
        <div className="mb-3 rounded-lg border border-line bg-ink/60 p-3 text-sm leading-relaxed text-gray-300">
          <RichText>{item.passage}</RichText>
          {item.attribution && (
            <div className="mt-2 text-xs italic text-gray-500">{item.attribution}</div>
          )}
        </div>
      )}

      {item.figure && (
        <div className="my-2 flex justify-center">
          <Figure spec={item.figure} />
        </div>
      )}

      {!editing ? (
        <div className="text-sm mb-3 leading-relaxed"><RichText>{item.stem}</RichText></div>
      ) : (
        <div className="mb-3">
          <textarea className="input min-h-[80px] font-mono text-xs" value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div className="flex gap-2 mt-1">
            <button className="btn-ghost text-xs" onClick={() => { a?.onEdit?.(item, { stem: draft }); setEditing(false); }}>Save</button>
            <button className="btn-ghost text-xs" onClick={() => { setDraft(item.stem); setEditing(false); }}>Cancel</button>
          </div>
        </div>
      )}

      {item.format === "MC" && item.options && (
        <ul className="space-y-1 text-sm">
          {(["A", "B", "C", "D"] as const).map((k) => {
            const isKey = showAnswer && item.key === k;
            const optFig = item.optionFigures?.[k];
            return (
              <li key={k} className={`flex gap-2 rounded px-2 py-1 ${isKey ? "bg-ok/15 text-ok" : ""}`}>
                <span className="font-semibold">{k}.</span>
                <span className="flex-1">
                  {optFig ? <Figure spec={optFig} /> : <RichText>{String((item.options as any)?.[k] ?? "")}</RichText>}
                </span>
                {isKey && <span className="text-xs">✓ key</span>}
              </li>
            );
          })}
        </ul>
      )}

      {item.format === "SPR" && showAnswer && (
        <div className="text-sm text-ok">Answer: <b><RichText>{item.key}</RichText></b>{item.spr_accepted_forms ? ` (accepts: ${item.spr_accepted_forms})` : ""}</div>
      )}

      {showAnswer && item.rationale && (
        <div className="mt-3 text-xs text-gray-400 border-t border-line pt-2"><RichText>{item.rationale}</RichText></div>
      )}
      {fail && item.qa?.verify_notes?.length ? (
        <p className="mt-2 text-xs text-bad">{item.qa.verify_notes.join(" · ")}</p>
      ) : null}

      {a && (
        <div className="mt-3 flex flex-wrap gap-1 border-t border-line pt-2 text-xs">
          {a.onToggleStar && <button className="btn-ghost text-xs" onClick={() => a.onToggleStar!(item)}>{a.starred ? "★ kept" : "☆ keep"}</button>}
          {a.onRegenerate && <button className="btn-ghost text-xs" disabled={a.busy} onClick={() => a.onRegenerate!(item)}>↻ regenerate</button>}
          {a.onVariant && <button className="btn-ghost text-xs" disabled={a.busy} onClick={() => a.onVariant!(item)}>+ variant</button>}
          {a.onNudge && <button className="btn-ghost text-xs" disabled={a.busy} onClick={() => a.onNudge!(item, "easier")}>− easier</button>}
          {a.onNudge && <button className="btn-ghost text-xs" disabled={a.busy} onClick={() => a.onNudge!(item, "harder")}>+ harder</button>}
          {a.onEdit && <button className="btn-ghost text-xs" onClick={() => setEditing((v) => !v)}>✎ edit</button>}
          {a.onDelete && <button className="btn-ghost text-xs text-bad/80 hover:text-bad ml-auto" onClick={() => a.onDelete!(item)}>✕ delete</button>}
        </div>
      )}
    </div>
  );
}
