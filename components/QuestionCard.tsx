"use client";
import type { Item } from "@/lib/specpack";

const tierColor: Record<string, string> = {
  Easy: "bg-ok/20 text-ok", Medium: "bg-warn/20 text-warn", Hard: "bg-bad/20 text-bad",
};

export function QuestionCard({ item, index, showAnswer }: { item: Item; index: number; showAnswer: boolean }) {
  const fail = item.qa?.verify_pass === false;
  return (
    <div className={`card p-4 ${fail ? "border-bad/60" : ""}`}>
      <div className="flex items-center gap-2 mb-2 text-xs">
        <span className="text-gray-500">#{index + 1}</span>
        <span className="pill bg-white/5 text-gray-300">{item.format}</span>
        <span className={`pill ${tierColor[item.tier] ?? "bg-white/5"}`}>{item.tier}</span>
        <span className="pill bg-accent2/15 text-accent2">{item.type_tag}</span>
        {fail && <span className="pill bg-bad/20 text-bad">verify ✗</span>}
        {!fail && <span className="pill bg-ok/15 text-ok">verify ✓</span>}
        <span className="ml-auto text-gray-600">{item.item_id}</span>
      </div>

      <p className="text-sm whitespace-pre-wrap mb-3">{item.stem}</p>

      {item.format === "MC" && item.options && (
        <ul className="space-y-1 text-sm">
          {(["A", "B", "C", "D"] as const).map((k) => {
            const isKey = showAnswer && item.key === k;
            return (
              <li key={k} className={`flex gap-2 rounded px-2 py-1 ${isKey ? "bg-ok/15 text-ok" : ""}`}>
                <span className="font-semibold">{k}.</span>
                <span>{(item.options as any)?.[k]}</span>
                {isKey && <span className="ml-auto text-xs">✓ key</span>}
              </li>
            );
          })}
        </ul>
      )}

      {item.format === "SPR" && showAnswer && (
        <div className="text-sm text-ok">Answer: <b>{item.key}</b>{item.spr_accepted_forms ? ` (accepts: ${item.spr_accepted_forms})` : ""}</div>
      )}

      {showAnswer && item.rationale && (
        <p className="mt-3 text-xs text-gray-400 border-t border-line pt-2">{item.rationale}</p>
      )}
      {fail && item.qa?.verify_notes?.length ? (
        <p className="mt-2 text-xs text-bad">{item.qa.verify_notes.join(" · ")}</p>
      ) : null}
    </div>
  );
}
