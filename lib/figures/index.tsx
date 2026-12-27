/**
 * lib/figures/index.tsx
 * Deterministic SVG/HTML figure renderer for the SAT Question Engine.
 * Renders on a white card so figures look like a real test (dark on white).
 */

"use client";

import React from "react";
import type {
  FigureSpec,
  FunctionGraph,
  GeometryFigure,
  DataPlot,
  DataTable,
  NumberLine,
  Pt,
  PointRef,
} from "../figure-spec";
import katex from "katex";
import { escapeHtml } from "../html";
import { validateFigure } from "../item-validation";
import { compileExpr as compileMathExpr, findIntersections } from "../mathexpr";

// ---------------------------------------------------------------------------
// Shared constants & helpers
// ---------------------------------------------------------------------------

// Render a short string that may contain $...$ math (table headers/cells) with KaTeX.
// A plain number wrapped in $...$ (e.g. "$3$") renders as text, matching RichText. The
// KaTeX stylesheet is already loaded app-wide (via RichText on every question page), so
// we intentionally do NOT import the CSS here.
function InlineMath({ text }: { text: string }): JSX.Element {
  const parts: React.ReactNode[] = [];
  const re = /\$([^$]+)\$/g;
  let last = 0, key = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const inner = m[1].trim();
    if (/^-?\d[\d.,]*$/.test(inner)) {
      parts.push(inner);
    } else {
      let html = escapeHtml(inner);
      try { html = katex.renderToString(inner, { throwOnError: false, output: "html" }); } catch { /* fall back to raw */ }
      parts.push(<span key={key++} dangerouslySetInnerHTML={{ __html: html }} />);
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts.length ? parts : text}</>;
}

// A cell/header counts as numeric if it's a number or a numeric-looking string
// ("48%", "11.4", "$5", "1,000") — used to right-align whole numeric columns.
function isNumericCellValue(v: unknown): boolean {
  if (typeof v === "number") return Number.isFinite(v);
  if (typeof v !== "string") return false;
  const t = v.trim().replace(/^[-$]?/, "").replace(/[,%]/g, "");
  return t !== "" && Number.isFinite(Number(t));
}

const W = 360;
const H = 260;
const PAD = 36; // padding inside SVG canvas

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

/** Wrap any renderer in a white rounded card with optional title/alt */
function FigureCard({
  title,
  alt,
  children,
}: {
  title?: string;
  alt?: string;
  children: React.ReactNode;
}) {
  return (
    <figure
      aria-label={alt}
      style={{
        display: "inline-flex",
        flexDirection: "column",
        alignItems: "center",
        background: "#ffffff",
        borderRadius: 12,
        padding: "12px 16px",
        boxShadow: "0 2px 12px rgba(0,0,0,0.18)",
        margin: 0,
      }}
    >
      {alt && (
        <span
          style={{
            position: "absolute",
            width: 1,
            height: 1,
            overflow: "hidden",
            clip: "rect(0,0,0,0)",
            whiteSpace: "nowrap",
          }}
        >
          {alt}
        </span>
      )}
      {children}
      {title && (
        <figcaption
          style={{
            marginTop: 6,
            fontSize: 12,
            color: "#444",
            fontFamily: "serif",
            textAlign: "center",
          }}
        >
          {title}
        </figcaption>
      )}
    </figure>
  );
}

/** Small error box rendered when a spec is malformed */
function FigureUnavailable({ reason }: { reason?: string }) {
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: W,
        height: 60,
        background: "#fff8f8",
        border: "1px solid #f99",
        borderRadius: 8,
        color: "#a00",
        fontSize: 12,
        fontFamily: "sans-serif",
        padding: "0 12px",
        boxSizing: "border-box",
      }}
    >
      figure unavailable{reason ? `: ${reason}` : ""}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Coordinate mapping helpers
// ---------------------------------------------------------------------------

/** Map a data x-value into SVG pixel space */
function scaleX(x: number, xRange: [number, number], svgW: number, pad: number) {
  return pad + ((x - xRange[0]) / (xRange[1] - xRange[0])) * (svgW - 2 * pad);
}

/** Map a data y-value into SVG pixel space (flips: math y-up → SVG y-down) */
function scaleY(y: number, yRange: [number, number], svgH: number, pad: number) {
  return svgH - pad - ((y - yRange[0]) / (yRange[1] - yRange[0])) * (svgH - 2 * pad);
}

// ---------------------------------------------------------------------------
// 1. FunctionGraph
// ---------------------------------------------------------------------------

