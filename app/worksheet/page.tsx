"use client";

import React, { useEffect, useState } from "react";
import { RichText } from "@/components/RichText";
import { Figure } from "@/lib/figures";
import type { Item } from "@/lib/specpack";
import "@/styles/worksheet-print.css";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type Edition = "student" | "teacher" | "key";

interface OrgBranding {
  name: string;
  logoUrl?: string;
  accent?: string;
  footer?: string;
}

interface WorksheetData {
  items: Item[];
  subsection: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getQueryParam(key: string): string {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get(key) ?? "";
}

function todayString(): string {
  return new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function OptionRow({
  label,
  content,
  isAnswer,
  edition,
}: {
  label: "A" | "B" | "C" | "D";
  content: string;
  isAnswer: boolean;
  edition: Edition;
}) {
  const showHighlight = isAnswer && (edition === "teacher" || edition === "key");
  return (
    <li className={`ws-option${showHighlight ? " is-answer" : ""}`}>
      <span className="ws-option-key">{label}.</span>
      <span>
        <RichText>{content}</RichText>
      </span>
      {showHighlight && (
        <span style={{ fontSize: "9pt", marginLeft: 6, color: "#1a6b1a", fontWeight: 600 }}>
          ✓
        </span>
      )}
    </li>
  );
}

function QuestionRow({
  item,
  index,
  edition,
}: {
  item: Item;
  index: number;
  edition: Edition;
}) {
  const showAnswer = edition === "teacher";

  return (
    <div className="ws-question">
      <div className="ws-question-header">
        <span className="ws-q-number">{index + 1}.</span>
        <span className={`ws-q-badge tier-${item.tier}`}>{item.tier}</span>
        <span className="ws-q-badge">{item.format}</span>
        <span className="ws-q-badge">{item.type_tag}</span>
      </div>

      {item.passage && (
        <div style={{ margin: "6px 0 10px", padding: "6px 10px", border: "1px solid #ddd", borderRadius: 4, fontSize: "10.5pt", lineHeight: 1.5 }}>
          <RichText>{item.passage}</RichText>
          {item.attribution && (
            <div style={{ marginTop: 4, fontSize: "8.5pt", fontStyle: "italic", color: "#555" }}>{item.attribution}</div>
          )}
        </div>
      )}

      {item.figure && (
        <div className="ws-figure">
          <Figure spec={item.figure} />
        </div>
      )}

      <div className="ws-stem">
        <RichText>{item.stem}</RichText>
      </div>

      {item.format === "MC" && item.options && (
        <ul className="ws-options">
          {(["A", "B", "C", "D"] as const).map((k) => {
            const optFig = item.optionFigures?.[k];
            const optText = String((item.options as Record<string, string>)[k] ?? "");
            if (!optText && !optFig) return null;
            return (
              <li
                key={k}
                className={`ws-option${
                  item.key === k && (edition === "teacher" || edition === "key")
                    ? " is-answer"
                    : ""
                }`}
              >
                <span className="ws-option-key">{k}.</span>
                <span>
                  {optFig ? <Figure spec={optFig} /> : <RichText>{optText}</RichText>}
                </span>
                {item.key === k && (edition === "teacher" || edition === "key") && (
                  <span
                    style={{
                      fontSize: "9pt",
                      marginLeft: 6,
                      color: "#1a6b1a",
                      fontWeight: 600,
                    }}
                  >
                    ✓
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {item.format === "SPR" && edition === "student" && (
        <div className="ws-spr-blank">
          <span>Answer:</span>
          <span className="ws-spr-box" aria-label="answer box" />
        </div>
      )}

      {item.format === "SPR" && showAnswer && (
        <div className="ws-answer-reveal">
          <strong>Answer:</strong>{" "}
          <RichText>{item.key}</RichText>
          {item.spr_accepted_forms && (
            <span style={{ marginLeft: 8, color: "#3a7a3a" }}>
              (also accepts: {item.spr_accepted_forms})
            </span>
          )}
        </div>
      )}

      {showAnswer && item.format === "MC" && (
        <div className="ws-answer-reveal">
          <strong>Key:</strong> {item.key}
        </div>
      )}

      {showAnswer && item.rationale && (
        <div className="ws-rationale">
          <strong>Rationale:</strong> <RichText>{item.rationale}</RichText>
        </div>
      )}
    </div>
  );
}

function AnswerKeyTable({ items }: { items: Item[] }) {
  const cols = 5;
  const rows: Item[][] = [];
  for (let i = 0; i < items.length; i += cols) {
    rows.push(items.slice(i, i + cols));
  }

  return (
    <div>
      <h2
        style={{
          fontSize: "15pt",
          fontWeight: 700,
          color: "#111",
          borderBottom: "2px solid #222",
          paddingBottom: 6,
          marginBottom: 12,
        }}
      >
        Answer Key
      </h2>
      <table className="ws-key-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Key</th>
            <th>Format</th>
            <th>Tier</th>
            <th>Type</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, idx) => (
            <tr key={item.item_id}>
              <td>{idx + 1}</td>
              <td>
                <strong>
                  <RichText>{item.key}</RichText>
                </strong>
              </td>
              <td>{item.format}</td>
              <td>{item.tier}</td>
              <td>{item.type_tag}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

export default function WorksheetPage() {
  const [data, setData] = useState<WorksheetData | null>(null);
  const [edition, setEdition] = useState<Edition>("student");
  const [branding, setBranding] = useState<OrgBranding>({ name: "SAT Prep" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError(null);

      // --- Read query params
      const bankId = getQueryParam("bank");
      const src = getQueryParam("src");
      const editionParam = getQueryParam("edition") as Edition;
      const orgOverride = getQueryParam("org");

      if (editionParam && ["student", "teacher", "key"].includes(editionParam)) {
        setEdition(editionParam);
      }

      // --- Branding: try /api/org, fall back to orgOverride or defaults
      try {
        const orgRes = await fetch("/api/org");
        if (orgRes.ok) {
          const orgJson = (await orgRes.json()) as OrgBranding;
          setBranding({
            name: orgOverride || orgJson.name || "SAT Prep",
            logoUrl: orgJson.logoUrl,
            accent: orgJson.accent,
            footer: orgJson.footer,
          });
        } else if (orgOverride) {
          setBranding((prev) => ({ ...prev, name: orgOverride }));
        }
      } catch {
        // /api/org not implemented — ignore
        if (orgOverride) {
          setBranding((prev) => ({ ...prev, name: orgOverride }));
        }
      }

      // --- Load items
      if (bankId) {
        try {
          const res = await fetch(`/api/banks/${encodeURIComponent(bankId)}`);
          if (!res.ok) {
            setError(res.status === 404 ? "Question bank not found." : "Failed to load bank.");
            setLoading(false);
            return;
          }
          const json = (await res.json()) as { bank: { items: Item[]; name: string; subsection_id: string } };
          setData({ items: json.bank.items, subsection: json.bank.name || json.bank.subsection_id });
        } catch {
          setError("Network error loading question bank.");
        }
      } else if (src === "session") {
        try {
          const raw = sessionStorage.getItem("worksheet_items");
          if (!raw) {
            setError('No worksheet data found in session. Use ?bank=<id> or set sessionStorage key "worksheet_items".');
            setLoading(false);
            return;
          }
          const parsed = JSON.parse(raw) as WorksheetData;
          setData(parsed);
        } catch {
          setError("Failed to parse worksheet_items from sessionStorage.");
        }
      } else {
        setError(
          "No source specified. Add ?bank=<id> to load a saved bank, or ?src=session to use sessionStorage."
        );
      }

      setLoading(false);
    }

    load();
  }, []);

  // --- Loading / error states
  if (loading) {
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          minHeight: "100vh",
          background: "#fff",
          color: "#333",
          fontFamily: "Georgia, serif",
          fontSize: "14pt",
        }}
      >
        Loading worksheet…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          minHeight: "100vh",
          background: "#fff",
          color: "#a00",
          fontFamily: "Georgia, serif",
          fontSize: "13pt",
          padding: 40,
          textAlign: "center",
        }}
      >
        <strong>Worksheet error</strong>
        <p style={{ color: "#444", marginTop: 12 }}>{error ?? "No data."}</p>
      </div>
    );
  }

  const { items, subsection } = data;

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  return (
    <>
      {/* Print button — hidden via @media print in worksheet-print.css */}
      <div className="ws-print-bar">
        <button
          className="ws-print-btn"
          onClick={() => window.print()}
          aria-label="Print or save as PDF"
        >
          ⬇ Print / Save as PDF
        </button>
        <span className={`ws-edition-banner edition-${edition}`}>
          {edition === "student" ? "Student Copy" : edition === "teacher" ? "Teacher Copy" : "Answer Key"}
        </span>
      </div>

      {/* Worksheet body */}
      <div className="ws-page">
        {/* Header */}
        <header className="ws-header">
          <div className="ws-header-left">
            {branding.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={branding.logoUrl} alt={branding.name} className="ws-logo" />
            ) : (
              <span className="ws-org-name">{branding.name}</span>
            )}
            <span className="ws-meta">Generated {todayString()}</span>
          </div>
          <div
            style={{
              textAlign: "right",
              fontSize: "9pt",
              color: "#555",
              fontFamily: "sans-serif",
            }}
          >
            <span>SAT Question Engine</span>
          </div>
        </header>

        {/* Title */}
        <h1 className="ws-title">{subsection}</h1>
        <p className="ws-instructions">
          {edition === "key"
            ? "Answer Key — Do not distribute to students."
            : "Choose the best answer for each multiple-choice question. For student-produced response questions, write your answer in the box provided."}
        </p>

        {/* Name / Date fields (student + teacher editions) */}
        {edition !== "key" && (
          <div className="ws-fields">
            <div className="ws-field">
              <span className="ws-field-label">Name:</span>
              <span className="ws-field-line" aria-hidden="true" />
            </div>
            <div className="ws-field">
              <span className="ws-field-label">Date:</span>
              <span className="ws-field-line" aria-hidden="true" />
            </div>
          </div>
        )}

        {/* Body: questions or compact key */}
        {edition === "key" ? (
          <AnswerKeyTable items={items} />
        ) : (
          <main>
            {items.map((item, idx) => (
              <QuestionRow key={item.item_id} item={item} index={idx} edition={edition} />
            ))}
          </main>
        )}

        {/* Footer */}
        <footer className="ws-footer">
          <span>{branding.footer ?? `${branding.name} · Confidential`}</span>
          {/* page number appended by CSS counter in print mode */}
        </footer>
      </div>
    </>
  );
}
