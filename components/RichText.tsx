"use client";

import React from "react";
import katex from "katex";
import { escapeHtml } from "@/lib/html";
import "katex/dist/katex.min.css";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type Segment =
  | { kind: "text"; value: string }
  | { kind: "math"; tex: string; display: boolean };

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

/**
 * Split a raw string into alternating text / math segments.
 *
 * Rules:
 *  - $$...$$ → display math  (checked first so $$ isn't consumed as two $)
 *  - $...$   → inline math   BUT only when the closing $ exists.
 *              A lone $ followed by a digit (e.g. "$5") is treated as
 *              currency and left as plain text.
 */
function parseSegments(raw: string): Segment[] {
  const segments: Segment[] = [];
  let i = 0;

  while (i < raw.length) {
    // --- display math: $$...$$
    if (raw[i] === "$" && raw[i + 1] === "$") {
      const start = i + 2;
      const end = raw.indexOf("$$", start);
      if (end !== -1) {
        segments.push({ kind: "math", tex: raw.slice(start, end), display: true });
        i = end + 2;
        continue;
      }
    }

    // --- inline math: $...$
    if (raw[i] === "$") {
      const closingIdx = raw.indexOf("$", i + 1);

      if (closingIdx !== -1) {
        const inner = raw.slice(i + 1, closingIdx);
        const trimmed = inner.trim();
        // The model sometimes wraps a plain number in $...$ (e.g. "$3$"). That is
        // neither real math nor currency — render it as clean text (no stray $),
        // so it matches the other answer choices. Covers integers, decimals,
        // grouped thousands, and a leading minus.
        if (/^-?\d[\d.,]*$/.test(trimmed)) {
          segments.push({ kind: "text", value: trimmed });
          i = closingIdx + 1;
          continue;
        }
        // Anything else between $...$ is genuine inline math.
        segments.push({ kind: "math", tex: inner, display: false });
        i = closingIdx + 1;
        continue;
      }

      // Bare $ with no closing delimiter → currency (e.g. "$5") or a stray $;
      // emit it verbatim as text.
      segments.push({ kind: "text", value: "$" });
      i++;
      continue;
    }

    // --- plain text: accumulate until the next $
    const nextDollar = raw.indexOf("$", i);
    if (nextDollar === -1) {
      segments.push({ kind: "text", value: raw.slice(i) });
      break;
    }
    segments.push({ kind: "text", value: raw.slice(i, nextDollar) });
    i = nextDollar;
  }

  return segments;
}

// ---------------------------------------------------------------------------
// Auto-upgrade: detect plain-math patterns inside text segments
// ---------------------------------------------------------------------------

/**
 * Patterns that clearly indicate math content when found standalone.
 * We only wrap sub-strings that match one of these patterns.
 * We are deliberately conservative to avoid mangling prose.
 */
const MATH_PATTERN = /(\bsqrt\([^)]+\)|\b[a-zA-Z]\^[0-9]+\b|\b[a-zA-Z][_][0-9]+\b|(?<![a-zA-Z])\b\d+\/\d+\b|<=|>=|!=|\+-|\bpi\b)/g;

/**
 * Given a text segment, split it further into text/math sub-segments by
 * detecting undelimited math patterns.
 */
function upgradeTextSegment(value: string): Segment[] {
  const result: Segment[] = [];
  let lastIndex = 0;

  MATH_PATTERN.lastIndex = 0; // reset stateful regex
  let match: RegExpExecArray | null;

  while ((match = MATH_PATTERN.exec(value)) !== null) {
    const [found] = match;
    const start = match.index;

    if (start > lastIndex) {
      result.push({ kind: "text", value: value.slice(lastIndex, start) });
    }

    // Convert common plain-math tokens to LaTeX
    const tex = toLatex(found);
    result.push({ kind: "math", tex, display: false });
    lastIndex = start + found.length;
  }

  if (lastIndex < value.length) {
    result.push({ kind: "text", value: value.slice(lastIndex) });
  }

  return result.length > 0 ? result : [{ kind: "text", value }];
}