function FunctionGraphRenderer({ spec }: { spec: FunctionGraph }) {
  const { xRange, yRange, functions = [], points = [], segments = [], showGrid = true } = spec;
  if (xRange[0] >= xRange[1] || yRange[0] >= yRange[1]) {
    return <FigureUnavailable reason="invalid ranges" />;
  }

  const svgW = W;
  const svgH = H;
  const pad = PAD;

  const sx = (x: number) => scaleX(x, xRange, svgW, pad);
  const sy = (y: number) => scaleY(y, yRange, svgH, pad);

  // Grid lines
  const gridLines: React.ReactNode[] = [];
  if (showGrid) {
    const xSpan = xRange[1] - xRange[0];
    const ySpan = yRange[1] - yRange[0];
    const xStep = niceStep(xSpan / 8);
    const yStep = niceStep(ySpan / 8);

    for (
      let gx = Math.ceil(xRange[0] / xStep) * xStep;
      gx <= xRange[1] + xStep * 0.01;
      gx += xStep
    ) {
      const gxv = Math.round(gx * 1e8) / 1e8;
      if (gxv < xRange[0] || gxv > xRange[1]) continue;
      const px = sx(gxv);
      gridLines.push(
        <line key={`gx${gxv}`} x1={px} y1={pad} x2={px} y2={svgH - pad} stroke="#e0e0e0" strokeWidth={1} />
      );
      if (Math.abs(gxv) > 0.001) {
        gridLines.push(
          <text key={`gxt${gxv}`} x={px} y={svgH - pad + 14} textAnchor="middle" fontSize={9} fill="#666">
            {formatTick(gxv)}
          </text>
        );
      }
    }
    for (
      let gy = Math.ceil(yRange[0] / yStep) * yStep;
      gy <= yRange[1] + yStep * 0.01;
      gy += yStep
    ) {
      const gyv = Math.round(gy * 1e8) / 1e8;
      if (gyv < yRange[0] || gyv > yRange[1]) continue;
      const py = sy(gyv);
      gridLines.push(
        <line key={`gy${gyv}`} x1={pad} y1={py} x2={svgW - pad} y2={py} stroke="#e0e0e0" strokeWidth={1} />
      );
      if (Math.abs(gyv) > 0.001) {
        gridLines.push(
          <text key={`gyt${gyv}`} x={pad - 4} y={py + 3} textAnchor="end" fontSize={9} fill="#666">
            {formatTick(gyv)}
          </text>
        );
      }
    }
  }

  // Axes with arrows
  const axisColor = "#333";
  const arrowSize = 6;
  const axes: React.ReactNode[] = [];

  const yCross = clamp(sy(0), pad, svgH - pad);
  axes.push(
    <line key="xaxis" x1={pad} y1={yCross} x2={svgW - pad} y2={yCross} stroke={axisColor} strokeWidth={1.5} />
  );
  axes.push(
    <polygon
      key="xarrow"
      points={`${svgW - pad},${yCross} ${svgW - pad - arrowSize},${yCross - arrowSize / 2} ${svgW - pad - arrowSize},${yCross + arrowSize / 2}`}
      fill={axisColor}
    />
  );
  axes.push(
    <text key="xlabel" x={svgW - pad + 10} y={yCross + 4} fontSize={11} fill={axisColor} fontStyle="italic">
      x
    </text>
  );

  const xCross = clamp(sx(0), pad, svgW - pad);
  axes.push(
    <line key="yaxis" x1={xCross} y1={svgH - pad} x2={xCross} y2={pad} stroke={axisColor} strokeWidth={1.5} />
  );
  axes.push(
    <polygon
      key="yarrow"
      points={`${xCross},${pad} ${xCross - arrowSize / 2},${pad + arrowSize} ${xCross + arrowSize / 2},${pad + arrowSize}`}
      fill={axisColor}
    />
  );
  axes.push(
    <text key="ylabel" x={xCross + 4} y={pad - 6} fontSize={11} fill={axisColor} fontStyle="italic">
      y
    </text>
  );

  // Function curves
  const COLORS = ["#1a7abf", "#c0392b", "#27ae60", "#8e44ad", "#e67e22"];
  const curves: React.ReactNode[] = [];
  functions.forEach((fn, fi) => {
    try {
      const compiled = compileMathExpr(fn.expr);
      if (!compiled) return;

      const N = 400;
      const xStep = (xRange[1] - xRange[0]) / N;
      const pathParts: string[] = [];
      let prevValid = false;

      for (let i = 0; i <= N; i++) {
        const xv = xRange[0] + i * xStep;
        let yv: number;
        try {
          yv = compiled(xv);
        } catch {
          prevValid = false;
          continue;
        }
        const yMargin = (yRange[1] - yRange[0]) * 0.05;
        if (!isFinite(yv) || yv < yRange[0] - yMargin || yv > yRange[1] + yMargin) {
          prevValid = false;
          continue;
        }
        const px = sx(xv);
        const py = sy(yv);
        if (!prevValid) {
          pathParts.push(`M ${px.toFixed(2)} ${py.toFixed(2)}`);
        } else {
          pathParts.push(`L ${px.toFixed(2)} ${py.toFixed(2)}`);
        }
        prevValid = true;
      }

      if (pathParts.length > 0) {
        const color = fn.color ?? COLORS[fi % COLORS.length];
        curves.push(
          <path
            key={`fn${fi}`}
            d={pathParts.join(" ")}
            fill="none"
            stroke={color}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
        if (fn.label) {
          // Scan candidate x positions (right→left) and place the label at the first one
          // where the curve is inside the view, so labels aren't dropped when the curve
          // exits the top at the right edge.
          let placed = false;
          for (let frac = 0.92; frac >= 0.1 && !placed; frac -= 0.08) {
            const labelX = xRange[0] + (xRange[1] - xRange[0]) * frac;
            let labelY: number;
            try { labelY = compiled(labelX); } catch { continue; }
            if (isFinite(labelY) && labelY >= yRange[0] && labelY <= yRange[1]) {
              curves.push(
                <text key={`fnl${fi}`} x={sx(labelX) + 4} y={sy(labelY) - 4} fontSize={10} fill={color} fontStyle="italic">
                  {fn.label}
                </text>
              );
              placed = true;
            }
          }
        }
      }
    } catch {
      // skip malformed expression
    }
  });

  // Segments
  const segElems: React.ReactNode[] = segments.map((seg, si) => (
    <g key={`seg${si}`}>
      <line
        x1={sx(seg.from[0])}
        y1={sy(seg.from[1])}
        x2={sx(seg.to[0])}
        y2={sy(seg.to[1])}
        stroke="#555"
        strokeWidth={1.5}
      />
      {seg.label && (
        <text
          x={(sx(seg.from[0]) + sx(seg.to[0])) / 2 + 4}
          y={(sy(seg.from[1]) + sy(seg.to[1])) / 2 - 4}
          fontSize={10}
          fill="#333"
        >
          {seg.label}
        </text>
      )}
    </g>
  ));

  // Computed intersections — mark the ACTUAL crossings of the plotted functions so a
  // system's solution is always drawn exactly on both curves (not where the model guessed).
  const interElems: React.ReactNode[] = [];
  if (spec.markIntersections && functions.length >= 2) {
    const compiled = functions.map((f) => compileMathExpr(f.expr)).filter(Boolean) as ((x: number) => number)[];
    const seen: { x: number; y: number }[] = [];
    for (let i = 0; i < compiled.length; i++) {
      for (let j = i + 1; j < compiled.length; j++) {
        for (const p of findIntersections(compiled[i], compiled[j], xRange[0], xRange[1])) {
          if (p.y < yRange[0] || p.y > yRange[1]) continue;
          if (seen.some((q) => Math.abs(q.x - p.x) < 1e-3 && Math.abs(q.y - p.y) < 1e-3)) continue;
          seen.push(p);
          const lbl = `(${Number(p.x.toFixed(2))}, ${Number(p.y.toFixed(2))})`;
          interElems.push(
            <g key={`int${i}_${j}_${seen.length}`}>
              <circle cx={sx(p.x)} cy={sy(p.y)} r={4} fill="#1a7abf" stroke="#1a7abf" strokeWidth={1.5} />
              <text x={sx(p.x) + 6} y={sy(p.y) - 6} fontSize={10} fill="#333">{lbl}</text>
            </g>
          );
        }
      }
    }
  }

  // Points — skip any that fall outside the plotted range, so a stray/mis-emitted point
  // can't render clipped below or beside the plot box.
  const ptElems: React.ReactNode[] = points.map((pt, pi) => {
    if (pt.x < xRange[0] || pt.x > xRange[1] || pt.y < yRange[0] || pt.y > yRange[1]) return null;
    return (
      <g key={`pt${pi}`}>
        <circle
          cx={sx(pt.x)}
          cy={sy(pt.y)}
          r={4}
          fill={pt.open ? "#fff" : "#1a7abf"}
          stroke="#1a7abf"
          strokeWidth={1.5}
        />
        {pt.label && (
          <text x={sx(pt.x) + 6} y={sy(pt.y) - 6} fontSize={10} fill="#333">
            {pt.label}
          </text>
        )}
      </g>
    );
  });

  // Axis labels (rendered when the model supplies them, e.g. "Hours" / "Total cost").
  const axisLabels: React.ReactNode[] = [];
  if (spec.xLabel) axisLabels.push(
    <text key="xl" x={svgW / 2} y={svgH - 3} textAnchor="middle" fontSize={10} fill="#555">{spec.xLabel}</text>
  );
  if (spec.yLabel) axisLabels.push(
    <text key="yl" x={10} y={svgH / 2} textAnchor="middle" fontSize={10} fill="#555" transform={`rotate(-90, 10, ${svgH / 2})`}>{spec.yLabel}</text>
  );

  return (
    <FigureCard title={spec.title} alt={spec.alt}>
      <svg width={svgW} height={svgH} viewBox={`0 0 ${svgW} ${svgH}`} style={{ display: "block" }}>
        <rect width={svgW} height={svgH} fill="#fff" />
        {gridLines}
        {axes}
        {curves}
        {segElems}
        {ptElems}
        {interElems}
        {axisLabels}
      </svg>
    </FigureCard>
  );
}

// ---------------------------------------------------------------------------
// 2. Geometry
// ---------------------------------------------------------------------------

interface ResolvedPoint {
  x: number;
  y: number;
}

function resolvePointRef(ref: PointRef, pointsMap: Map<string, ResolvedPoint>): ResolvedPoint | null {
  if (Array.isArray(ref)) {
    const pt = ref as Pt;
    return { x: pt[0], y: pt[1] };
  }
  return pointsMap.get(ref as string) ?? null;
}

// Place a label relative to an anchor by pushing it OUTWARD from the figure's centroid,
// so labels sit clear of the shape's lines instead of on top of them. Returns the text
// position plus the SVG anchor/baseline that keep the text away from the anchor point.
function outwardLabel(px: number, py: number, cx: number, cy: number, dist: number) {
  let dx = px - cx, dy = py - cy;
  const m = Math.hypot(dx, dy) || 1;
  dx /= m; dy /= m;
  return {
    x: px + dx * dist,
    y: py + dy * dist,
    anchor: dx > 0.35 ? "start" : dx < -0.35 ? "end" : "middle",
    baseline: dy > 0.35 ? "hanging" : dy < -0.35 ? "auto" : "middle",
  } as const;
}

// A point label that names a vertex is a short token (A, B, C, O, P₁). A label containing
// a digit or unit is a MEASUREMENT annotation, not a vertex — it should render as text only
// (no dot) so we don't scatter stray dots through the figure.
function isMeasurementLabel(label?: string): boolean {
  return !!label && /\d/.test(label);
}

// Exact constructions the renderer solves so derived points are mathematically correct.
function footProjection(p: ResolvedPoint, a: ResolvedPoint, b: ResolvedPoint): ResolvedPoint {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return { x: a.x, y: a.y };
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  return { x: a.x + t * dx, y: a.y + t * dy };
}

function lineIntersection(a1: ResolvedPoint, a2: ResolvedPoint, b1: ResolvedPoint, b2: ResolvedPoint): ResolvedPoint | null {
  const d = (a1.x - a2.x) * (b1.y - b2.y) - (a1.y - a2.y) * (b1.x - b2.x);
  if (Math.abs(d) < 1e-9) return null; // parallel
  const pa = a1.x * a2.y - a1.y * a2.x;
  const pb = b1.x * b2.y - b1.y * b2.x;
  return {
    x: (pa * (b1.x - b2.x) - (a1.x - a2.x) * pb) / d,
    y: (pa * (b1.y - b2.y) - (a1.y - a2.y) * pb) / d,
  };
}

// Resolve every point to an exact coordinate: literal x/y first, then constructed points
// (which may depend on other constructed points), iterating until nothing else resolves.
type RenderedPoint = { id: string; x: number; y: number; label?: string };

function resolveGeometryPoints(pts: NonNullable<GeometryFigure["points"]>): {
  map: Map<string, ResolvedPoint>;
  rendered: RenderedPoint[];
} {
  const map = new Map<string, ResolvedPoint>();
  for (const p of pts) if (p.x != null && p.y != null) map.set(p.id, { x: p.x, y: p.y });

  let changed = true, guard = 0;
  while (changed && guard++ < 12) {
    changed = false;
    for (const p of pts) {
      if (map.has(p.id) || !p.construct) continue;
      const c = p.construct;
      const r = (ref: any) => resolvePointRef(ref, map);
      let pt: ResolvedPoint | null = null;
      if (c.type === "midpoint") { const a = r(c.a), b = r(c.b); if (a && b) pt = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
      else if (c.type === "foot") { const f = r(c.from), a = r(c.onA), b = r(c.onB); if (f && a && b) pt = footProjection(f, a, b); }
      else if (c.type === "intersection") { const a1 = r(c.a1), a2 = r(c.a2), b1 = r(c.b1), b2 = r(c.b2); if (a1 && a2 && b1 && b2) pt = lineIntersection(a1, a2, b1, b2); }
      else if (c.type === "onCircle") { const ctr = r(c.center); if (ctr) { const t = (c.angleDeg * Math.PI) / 180; pt = { x: ctr.x + c.r * Math.cos(t), y: ctr.y + c.r * Math.sin(t) }; } }
      if (pt) { map.set(p.id, pt); changed = true; }
    }
  }

  const rendered = pts
    .map((p): RenderedPoint | null => { const rp = map.get(p.id); return rp ? { id: p.id, x: rp.x, y: rp.y, label: p.label } : null; })
    .filter((p): p is RenderedPoint => p !== null);
  return { map, rendered };
}

function GeometryRenderer({ spec }: { spec: GeometryFigure }) {
  const { points: rawPoints = [], segments = [], polygons = [], circles = [], ellipses = [], angles = [], labels = [] } = spec;

  // Resolve constructed points (feet, intersections, midpoints) to exact coordinates.
  const { map: pointsMap, rendered: points } = resolveGeometryPoints(rawPoints);

  // Snap points that are clearly meant to lie on a circle exactly onto it, so on-circle
  // points (and the radii drawn to them) never float inside/outside due to imperfect
  // model coordinates. Only snaps points already near the circle, never the center.
  for (const circ of circles) {
    const c = resolvePointRef(circ.center, pointsMap);
    if (!c) continue;
    for (const p of points) {
      if (p.x === c.x && p.y === c.y) continue;
      const d = Math.hypot(p.x - c.x, p.y - c.y);
      if (d > 0 && Math.abs(d - circ.r) <= Math.max(0.2 * circ.r, 0.5)) {
        const k = circ.r / d;
        p.x = c.x + (p.x - c.x) * k;
        p.y = c.y + (p.y - c.y) * k;
        pointsMap.set(p.id, { x: p.x, y: p.y });
      }
    }
  }

  // Collect all coordinates for auto-fit
  const allCoords: ResolvedPoint[] = [];
  for (const p of points) allCoords.push({ x: p.x, y: p.y });
  for (const seg of segments) {
    const a = resolvePointRef(seg.from, pointsMap);
    const b = resolvePointRef(seg.to, pointsMap);
    if (a) allCoords.push(a);
    if (b) allCoords.push(b);
  }
  for (const poly of polygons) {
    for (const pr of poly.points) {
      const p = resolvePointRef(pr, pointsMap);
      if (p) allCoords.push(p);
    }
  }
  for (const el of ellipses) {
    allCoords.push({ x: el.cx - el.rx, y: el.cy - el.ry });
    allCoords.push({ x: el.cx + el.rx, y: el.cy + el.ry });
  }
  for (const circ of circles) {
    const c = resolvePointRef(circ.center, pointsMap);
    if (c) {
      allCoords.push({ x: c.x - circ.r, y: c.y - circ.r });
      allCoords.push({ x: c.x + circ.r, y: c.y + circ.r });
    }
  }
  for (const lbl of labels) allCoords.push({ x: lbl.x, y: lbl.y });

  const svgW = W;
  const svgH = H;
  // Extra room so outward-pushed vertex/measurement labels don't clip at the edges.
  const pad = PAD + 20;

  let xMin = 0, xMax = 1, yMin = 0, yMax = 1;
  if (allCoords.length > 0) {
    xMin = Math.min(...allCoords.map((c) => c.x));
    xMax = Math.max(...allCoords.map((c) => c.x));
    yMin = Math.min(...allCoords.map((c) => c.y));
    yMax = Math.max(...allCoords.map((c) => c.y));
  }
  if (xMin === xMax) { xMin -= 1; xMax += 1; }
  if (yMin === yMax) { yMin -= 1; yMax += 1; }

  // UNIFORM scale (same units-per-pixel on both axes) so circles stay round, right angles
  // stay square, and points that lie on a circle/line actually render on it. Independent
  // x/y scaling distorted every geometry figure. The shape is centered in the canvas.
  const spanX = xMax - xMin, spanY = yMax - yMin;
  const s = Math.min((svgW - 2 * pad) / (spanX || 1), (svgH - 2 * pad) / (spanY || 1));
  const offX = (svgW - spanX * s) / 2;
  const offY = (svgH - spanY * s) / 2;
  const sx = (x: number) => offX + (x - xMin) * s;
  const sy = (y: number) => svgH - offY - (y - yMin) * s; // flip: math y-up → SVG y-down

  // Figure centroid in SCREEN space — the reference for pushing every label outward so it
  // clears the shape. Built from actual vertices (points + segment/polygon endpoints), not
  // label positions, so annotations don't drag the centroid around.
  const vertexScreen: ResolvedPoint[] = [];
  for (const p of points) vertexScreen.push({ x: sx(p.x), y: sy(p.y) });
  for (const seg of segments) {
    const a = resolvePointRef(seg.from, pointsMap), b = resolvePointRef(seg.to, pointsMap);
    if (a) vertexScreen.push({ x: sx(a.x), y: sy(a.y) });
    if (b) vertexScreen.push({ x: sx(b.x), y: sy(b.y) });
  }
  for (const poly of polygons) for (const pr of poly.points) {
    const p = resolvePointRef(pr, pointsMap);
    if (p) vertexScreen.push({ x: sx(p.x), y: sy(p.y) });
  }
  const cX = vertexScreen.length ? vertexScreen.reduce((s, p) => s + p.x, 0) / vertexScreen.length : svgW / 2;
  const cY = vertexScreen.length ? vertexScreen.reduce((s, p) => s + p.y, 0) / vertexScreen.length : svgH / 2;

  // Polygons (filled, drawn first)
  const polyElems: React.ReactNode[] = polygons.map((poly, pi) => {
    const pts = poly.points
      .map((pr) => resolvePointRef(pr, pointsMap))
      .filter((p): p is ResolvedPoint => p !== null);
    if (pts.length < 2) return null;
    const d =
      pts.map((p, i) => `${i === 0 ? "M" : "L"} ${sx(p.x).toFixed(1)} ${sy(p.y).toFixed(1)}`).join(" ") + " Z";
    return (
      <path
        key={`poly${pi}`}
        d={d}
        fill={poly.fill ?? "rgba(173,216,230,0.3)"}
        stroke="#2c5f8a"
        strokeWidth={1.5}
      />
    );
  });

  // Circles
  const circleElems: React.ReactNode[] = circles.map((circ, ci) => {
    const c = resolvePointRef(circ.center, pointsMap);
    if (!c) return null;
    const rPx = circ.r * s; // uniform scale → a circle of radius r renders as a true circle
    return (
      <g key={`circ${ci}`}>
        <circle
          cx={sx(c.x)}
          cy={sy(c.y)}
          r={rPx}
          fill="rgba(173,216,230,0.15)"
          stroke="#2c5f8a"
          strokeWidth={1.5}
        />
        {circ.label && (
          <text x={sx(c.x) + rPx * 0.7 + 4} y={sy(c.y) - rPx * 0.7 - 4} fontSize={11} fill="#333">
            {circ.label}
          </text>
        )}
      </g>
    );
  });

  // Ellipses — the circular faces of 3-D solids (cylinder/cone) drawn in oblique view.
  const ellipseElems: React.ReactNode[] = ellipses.map((el, ei) => {
    const cx = sx(el.cx), cy = sy(el.cy), rxp = el.rx * s, ryp = el.ry * s;
    if (el.backHalfDashed) {
      // Front (near) half solid, back (far) half dashed. In screen space the near half is
      // the lower one (larger y); sweep-flag 0 from left→right bulges down (front).
      const L = `${(cx - rxp).toFixed(1)} ${cy.toFixed(1)}`;
      const R = `${(cx + rxp).toFixed(1)} ${cy.toFixed(1)}`;
      return (
        <g key={`el${ei}`}>
          <path d={`M ${L} A ${rxp} ${ryp} 0 0 0 ${R}`} fill="none" stroke="#2c5f8a" strokeWidth={1.5} />
          <path d={`M ${L} A ${rxp} ${ryp} 0 0 1 ${R}`} fill="none" stroke="#2c5f8a" strokeWidth={1.5} strokeDasharray="5,4" />
        </g>
      );
    }
    return (
      <ellipse
        key={`el${ei}`}
        cx={cx} cy={cy} rx={rxp} ry={ryp}
        fill="none" stroke="#2c5f8a" strokeWidth={1.5}
        strokeDasharray={el.dashed ? "5,4" : undefined}
      />
    );
  });

  // Segments with optional tick marks for congruence
  const segElems: React.ReactNode[] = segments.map((seg, si) => {
    const a = resolvePointRef(seg.from, pointsMap);
    const b = resolvePointRef(seg.to, pointsMap);
    if (!a || !b) return null;
    if (a.x === b.x && a.y === b.y) return null; // skip degenerate self-segments (from === to)
    const ax = sx(a.x), ay = sy(a.y), bx = sx(b.x), by = sy(b.y);
    const mx = (ax + bx) / 2, my = (ay + by) / 2;
    const len = Math.sqrt((bx - ax) ** 2 + (by - ay) ** 2);
    const ang = Math.atan2(by - ay, bx - ax);

    const tickElems: React.ReactNode[] = [];
    if (seg.ticks && len > 0) {
      for (let t = 0; t < seg.ticks; t++) {
        const offset = (t - (seg.ticks - 1) / 2) * 6;
        const tx = mx + offset * Math.cos(ang);
        const ty = my + offset * Math.sin(ang);
        tickElems.push(
          <line
            key={`tick${si}_${t}`}
            x1={tx - 5 * Math.sin(ang)}
            y1={ty + 5 * Math.cos(ang)}
            x2={tx + 5 * Math.sin(ang)}
            y2={ty - 5 * Math.cos(ang)}
            stroke="#333"
            strokeWidth={1.5}
          />
        );
      }
    }

    return (
      <g key={`gseg${si}`}>
        <line
          x1={ax}
          y1={ay}
          x2={bx}
          y2={by}
          stroke="#222"
          strokeWidth={1.5}
          strokeDasharray={seg.dashed ? "6,4" : undefined}
        />
        {tickElems}
        {seg.label && (() => {
          const p = outwardLabel(mx, my, cX, cY, 14);
          return (
            <text x={p.x} y={p.y} fontSize={11} fill="#333" textAnchor={p.anchor} dominantBaseline={p.baseline}>
              {seg.label}
            </text>
          );
        })()}
      </g>
    );
  });

  // Angle marks (right-angle square or arc)
  const angleElems: React.ReactNode[] = angles.map((angSpec, ai) => {
    const atP = resolvePointRef(angSpec.at, pointsMap);
    const fromP = resolvePointRef(angSpec.from, pointsMap);
    const toP = resolvePointRef(angSpec.to, pointsMap);
    if (!atP || !fromP || !toP) return null;

    const atX = sx(atP.x), atY = sy(atP.y);
    const fromX = sx(fromP.x), fromY = sy(fromP.y);
    const toX = sx(toP.x), toY = sy(toP.y);

    const a1 = Math.atan2(fromY - atY, fromX - atX);
    const a2 = Math.atan2(toY - atY, toX - atX);
    const r = 14;

    let markElem: React.ReactNode;
    if (angSpec.right) {
      const d1x = Math.cos(a1) * r, d1y = Math.sin(a1) * r;
      const d2x = Math.cos(a2) * r, d2y = Math.sin(a2) * r;
      markElem = (
        <polyline
          points={`${atX + d1x},${atY + d1y} ${atX + d1x + d2x},${atY + d1y + d2y} ${atX + d2x},${atY + d2y}`}
          fill="none"
          stroke="#222"
          strokeWidth={1.2}
        />
      );
    } else {
      const x1 = atX + r * Math.cos(a1), y1 = atY + r * Math.sin(a1);
      const x2 = atX + r * Math.cos(a2), y2 = atY + r * Math.sin(a2);
      // The angle mark is always the MINOR arc between the two rays (an interior angle is
      // < 180°). Normalize the signed difference to (-π, π] and never draw the reflex arc.
      let diff = a2 - a1;
      while (diff <= -Math.PI) diff += 2 * Math.PI;
      while (diff > Math.PI) diff -= 2 * Math.PI;
      const largeArc = 0;
      const sweepFlag = diff > 0 ? 1 : 0;
      markElem = (
        <path
          d={`M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 ${largeArc} ${sweepFlag} ${x2.toFixed(1)} ${y2.toFixed(1)}`}
          fill="none"
          stroke="#222"
          strokeWidth={1.2}
        />
      );
    }

    const midAng = (a1 + a2) / 2;
    const labelR = r + 14;
    return (
      <g key={`anggrp${ai}`}>
        {markElem}
        {angSpec.label && (
          <text
            x={atX + labelR * Math.cos(midAng)}
            y={atY + labelR * Math.sin(midAng)}
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize={10}
            fill="#333"
          >
            {angSpec.label}
          </text>
        )}
      </g>
    );
  });

  // Points. A vertex renders as a dot with its name pushed outward from the centroid so it
  // never sits inside the shape. A point whose label is a MEASUREMENT (has a digit) is an
  // annotation: text only, no dot — this kills the stray dots next to labels like "9 in".
  const ptElems: React.ReactNode[] = points.map((p, pi) => {
    const px = sx(p.x), py = sy(p.y);
    if (isMeasurementLabel(p.label)) {
      const lp = outwardLabel(px, py, cX, cY, 10);
      return (
        <text key={`gpt${pi}`} x={lp.x} y={lp.y} fontSize={11} fill="#333" textAnchor={lp.anchor} dominantBaseline={lp.baseline}>
          {p.label}
        </text>
      );
    }
    // Only a NAMED vertex gets a visible dot. Unlabeled points are construction helpers
    // (feet, endpoints, intersections) — drawing a dot for each scattered stray dots over
    // edge midpoints. They still anchor segments/angles; they just don't render a marker.
    if (!p.label) return null;
    const lp = outwardLabel(px, py, cX, cY, 13);
    return (
      <g key={`gpt${pi}`}>
        <circle cx={px} cy={py} r={3} fill="#222" />
        <text x={lp.x} y={lp.y} fontSize={11} fontWeight="600" fill="#222" textAnchor={lp.anchor} dominantBaseline={lp.baseline}>
          {p.label}
        </text>
      </g>
    );
  });

  // Free labels — text only, also pushed clear of the shape.
  const lblElems: React.ReactNode[] = labels.map((lbl, li) => {
    const lp = outwardLabel(sx(lbl.x), sy(lbl.y), cX, cY, 8);
    return (
      <text key={`lbl${li}`} x={lp.x} y={lp.y} fontSize={11} fill="#333" textAnchor={lp.anchor} dominantBaseline={lp.baseline}>
        {lbl.text}
      </text>
    );
  });

  return (
    <FigureCard title={spec.title} alt={spec.alt}>
      <svg width={svgW} height={svgH} viewBox={`0 0 ${svgW} ${svgH}`} style={{ display: "block" }}>
        <rect width={svgW} height={svgH} fill="#fff" />
        {polyElems}
        {circleElems}
        {ellipseElems}
        {segElems}
        {angleElems}
        {ptElems}
        {lblElems}
      </svg>
    </FigureCard>
  );
}

// ---------------------------------------------------------------------------
// 3. DataPlot
// ---------------------------------------------------------------------------

function DataPlotRenderer({ spec }: { spec: DataPlot }) {
  const multiSeries = !!spec.series?.length;
  switch (spec.type) {
    case "line":
      return multiSeries ? <MultiLinePlot spec={spec} /> : <ScatterLinePlot spec={spec} />;
    case "scatter":
      return <ScatterLinePlot spec={spec} />;
    case "bar":
    case "histogram":
      return multiSeries ? <GroupedBarPlot spec={spec} /> : <BarPlot spec={spec} />;
    case "dot":
      return multiSeries ? <MultiDotPlot spec={spec} /> : <DotPlot spec={spec} />;
    case "box":
      return multiSeries ? <MultiBoxPlot spec={spec} /> : <BoxPlot spec={spec} />;
    default: {
      const _exhaustive: never = spec.type;
      return <FigureUnavailable reason={`unknown type: ${_exhaustive}`} />;
    }
  }
}

function ScatterLinePlot({ spec }: { spec: DataPlot }) {
  const pts = spec.points ?? [];
  if (pts.length === 0) return <FigureUnavailable reason="no points" />;

  const svgW = W, svgH = H;
  const padL = PAD + 14, padR = PAD, padT = PAD - 10, padB = PAD + 14;

  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  let xMin = Math.min(...xs), xMax = Math.max(...xs);
  let yMin = Math.min(...ys), yMax = Math.max(...ys);

  // Honor explicit axis bounds verbatim (no auto-pad); otherwise pad the data range 10%.
  if (spec.xMin != null || spec.xMax != null || spec.yMin != null || spec.yMax != null) {
    if (spec.xMin != null) xMin = spec.xMin;
    if (spec.xMax != null) xMax = spec.xMax;
    if (spec.yMin != null) yMin = spec.yMin;
    if (spec.yMax != null) yMax = spec.yMax;
  } else {
    const xPad = (xMax - xMin) * 0.1 || 1;
    const yPad = (yMax - yMin) * 0.1 || 1;
    xMin -= xPad; xMax += xPad;
    yMin -= yPad; yMax += yPad;
  }

  const sx = (x: number) => padL + ((x - xMin) / (xMax - xMin)) * (svgW - padL - padR);
  const sy = (y: number) => svgH - padB - ((y - yMin) / (yMax - yMin)) * (svgH - padT - padB);

  const dots = pts.map((p, i) => (
    <circle key={i} cx={sx(p.x)} cy={sy(p.y)} r={3.5} fill="#1a7abf" />
  ));

  let linePath: React.ReactNode = null;
  if (spec.type === "line" && pts.length > 1) {
    const sorted = [...pts].sort((a, b) => a.x - b.x);
    const d = sorted
      .map((p, i) => `${i === 0 ? "M" : "L"} ${sx(p.x).toFixed(1)} ${sy(p.y).toFixed(1)}`)
      .join(" ");
    linePath = <path d={d} fill="none" stroke="#1a7abf" strokeWidth={2} />;
  }

  let bestFitLine: React.ReactNode = null;
  const bf = spec.bestFit;
  if (bf) {
    const doLine = bf === true || (typeof bf === "object" && bf.type === "line");
    const curveExpr = typeof bf === "object" && bf.type === "curve" ? bf.expr : undefined;

    const anchors = typeof bf === "object" ? bf.anchors : undefined;
    if (doLine && anchors && anchors.length === 2) {
      // Draw the exact line the model specified (through its two anchor points), extended
      // across the view — do NOT recompute, so the drawn line matches the stated equation.
      const [a1, a2] = anchors;
      const m = (a2[1] - a1[1]) / (a2[0] - a1[0] || 1);
      const b = a1[1] - m * a1[0];
      bestFitLine = (
        <line
          x1={sx(xMin)} y1={sy(m * xMin + b)}
          x2={sx(xMax)} y2={sy(m * xMax + b)}
          stroke="#c0392b" strokeWidth={1.5} strokeDasharray="6,3"
        />
      );
    } else if (doLine && pts.length >= 2) {
      const { m, b } = leastSquaresLine(pts);
      bestFitLine = (
        <line
          x1={sx(xMin)} y1={sy(m * xMin + b)}
          x2={sx(xMax)} y2={sy(m * xMax + b)}
          stroke="#c0392b" strokeWidth={1.5} strokeDasharray="6,3"
        />
      );
    } else if (curveExpr) {
      const compiled = compileMathExpr(curveExpr);
      if (compiled) {
        const N = 200;
        const step = (xMax - xMin) / N;
        const parts: string[] = [];
        for (let i = 0; i <= N; i++) {
          const xv = xMin + i * step;
          let yv: number;
          try { yv = compiled(xv); } catch { continue; }
          if (!isFinite(yv)) continue;
          parts.push(`${i === 0 ? "M" : "L"} ${sx(xv).toFixed(1)} ${sy(yv).toFixed(1)}`);
        }
        if (parts.length > 0) {
          bestFitLine = (
            <path d={parts.join(" ")} fill="none" stroke="#c0392b" strokeWidth={1.5} strokeDasharray="6,3" />
          );
        }
      }
    }
  }

  const axes = plotAxes(
    svgW, svgH, padL, padR, padT, padB,
    xMin, xMax, yMin, yMax, sx, sy,
    spec.xLabel, spec.yLabel
  );

  return (
    <FigureCard title={spec.title} alt={spec.alt}>
      <svg width={svgW} height={svgH} viewBox={`0 0 ${svgW} ${svgH}`} style={{ display: "block" }}>
        <rect width={svgW} height={svgH} fill="#fff" />
        {axes}
        {linePath}
        {dots}
        {bestFitLine}
      </svg>
    </FigureCard>
  );
}

function BarPlot({ spec }: { spec: DataPlot }) {
  const bars = spec.bars ?? [];
  if (bars.length === 0) return <FigureUnavailable reason="no bars" />;

  const svgW = W, svgH = H;
  const padL = PAD + 14, padR = 12, padT = 20, padB = PAD + 14;

  const maxVal = Math.max(...bars.map((b) => b.value));
  const yMax = maxVal * 1.15 || 1;
  const yMin = 0;
  const sy = (y: number) => svgH - padB - ((y - yMin) / (yMax - yMin)) * (svgH - padT - padB);

  const availW = svgW - padL - padR;
  const barW = (availW / bars.length) * 0.7;
  const gap = (availW / bars.length) * 0.3;

  const barElems: React.ReactNode[] = bars.map((bar, i) => {
    const bx = padL + i * (availW / bars.length) + gap / 2;
    const topY = sy(bar.value);
    const botY = sy(0);
    return (
      <g key={i}>
        <rect x={bx} y={topY} width={barW} height={botY - topY} fill="#1a7abf" opacity={0.8} />
        <text x={bx + barW / 2} y={svgH - padB + 12} textAnchor="middle" fontSize={9} fill="#333">
          {bar.label}
        </text>
        <text x={bx + barW / 2} y={topY - 3} textAnchor="middle" fontSize={9} fill="#333">
          {bar.value}
        </text>
      </g>
    );
  });

  const yTicks = niceTickValues(yMin, yMax, 5);
  const yTickElems: React.ReactNode[] = yTicks.map((v, i) => (
    <g key={i}>
      <line x1={padL - 4} y1={sy(v)} x2={padL} y2={sy(v)} stroke="#666" strokeWidth={1} />
      <text x={padL - 6} y={sy(v) + 3} textAnchor="end" fontSize={9} fill="#666">
        {formatTick(v)}
      </text>
    </g>
  ));

  return (
    <FigureCard title={spec.title} alt={spec.alt}>
      <svg width={svgW} height={svgH} viewBox={`0 0 ${svgW} ${svgH}`} style={{ display: "block" }}>
        <rect width={svgW} height={svgH} fill="#fff" />
        <line x1={padL} y1={padT} x2={padL} y2={svgH - padB} stroke="#333" strokeWidth={1.5} />
        <line x1={padL} y1={svgH - padB} x2={svgW - padR} y2={svgH - padB} stroke="#333" strokeWidth={1.5} />
        {yTickElems}
        {barElems}
        {spec.xLabel && (
          <text x={(padL + svgW - padR) / 2} y={svgH - 2} textAnchor="middle" fontSize={10} fill="#555">
            {spec.xLabel}
          </text>
        )}
        {spec.yLabel && (
          <text
            x={10}
            y={(padT + svgH - padB) / 2}
            textAnchor="middle"
            fontSize={10}
            fill="#555"
            transform={`rotate(-90, 10, ${(padT + svgH - padB) / 2})`}
          >
            {spec.yLabel}
          </text>
        )}
      </svg>
    </FigureCard>
  );
}

// Print-friendly, visually distinct series colors (grays first, like real SAT displays).
const SERIES_COLORS = ["#5b5b5b", "#c9c9c9", "#111111", "#7aa8c8", "#d9a05b", "#8e6fb0"];

function SeriesLegend({ names, x, y, svgW }: { names: string[]; x: number; y: number; svgW: number }) {
  return (
    <g>
      {names.map((name, i) => (
        <g key={i} transform={`translate(${x}, ${y + i * 14})`}>
          <rect width={10} height={10} fill={SERIES_COLORS[i % SERIES_COLORS.length]} stroke="#333" strokeWidth={0.5} />
          <text x={14} y={9} fontSize={9} fill="#333">{name}</text>
        </g>
      ))}
    </g>
  );
}

function GroupedBarPlot({ spec }: { spec: DataPlot }) {
  const cats = spec.categories ?? [];
  const series = spec.series ?? [];
  if (!cats.length || !series.length) return <FigureUnavailable reason="no grouped data" />;

  const legendH = 10 + series.length * 14;
  const svgW = W, svgH = H + legendH;
  const padL = PAD + 14, padR = 12, padT = 20, padB = PAD + 18;
  const chartTop = padT, chartBot = H - padB;

  const maxVal = Math.max(...series.flatMap((s) => s.values), 0);
  const yMax = maxVal * 1.15 || 1;
  const sy = (y: number) => chartBot - (y / yMax) * (chartBot - chartTop);

  const availW = svgW - padL - padR;
  const groupW = availW / cats.length;
  const innerPad = groupW * 0.14;
  const barW = (groupW - innerPad * 2) / series.length;

  const barElems: React.ReactNode[] = [];
  cats.forEach((cat, ci) => {
    const gx = padL + ci * groupW + innerPad;
    series.forEach((s, si) => {
      const v = s.values[ci] ?? 0;
      const bx = gx + si * barW;
      barElems.push(
        <rect key={`${ci}-${si}`} x={bx} y={sy(v)} width={barW * 0.92} height={sy(0) - sy(v)}
          fill={SERIES_COLORS[si % SERIES_COLORS.length]} stroke="#333" strokeWidth={0.4} />
      );
    });
    barElems.push(
      <text key={`c${ci}`} x={padL + ci * groupW + groupW / 2} y={H - padB + 12} textAnchor="middle" fontSize={8.5} fill="#333">{cat}</text>
    );
  });

  const yTicks = niceTickValues(0, yMax, 5);
  const yTickElems = yTicks.map((v, i) => (
    <g key={i}>
      <line x1={padL - 4} y1={sy(v)} x2={svgW - padR} y2={sy(v)} stroke="#eee" strokeWidth={1} />
      <text x={padL - 6} y={sy(v) + 3} textAnchor="end" fontSize={9} fill="#666">{formatTick(v)}</text>
    </g>
  ));

  return (
    <FigureCard title={spec.title} alt={spec.alt}>
      <svg width={svgW} height={svgH} viewBox={`0 0 ${svgW} ${svgH}`} style={{ display: "block" }}>
        <rect width={svgW} height={svgH} fill="#fff" />
        {yTickElems}
        <line x1={padL} y1={chartTop} x2={padL} y2={chartBot} stroke="#333" strokeWidth={1.5} />
        <line x1={padL} y1={chartBot} x2={svgW - padR} y2={chartBot} stroke="#333" strokeWidth={1.5} />
        {barElems}
        {spec.yLabel && (
          <text x={10} y={(chartTop + chartBot) / 2} textAnchor="middle" fontSize={10} fill="#555"
            transform={`rotate(-90, 10, ${(chartTop + chartBot) / 2})`}>{spec.yLabel}</text>
        )}
        <SeriesLegend names={series.map((s) => s.name)} x={padL} y={H - 2} svgW={svgW} />
      </svg>
    </FigureCard>
  );
}

function MultiLinePlot({ spec }: { spec: DataPlot }) {
  const cats = spec.categories ?? [];
  const series = spec.series ?? [];
  if (!cats.length || !series.length) return <FigureUnavailable reason="no line series" />;

  const legendH = 10 + series.length * 14;
  const svgW = W, svgH = H + legendH;
  const padL = PAD + 14, padR = 16, padT = 20, padB = PAD + 18;
  const chartTop = padT, chartBot = H - padB;

  const maxVal = Math.max(...series.flatMap((s) => s.values), 0);
  const minVal = Math.min(...series.flatMap((s) => s.values), 0);
  const yMax = maxVal * 1.1 || 1;
  const sx = (i: number) => padL + (cats.length === 1 ? 0.5 : i / (cats.length - 1)) * (svgW - padL - padR);
  const sy = (y: number) => chartBot - ((y - minVal) / (yMax - minVal || 1)) * (chartBot - chartTop);

  const lineElems = series.map((s, si) => {
    const d = s.values.map((v, i) => `${i === 0 ? "M" : "L"} ${sx(i).toFixed(1)} ${sy(v).toFixed(1)}`).join(" ");
    const color = SERIES_COLORS[si % SERIES_COLORS.length];
    return (
      <g key={si}>
        <path d={d} fill="none" stroke={color} strokeWidth={2} />
        {s.values.map((v, i) => <circle key={i} cx={sx(i)} cy={sy(v)} r={2.5} fill={color} />)}
      </g>
    );
  });

  const yTicks = niceTickValues(minVal, yMax, 5);
  const yTickElems = yTicks.map((v, i) => (
    <g key={i}>
      <line x1={padL - 4} y1={sy(v)} x2={svgW - padR} y2={sy(v)} stroke="#eee" strokeWidth={1} />
      <text x={padL - 6} y={sy(v) + 3} textAnchor="end" fontSize={9} fill="#666">{formatTick(v)}</text>
    </g>
  ));
  const catElems = cats.map((c, i) => (
    <text key={i} x={sx(i)} y={H - padB + 12} textAnchor="middle" fontSize={8.5} fill="#333">{c}</text>
  ));

  return (
    <FigureCard title={spec.title} alt={spec.alt}>
      <svg width={svgW} height={svgH} viewBox={`0 0 ${svgW} ${svgH}`} style={{ display: "block" }}>
        <rect width={svgW} height={svgH} fill="#fff" />
        {yTickElems}
        <line x1={padL} y1={chartTop} x2={padL} y2={chartBot} stroke="#333" strokeWidth={1.5} />
        <line x1={padL} y1={chartBot} x2={svgW - padR} y2={chartBot} stroke="#333" strokeWidth={1.5} />
        {lineElems}
        {catElems}
        {spec.yLabel && (
          <text x={10} y={(chartTop + chartBot) / 2} textAnchor="middle" fontSize={10} fill="#555"
            transform={`rotate(-90, 10, ${(chartTop + chartBot) / 2})`}>{spec.yLabel}</text>
        )}
        <SeriesLegend names={series.map((s) => s.name)} x={padL} y={H - 2} svgW={svgW} />
      </svg>
    </FigureCard>
  );
}

function DotPlot({ spec }: { spec: DataPlot }) {
  const vals = spec.values ?? [];
  if (vals.length === 0) return <FigureUnavailable reason="no values" />;

  const svgW = W, svgH = H;
  const padL = PAD, padR = PAD, padB = PAD + 4;

  const sorted = [...vals].sort((a, b) => a - b);
  const xMin = sorted[0], xMax = sorted[sorted.length - 1];
  const xRange: [number, number] = [xMin - 0.5, xMax + 0.5];

  const sx = (x: number) => scaleX(x, xRange, svgW, PAD);
  const axisY = svgH - padB;

  const dotR = 5;
  const dotElems: React.ReactNode[] = [];
  const counted = new Map<number, number>();
  for (const v of vals) {
    const stackIdx = counted.get(v) ?? 0;
    counted.set(v, stackIdx + 1);
    const cx = sx(v);
    const cy = axisY - dotR - stackIdx * (dotR * 2 + 2) - 2;
    dotElems.push(
      <circle key={`${v}_${stackIdx}`} cx={cx} cy={cy} r={dotR} fill="#1a7abf" opacity={0.8} />
    );
  }

  const step = niceStep((xMax - xMin) / 8) || 1;
  const ticks: React.ReactNode[] = [];
  for (let t = Math.ceil(xMin / step) * step; t <= xMax + step * 0.01; t += step) {
    const tv = Math.round(t * 1e8) / 1e8;
    if (tv < xMin || tv > xMax) continue;
    ticks.push(
      <g key={tv}>
        <line x1={sx(tv)} y1={axisY} x2={sx(tv)} y2={axisY + 5} stroke="#333" strokeWidth={1} />
        <text x={sx(tv)} y={axisY + 16} textAnchor="middle" fontSize={10} fill="#333">
          {formatTick(tv)}
        </text>
      </g>
    );
  }

  return (
    <FigureCard title={spec.title} alt={spec.alt}>
      <svg width={svgW} height={svgH} viewBox={`0 0 ${svgW} ${svgH}`} style={{ display: "block" }}>
        <rect width={svgW} height={svgH} fill="#fff" />
        <line x1={padL} y1={axisY} x2={svgW - padR} y2={axisY} stroke="#333" strokeWidth={1.5} />
        {ticks}
        {dotElems}
        {spec.xLabel && (
          <text x={svgW / 2} y={svgH - 2} textAnchor="middle" fontSize={10} fill="#555">
            {spec.xLabel}
          </text>
        )}
      </svg>
    </FigureCard>
  );
}

function BoxPlot({ spec }: { spec: DataPlot }) {
  const vals = spec.values ?? [];
  if (vals.length < 2) return <FigureUnavailable reason="need at least 2 values for box plot" />;

  const sorted = [...vals].sort((a, b) => a - b);
  const q1 = quantile(sorted, 0.25);
  const median = quantile(sorted, 0.5);
  const q3 = quantile(sorted, 0.75);
  const minV = sorted[0];
  const maxV = sorted[sorted.length - 1];

  const svgW = W, svgH = H;
  const padL = PAD, padR = PAD, padT = 30, padB = PAD + 14;

  const spread = maxV - minV;
  const xRange: [number, number] = [
    minV - spread * 0.15 - 0.5,
    maxV + spread * 0.15 + 0.5,
  ];
  const sx = (x: number) => scaleX(x, xRange, svgW, PAD);

  const boxMid = (padT + svgH - padB) / 2;
  const boxH = (svgH - padT - padB) * 0.4;

  const xTicks = niceTickValues(xRange[0], xRange[1], 6);

  return (
    <FigureCard title={spec.title} alt={spec.alt}>
      <svg width={svgW} height={svgH} viewBox={`0 0 ${svgW} ${svgH}`} style={{ display: "block" }}>
        <rect width={svgW} height={svgH} fill="#fff" />
        {/* Whiskers */}
        <line x1={sx(minV)} y1={boxMid} x2={sx(q1)} y2={boxMid} stroke="#333" strokeWidth={1.5} />
        <line x1={sx(q3)} y1={boxMid} x2={sx(maxV)} y2={boxMid} stroke="#333" strokeWidth={1.5} />
        {/* Whisker caps */}
        <line x1={sx(minV)} y1={boxMid - boxH / 2} x2={sx(minV)} y2={boxMid + boxH / 2} stroke="#333" strokeWidth={1.5} />
        <line x1={sx(maxV)} y1={boxMid - boxH / 2} x2={sx(maxV)} y2={boxMid + boxH / 2} stroke="#333" strokeWidth={1.5} />
        {/* IQR box */}
        <rect
          x={sx(q1)}
          y={boxMid - boxH / 2}
          width={sx(q3) - sx(q1)}
          height={boxH}
          fill="rgba(173,216,230,0.5)"
          stroke="#333"
          strokeWidth={1.5}
        />
        {/* Median line */}
        <line
          x1={sx(median)} y1={boxMid - boxH / 2}
          x2={sx(median)} y2={boxMid + boxH / 2}
          stroke="#c0392b" strokeWidth={2}
        />
        {/* Axis */}
        <line x1={padL} y1={svgH - padB} x2={svgW - padR} y2={svgH - padB} stroke="#333" strokeWidth={1.5} />
        {xTicks.map((v, i) => (
          <g key={i}>
            <line x1={sx(v)} y1={svgH - padB} x2={sx(v)} y2={svgH - padB + 5} stroke="#666" strokeWidth={1} />
            <text x={sx(v)} y={svgH - padB + 16} textAnchor="middle" fontSize={9} fill="#666">
              {formatTick(v)}
            </text>
          </g>
        ))}
        {spec.xLabel && (
          <text x={svgW / 2} y={svgH - 2} textAnchor="middle" fontSize={10} fill="#555">
            {spec.xLabel}
          </text>
        )}
        {/* Five-number summary labels */}
        {([
          { v: minV, label: "Min" },
          { v: q1, label: "Q1" },
          { v: median, label: "Med" },
          { v: q3, label: "Q3" },
          { v: maxV, label: "Max" },
        ] as { v: number; label: string }[]).map(({ v, label }, i) => (
          <g key={i}>
            <text x={sx(v)} y={boxMid - boxH / 2 - 14} textAnchor="middle" fontSize={8} fill="#666">
              {label}
            </text>
            <text x={sx(v)} y={boxMid - boxH / 2 - 4} textAnchor="middle" fontSize={8} fill="#444">
              {formatTick(v)}
            </text>
          </g>
        ))}
      </svg>
    </FigureCard>
  );
}

// Comparison (multi-series) dot plot — one stacked-dot row per series, shared x-axis.
function MultiDotPlot({ spec }: { spec: DataPlot }) {
  const series = spec.series ?? [];
  const all = series.flatMap((s) => s.values);
  if (all.length === 0) return <FigureUnavailable reason="no values" />;
  const svgW = W, svgH = H;
  const padL = PAD + 24, padR = PAD, padB = PAD + 14, padT = 16;
  const xMin = Math.min(...all), xMax = Math.max(...all);
  const xRange: [number, number] = [xMin - 0.5, xMax + 0.5];
  const sx = (x: number) => scaleX(x, xRange, svgW, padL - 0);
  const rowH = (svgH - padT - padB) / series.length;
  const dotR = 4;

  const rows = series.map((s, si) => {
    const baseY = padT + (si + 1) * rowH - 6;
    const counted = new Map<number, number>();
    const dots = s.values.map((v, vi) => {
      const k = counted.get(v) ?? 0; counted.set(v, k + 1);
      return <circle key={vi} cx={sx(v)} cy={baseY - k * (dotR * 2 + 1)} r={dotR} fill={SERIES_COLORS[si % SERIES_COLORS.length]} opacity={0.85} />;
    });
    return (
      <g key={si}>
        <text x={6} y={baseY} fontSize={9} fill="#333">{s.name}</text>
        {dots}
      </g>
    );
  });

  const xTicks = niceTickValues(xMin, xMax, 6);
  const axisY = svgH - padB;
  return (
    <FigureCard title={spec.title} alt={spec.alt}>
      <svg width={svgW} height={svgH} viewBox={`0 0 ${svgW} ${svgH}`} style={{ display: "block" }}>
        <rect width={svgW} height={svgH} fill="#fff" />
        <line x1={padL} y1={axisY} x2={svgW - padR} y2={axisY} stroke="#333" strokeWidth={1.5} />
        {xTicks.map((v, i) => (
          <g key={i}>
            <line x1={sx(v)} y1={axisY} x2={sx(v)} y2={axisY + 5} stroke="#666" strokeWidth={1} />
            <text x={sx(v)} y={axisY + 15} textAnchor="middle" fontSize={9} fill="#666">{formatTick(v)}</text>
          </g>
        ))}
        {rows}
        {spec.xLabel && <text x={svgW / 2} y={svgH - 1} textAnchor="middle" fontSize={9} fill="#555">{spec.xLabel}</text>}
      </svg>
    </FigureCard>
  );
}

// Comparison (multi-series) box plot — one horizontal box per series, shared x-axis.
function MultiBoxPlot({ spec }: { spec: DataPlot }) {
  const series = (spec.series ?? []).filter((s) => s.values.length >= 2);
  if (!series.length) return <FigureUnavailable reason="need series with values for box plot" />;
  const all = series.flatMap((s) => s.values);
  const svgW = W, svgH = H;
  const padL = PAD + 24, padR = PAD, padB = PAD + 14, padT = 16;
  const minV = Math.min(...all), maxV = Math.max(...all), spread = maxV - minV || 1;
  const xRange: [number, number] = [minV - spread * 0.12, maxV + spread * 0.12];
  const sx = (x: number) => scaleX(x, xRange, svgW, padL);
  const rowH = (svgH - padT - padB) / series.length;
  const boxH = Math.min(rowH * 0.5, 26);
  const axisY = svgH - padB;

  const boxes = series.map((s, si) => {
    const sorted = [...s.values].sort((a, b) => a - b);
    const q1 = quantile(sorted, 0.25), med = quantile(sorted, 0.5), q3 = quantile(sorted, 0.75);
    const lo = sorted[0], hi = sorted[sorted.length - 1];
    const mid = padT + (si + 0.5) * rowH;
    const c = SERIES_COLORS[si % SERIES_COLORS.length];
    return (
      <g key={si}>
        <text x={6} y={mid + 3} fontSize={9} fill="#333">{s.name}</text>
        <line x1={sx(lo)} y1={mid} x2={sx(q1)} y2={mid} stroke="#333" strokeWidth={1.3} />
        <line x1={sx(q3)} y1={mid} x2={sx(hi)} y2={mid} stroke="#333" strokeWidth={1.3} />
        <line x1={sx(lo)} y1={mid - boxH / 2} x2={sx(lo)} y2={mid + boxH / 2} stroke="#333" strokeWidth={1.3} />
        <line x1={sx(hi)} y1={mid - boxH / 2} x2={sx(hi)} y2={mid + boxH / 2} stroke="#333" strokeWidth={1.3} />
        <rect x={sx(q1)} y={mid - boxH / 2} width={sx(q3) - sx(q1)} height={boxH} fill={c} opacity={0.25} stroke="#333" strokeWidth={1.3} />
        <line x1={sx(med)} y1={mid - boxH / 2} x2={sx(med)} y2={mid + boxH / 2} stroke="#c0392b" strokeWidth={2} />
      </g>
    );
  });

  const xTicks = niceTickValues(xRange[0], xRange[1], 6);
  return (
    <FigureCard title={spec.title} alt={spec.alt}>
      <svg width={svgW} height={svgH} viewBox={`0 0 ${svgW} ${svgH}`} style={{ display: "block" }}>
        <rect width={svgW} height={svgH} fill="#fff" />
        {boxes}
        <line x1={padL} y1={axisY} x2={svgW - padR} y2={axisY} stroke="#333" strokeWidth={1.5} />
        {xTicks.map((v, i) => (
          <g key={i}>
            <line x1={sx(v)} y1={axisY} x2={sx(v)} y2={axisY + 5} stroke="#666" strokeWidth={1} />
            <text x={sx(v)} y={axisY + 15} textAnchor="middle" fontSize={9} fill="#666">{formatTick(v)}</text>
          </g>
        ))}
        {spec.xLabel && <text x={svgW / 2} y={svgH - 1} textAnchor="middle" fontSize={9} fill="#555">{spec.xLabel}</text>}
      </svg>
    </FigureCard>
  );
}

// ---------------------------------------------------------------------------
// 4. DataTable
// ---------------------------------------------------------------------------

function DataTableRenderer({ spec }: { spec: DataTable }) {
  const { headers, rows, caption } = spec;
  // Align a whole column right when every non-empty cell in it is numeric (so numbers
  // stored as strings still align), rather than per-cell by JS type.
  const colNumeric = headers.map((_, ci) => {
    const cells = rows.map((r) => r[ci]).filter((c) => c != null && String(c).trim() !== "");
    return cells.length > 0 && cells.every(isNumericCellValue);
  });
  return (
    <FigureCard title={spec.title} alt={spec.alt}>
      <div style={{ fontFamily: "serif", fontSize: 13, color: "#111" }}>
        {caption && (
          <div
            style={{ marginBottom: 6, fontStyle: "italic", textAlign: "center", fontSize: 12 }}
          >
            <InlineMath text={caption} />
          </div>
        )}
        <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 200 }}>
          <thead>
            <tr>
              {headers.map((h, i) => (
                <th
                  key={i}
                  style={{
                    border: "1px solid #bbb",
                    padding: "4px 10px",
                    background: "#e8eef5",
                    fontWeight: "700",
                    textAlign: "center",
                    whiteSpace: "nowrap",
                  }}
                >
                  <InlineMath text={String(h ?? "")} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, ri) => (
              <tr key={ri} style={{ background: ri % 2 === 0 ? "#fff" : "#f5f8fc" }}>
                {row.map((cell, ci) => (
                  <td
                    key={ci}
                    style={{
                      border: "1px solid #bbb",
                      padding: "4px 10px",
                      textAlign: colNumeric[ci] ? "right" : "left",
                    }}
                  >
                    <InlineMath text={String(cell ?? "")} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </FigureCard>
  );
}

// ---------------------------------------------------------------------------
// 5. NumberLine
// ---------------------------------------------------------------------------

function NumberLineRenderer({ spec }: { spec: NumberLine }) {
  const { min, max, step, points = [], segments = [] } = spec;
  if (min >= max) return <FigureUnavailable reason="min >= max" />;

  const svgW = W;
  const svgH = 80;
  const padL = PAD, padR = PAD;
  const axisY = svgH / 2 + 4;

  const sx = (x: number) => padL + ((x - min) / (max - min)) * (svgW - padL - padR);

  const tickStep = step ?? niceStep((max - min) / 8);
  const tickElems: React.ReactNode[] = [];
  for (let t = Math.ceil(min / tickStep) * tickStep; t <= max + tickStep * 0.01; t += tickStep) {
    const tv = Math.round(t * 1e8) / 1e8;
    if (tv < min || tv > max) continue;
    tickElems.push(
      <g key={tv}>
        <line x1={sx(tv)} y1={axisY - 5} x2={sx(tv)} y2={axisY + 5} stroke="#333" strokeWidth={1} />
        <text x={sx(tv)} y={axisY + 18} textAnchor="middle" fontSize={10} fill="#333">
          {formatTick(tv)}
        </text>
      </g>
    );
  }

  const segElems: React.ReactNode[] = segments.map((seg, si) => (
    <g key={si}>
      <line x1={sx(seg.from)} y1={axisY} x2={sx(seg.to)} y2={axisY} stroke="#1a7abf" strokeWidth={3} />
      <circle
        cx={sx(seg.from)} cy={axisY} r={5}
        fill={seg.openFrom ? "#fff" : "#1a7abf"}
        stroke="#1a7abf" strokeWidth={2}
      />
      <circle
        cx={sx(seg.to)} cy={axisY} r={5}
        fill={seg.openTo ? "#fff" : "#1a7abf"}
        stroke="#1a7abf" strokeWidth={2}
      />
    </g>
  ));

  const ptElems: React.ReactNode[] = points.map((pt, pi) => (
    <g key={pi}>
      <circle
        cx={sx(pt.x)} cy={axisY} r={5}
        fill={pt.open ? "#fff" : "#c0392b"}
        stroke="#c0392b" strokeWidth={2}
      />
      {pt.label && (
        <text x={sx(pt.x)} y={axisY - 10} textAnchor="middle" fontSize={10} fill="#c0392b">
          {pt.label}
        </text>
      )}
    </g>
  ));

  return (
    <FigureCard title={spec.title} alt={spec.alt}>
      <svg width={svgW} height={svgH} viewBox={`0 0 ${svgW} ${svgH}`} style={{ display: "block" }}>
        <rect width={svgW} height={svgH} fill="#fff" />
        <line x1={padL} y1={axisY} x2={svgW - padR} y2={axisY} stroke="#333" strokeWidth={1.5} />
        {/* Arrowheads */}
        <polygon
          points={`${svgW - padR},${axisY} ${svgW - padR - 7},${axisY - 3} ${svgW - padR - 7},${axisY + 3}`}
          fill="#333"
        />
        <polygon
          points={`${padL},${axisY} ${padL + 7},${axisY - 3} ${padL + 7},${axisY + 3}`}
          fill="#333"
        />
        {tickElems}
        {segElems}
        {ptElems}
      </svg>
    </FigureCard>
  );
}

// ---------------------------------------------------------------------------
// Main Figure component
// ---------------------------------------------------------------------------

class FigureErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <FigureUnavailable /> : this.props.children; }
}
export function Figure({ spec }: { spec: FigureSpec }) {
  if (validateFigure(spec).length) return <FigureUnavailable reason="invalid figure data" />;
  return <FigureErrorBoundary><FigureBody spec={spec} /></FigureErrorBoundary>;
}
function FigureBody({ spec }: { spec: FigureSpec }) {
  try {
    switch (spec.kind) {
      case "function_graph":
        return <FunctionGraphRenderer spec={spec} />;
      case "geometry":
        return <GeometryRenderer spec={spec} />;
      case "data_plot":
        return <DataPlotRenderer spec={spec} />;
      case "table":
        return <DataTableRenderer spec={spec} />;
      case "number_line":
        return <NumberLineRenderer spec={spec} />;
      default: {
        const _exhaustive: never = spec;
        void _exhaustive;
        return <FigureUnavailable />;
      }
    }
  } catch {
    return <FigureUnavailable />;
  }
}

// ---------------------------------------------------------------------------
// Pure math / utility helpers
// ---------------------------------------------------------------------------

function niceStep(roughStep: number): number {
  if (roughStep <= 0) return 1;
  const mag = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const norm = roughStep / mag;
  if (norm <= 1) return mag;
  if (norm <= 2) return 2 * mag;
  if (norm <= 5) return 5 * mag;
  return 10 * mag;
}

function niceTickValues(min: number, max: number, targetCount: number): number[] {
  const step = niceStep((max - min) / targetCount);
  const ticks: number[] = [];
  for (let t = Math.ceil(min / step) * step; t <= max + step * 0.01; t += step) {
    const tv = Math.round(t * 1e8) / 1e8;
    if (tv >= min && tv <= max) ticks.push(tv);
  }
  return ticks;
}

function formatTick(v: number): string {
  if (Number.isInteger(v)) return String(v);
  return String(Math.round(v * 100) / 100);
}

function leastSquaresLine(pts: { x: number; y: number }[]): { m: number; b: number } {
  const n = pts.length;
  const sumX = pts.reduce((s, p) => s + p.x, 0);
  const sumY = pts.reduce((s, p) => s + p.y, 0);
  const sumXY = pts.reduce((s, p) => s + p.x * p.y, 0);
  const sumX2 = pts.reduce((s, p) => s + p.x * p.x, 0);
  const denom = n * sumX2 - sumX * sumX;
  if (Math.abs(denom) < 1e-10) return { m: 0, b: sumY / n };
  const m = (n * sumXY - sumX * sumY) / denom;
  const b = (sumY - m * sumX) / n;
  return { m, b };
}

function quantile(sorted: number[], q: number): number {
  const pos = q * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] * (hi - pos) + sorted[hi] * (pos - lo);
}

/** Shared axis + gridline renderer for scatter/line plots */
function plotAxes(
  svgW: number,
  svgH: number,
  padL: number,
  padR: number,
  padT: number,
  padB: number,
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  sx: (x: number) => number,
  sy: (y: number) => number,
  xLabel?: string,
  yLabel?: string
): React.ReactNode {
  const xTicks = niceTickValues(xMin, xMax, 6);
  const yTicks = niceTickValues(yMin, yMax, 5);

  return (
    <g>
      <line x1={padL} y1={svgH - padB} x2={svgW - padR} y2={svgH - padB} stroke="#333" strokeWidth={1.5} />
      <line x1={padL} y1={padT} x2={padL} y2={svgH - padB} stroke="#333" strokeWidth={1.5} />
      {xTicks.map((v, i) => (
        <g key={`xt${i}`}>
          <line x1={sx(v)} y1={padT} x2={sx(v)} y2={svgH - padB} stroke="#f0f0f0" strokeWidth={1} />
          <line x1={sx(v)} y1={svgH - padB} x2={sx(v)} y2={svgH - padB + 4} stroke="#666" strokeWidth={1} />
          <text x={sx(v)} y={svgH - padB + 14} textAnchor="middle" fontSize={9} fill="#666">
            {formatTick(v)}
          </text>
        </g>
      ))}
      {yTicks.map((v, i) => (
        <g key={`yt${i}`}>
          <line x1={padL} y1={sy(v)} x2={svgW - padR} y2={sy(v)} stroke="#f0f0f0" strokeWidth={1} />
          <line x1={padL - 4} y1={sy(v)} x2={padL} y2={sy(v)} stroke="#666" strokeWidth={1} />
          <text x={padL - 6} y={sy(v) + 3} textAnchor="end" fontSize={9} fill="#666">
            {formatTick(v)}
          </text>
        </g>
      ))}
      {xLabel && (
        <text x={(padL + svgW - padR) / 2} y={svgH - 2} textAnchor="middle" fontSize={10} fill="#555">
          {xLabel}
        </text>
      )}
      {yLabel && (
        <text
          x={10}
          y={(padT + svgH - padB) / 2}
          textAnchor="middle"
          fontSize={10}
          fill="#555"
          transform={`rotate(-90, 10, ${(padT + svgH - padB) / 2})`}
        >
          {yLabel}
        </text>
      )}
    </g>
  );
}