/** Convert a matched plain-math string to a LaTeX expression. */
function toLatex(token: string): string {
  if (token === "<=") return "\\leq";
  if (token === ">=") return "\\geq";
  if (token === "!=") return "\\neq";
  if (token === "+-") return "\\pm";
  if (token === "pi") return "\\pi";
  if (token.startsWith("sqrt(")) {
    const inner = token.slice(5, -1); // strip "sqrt(" and ")"
    return `\\sqrt{${inner}}`;
  }
  // x^2, a^10 → x^{2}, a^{10}
  if (/^[a-zA-Z]\^[0-9]+$/.test(token)) {
    const [base, exp] = token.split("^");
    return `${base}^{${exp}}`;
  }
  // x_1, a_2 → x_{1}
  if (/^[a-zA-Z]_[0-9]+$/.test(token)) {
    const [base, sub] = token.split("_");
    return `${base}_{${sub}}`;
  }
  // 3/4 → \frac{3}{4}
  if (/^\d+\/\d+$/.test(token)) {
    const [num, den] = token.split("/");
    return `\\frac{${num}}{${den}}`;
  }
  return token;
}

// ---------------------------------------------------------------------------
// Rendering helpers
// ---------------------------------------------------------------------------

function renderMath(tex: string, display: boolean): string {
  try {
    return katex.renderToString(tex, {
      throwOnError: false,
      displayMode: display,
      output: "html",
    });
  } catch {
    return escapeHtml(tex); // Never insert unescaped input into the HTML fallback.
  }
}

/**
 * Render a plain-text segment, preserving newlines as <br/> elements.
 */
function TextFragment({ value }: { value: string }): JSX.Element {
  const lines = value.split("\n");
  return (
    <>
      {lines.map((line, idx) => (
        <React.Fragment key={idx}>
          {line}
          {idx < lines.length - 1 && <br />}
        </React.Fragment>
      ))}
    </>
  );
}

// ---------------------------------------------------------------------------
// Public component
// ---------------------------------------------------------------------------

// Render one raw string (no underline markers) into text/math nodes.
function renderInline(raw: string, keyPrefix: string): JSX.Element[] {
  // 1. Split into delimited segments
  const rawSegments = parseSegments(raw);
  // 2. Auto-upgrade undelimited math inside text segments
  const segments: Segment[] = rawSegments.flatMap((seg) =>
    seg.kind === "text" ? upgradeTextSegment(seg.value) : [seg]
  );

  return segments.map((seg, idx) => {
    if (seg.kind === "text") {
      return <TextFragment key={`${keyPrefix}-${idx}`} value={seg.value} />;
    }
    // math segment
    const html = renderMath(seg.tex, seg.display);
    return (
      <span key={`${keyPrefix}-${idx}`} dangerouslySetInnerHTML={{ __html: html }} />
    );
  });
}

/**
 * Split a raw string on emphasis markers into blocks. The generator wraps the
 * portion a question refers to as "the underlined sentence/portion" in
 * [U]...[/U] (and, rarely, a bolded portion in [B]...[/B]); we render those with
 * a real underline / bold so the reference in the stem is actually visible.
 * Unclosed/empty markers degrade gracefully to plain text.
 */
type Emphasis = "underline" | "bold" | null;
const EMPHASIS_RE = /\[(U|B)\]([\s\S]*?)\[\/\1\]/g;

function splitEmphasis(raw: string): { value: string; emphasis: Emphasis }[] {
  const blocks: { value: string; emphasis: Emphasis }[] = [];
  let last = 0;
  EMPHASIS_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = EMPHASIS_RE.exec(raw)) !== null) {
    if (m.index > last) blocks.push({ value: raw.slice(last, m.index), emphasis: null });
    if (m[2]) blocks.push({ value: m[2], emphasis: m[1] === "U" ? "underline" : "bold" });
    last = m.index + m[0].length;
  }
  if (last < raw.length) blocks.push({ value: raw.slice(last), emphasis: null });
  return blocks.length ? blocks : [{ value: raw, emphasis: null }];
}

export function RichText({
  children,
  className,
}: {
  children: string;
  className?: string;
}): JSX.Element {
  const blocks = splitEmphasis(children);

  return (
    <span className={className}>
      {blocks.map((block, bIdx) => {
        const nodes = renderInline(block.value, `b${bIdx}`);
        if (block.emphasis === "underline") {
          // underline-offset keeps the rule clear of descenders; print CSS inherits it.
          return (
            <span key={bIdx} className="underline underline-offset-2 decoration-1">
              {nodes}
            </span>
          );
        }
        if (block.emphasis === "bold") {
          return <strong key={bIdx}>{nodes}</strong>;
        }
        return <React.Fragment key={bIdx}>{nodes}</React.Fragment>;
      })}
    </span>
  );
}
