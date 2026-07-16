// FigureSpec — the structured, model-emittable, deterministically-renderable description
// of a question figure. The generator outputs these; lib/figures renders them to SVG/HTML.
// Math precision matters, so figures are drawn from coordinates/specs, NOT AI images.

export type Pt = [number, number];
export type PointRef = string | Pt; // an id from points[] or a literal [x,y]

export interface FunctionGraph {
  kind: "function_graph";
  title?: string;
  alt?: string;
  xRange: [number, number];
  yRange: [number, number];
  xLabel?: string;
  yLabel?: string;
  functions?: { expr: string; color?: string; label?: string }[]; // expr in x, mathjs syntax e.g. "x^2-2*x-3"
  // When true, the renderer computes the ACTUAL intersections of the plotted functions and
  // marks them — so a system's solution point is always drawn exactly on both curves, not
  // where the model guessed. Use this instead of hand-placing solution points.
  markIntersections?: boolean;
  points?: { x: number; y: number; label?: string; open?: boolean }[];
  segments?: { from: Pt; to: Pt; label?: string }[];
  showGrid?: boolean;
}

// A derived point the RENDERER computes exactly, so feet/intersections/midpoints are
// mathematically correct regardless of the coordinates the model would have guessed.
export type PointConstruct =
  | { type: "midpoint"; a: PointRef; b: PointRef }
  | { type: "foot"; from: PointRef; onA: PointRef; onB: PointRef }        // perpendicular foot of `from` onto line onA–onB
  | { type: "intersection"; a1: PointRef; a2: PointRef; b1: PointRef; b2: PointRef } // where line a1a2 meets line b1b2
  | { type: "onCircle"; center: PointRef; r: number; angleDeg: number };  // a point exactly on a circle at the given angle

export interface GeometryFigure {
  kind: "geometry";
  title?: string;
  alt?: string;
  // A point has EITHER literal x/y OR a "construct" the renderer solves exactly.
  points?: { id: string; x?: number; y?: number; label?: string; construct?: PointConstruct }[];
  segments?: { from: PointRef; to: PointRef; label?: string; ticks?: number; dashed?: boolean }[];
  polygons?: { points: PointRef[]; label?: string; fill?: string }[];
  circles?: { center: PointRef; r: number; label?: string }[];
  // Ellipses in data coordinates — used to draw the circular faces of 3-D solids
  // (cylinder/cone tops & bottoms) in oblique view. backHalfDashed dashes the hidden
  // (far) half, the standard convention for a solid's bottom face.
  ellipses?: { cx: number; cy: number; rx: number; ry: number; dashed?: boolean; backHalfDashed?: boolean }[];
  angles?: { at: PointRef; from: PointRef; to: PointRef; label?: string; right?: boolean }[];
  labels?: { x: number; y: number; text: string }[];
}

export interface DataPlot {
  kind: "data_plot";
  type: "scatter" | "line" | "bar" | "dot" | "histogram" | "box";
  title?: string;
  alt?: string;
  xLabel?: string;
  yLabel?: string;
  points?: { x: number; y: number }[];        // scatter / line (single series)
  bars?: { label: string; value: number }[];  // bar / histogram (single series)
  values?: number[];                          // dot plot / box plot (raw values)
  // best-fit / trend line. `anchors` draws the exact line through two given points
  // (honored as-is, no recompute); otherwise a least-squares line is computed from points.
  bestFit?: boolean | { type: "line" | "curve"; expr?: string; anchors?: [Pt, Pt] };
  // Explicit axis bounds — when set, used verbatim (no 10% auto-pad), so the model can
  // fix the visible window (e.g. keep x ≥ 0).
  xMin?: number; xMax?: number; yMin?: number; yMax?: number;
  // Multi-series support: grouped bar charts and multi-line graphs with a legend.
  categories?: string[];                       // x-axis category labels (one group per category)
  series?: { name: string; values: number[] }[]; // one entry per legend series; values align to categories
}

export interface DataTable {
  kind: "table";
  title?: string;
  alt?: string;
  headers: string[];
  rows: (string | number)[][];
  caption?: string;
}

export interface NumberLine {
  kind: "number_line";
  title?: string;
  alt?: string;
  min: number;
  max: number;
  step?: number;
  points?: { x: number; open?: boolean; label?: string }[];
  segments?: { from: number; to: number; openFrom?: boolean; openTo?: boolean }[];
}

export type FigureSpec = FunctionGraph | GeometryFigure | DataPlot | DataTable | NumberLine;

// Compact description injected into the generation prompt so the model can emit valid figures.
export const FIGURE_SPEC_PROMPT = `A "figure" is a JSON object the app renders deterministically (do NOT describe figures in prose when one is needed — emit the structured figure). Choose one kind:
- function_graph: { "kind":"function_graph", "xRange":[-10,10], "yRange":[-10,10], "xLabel":"Hours", "yLabel":"Cost", "functions":[{"expr":"x^2-2*x-3","label":"y=x^2-2x-3"}], "points":[{"x":1,"y":-4,"label":"vertex"}], "showGrid":true }  (expr uses x, mathjs syntax: ^, *, /, sqrt(), abs(); set xLabel/yLabel when the axes represent quantities)
    FUNCTION_GRAPH RULES:
    • For a SYSTEM (two functions), set "markIntersections":true and do NOT hand-place the solution point — the app computes and marks the true intersection exactly on both curves. Build the two functions key-first (choose the intersection, then make both functions pass through it) so the marked point equals the keyed answer.
    • Any other "points" entry MUST lie on a plotted curve or be a real feature (intercept, vertex). Never emit a point that isn't on a curve, and never emit stray/extra points.
    • Keep every emitted point inside xRange/yRange (points outside are dropped). Choose ranges that include all features you reference.
    • If the question asks for the solution of a graphed SYSTEM, the correct answer choice MUST be an ACTUAL intersection of the two functions: solve f1(x)=f2(x), and make one intersection a clean point that IS the keyed option. Verify the keyed (x,y) satisfies BOTH equations before emitting. Do not invent a "solution" that isn't on both curves. Only plot points that are real intersections or intercepts; the distractor options are non-solutions but are NOT plotted as marked points.
- geometry: { "kind":"geometry", "points":[{"id":"A","x":0,"y":0,"label":"A"},{"id":"B","x":4,"y":0,"label":"B"},{"id":"C","x":0,"y":3,"label":"C"}], "segments":[{"from":"A","to":"B","label":"14 in"},{"from":"B","to":"C"},{"from":"C","to":"A","label":"9 in"}], "angles":[{"at":"A","from":"B","to":"C","right":true}] }  (also: circles:[{"center":"O","r":5}], polygons, labels)
    GEOMETRY RULES (follow exactly — the app positions all labels for you):
    • Put a "points" entry ONLY for a real named vertex or a marked point (foot, center, intersection). Its "label" is a short name like "A", "O", "P". NEVER create a point just to hold a measurement — that scatters stray dots.
    • Put every side/length measurement (e.g. "9 in", "5 cm", "x") on the relevant SEGMENT as "label". The app places it outside the shape automatically. Do NOT set x/y for measurement text and do NOT put digits in a point "label".
    • Reuse point ids everywhere (from/to/at reference ids) so shared endpoints and intersections meet EXACTLY — never retype coordinates for the same point.
    • For any DERIVED point (perpendicular foot, line intersection, midpoint) do NOT guess x/y — declare a "construct" and the app computes it EXACTLY:
        foot of V onto line P1P2:  {"id":"F","construct":{"type":"foot","from":"V","onA":"P1","onB":"P2"}}
        intersection of lines AB and CD:  {"id":"X","construct":{"type":"intersection","a1":"A","a2":"B","b1":"C","b2":"D"}}
        midpoint of A,B:  {"id":"M","construct":{"type":"midpoint","a":"A","b":"B"}}
        a point ON a circle of center O, radius r, at angle θ°:  {"id":"P","construct":{"type":"onCircle","center":"O","r":5,"angleDeg":40}}  ← ALWAYS use this for points on a circle so they render exactly on it; never hand-type x/y for an on-circle point
      Then reference the id in segments/angles (e.g. altitude: draw V→F dashed, mark {at:"F","from":"P1","to":"V","right":true}). A constructed point needs no x/y.
    • Use clean coordinates for the base vertices; keep the whole figure in the first quadrant (positive x,y) with y-up.
    • For a 3-D SOLID (cylinder, cone, prism), draw its circular faces with "ellipses" in oblique view — do NOT approximate them with straight lines. Cylinder example: top face "ellipses":[{"cx":2,"cy":6,"rx":2,"ry":0.5}] (solid), bottom face {"cx":2,"cy":0,"rx":2,"ry":0.5,"backHalfDashed":true} (near half solid, far half dashed), plus the two vertical side segments. Label height/radius once each.
- data_plot: { "kind":"data_plot", "type":"scatter", "xLabel":"Time","yLabel":"Mass", "points":[{"x":1,"y":2}], "bestFit":true }  (type: scatter|line|bar|dot|histogram|box; single-series bar/histogram use "bars":[{"label":"A","value":5}]; dot/box use "values":[1,2,2,3])
    For a scatterplot whose trend line the question describes, give the EXACT line via "bestFit":{"type":"line","anchors":[[x1,y1],[x2,y2]]} (drawn as-is, not recomputed). Set explicit "xMin"/"xMax"/"yMin"/"yMax" to fix the visible window (e.g. keep x ≥ 0) instead of auto-fit.
    GROUPED/MULTI-SERIES (e.g. a bar chart with a legend, or several lines): use "categories":["north","central","south"] plus "series":[{"name":"cereals","values":[30,37,36]},{"name":"root crops","values":[17,20,19]}] — one value per category, in order. Works for type "bar" (grouped bars + legend), type "line" (multiple lines), type "dot" (a stacked-dot row per series), and type "box" (a box per series) — use series for ANY comparison of two+ groups.
- table: { "kind":"table", "headers":["","Yes","No","Total"], "rows":[["Male",12,8,20],["Total",20,15,35]], "caption":"Survey results" }  (use for two-way probability tables and data tables)
- number_line: { "kind":"number_line", "min":-5, "max":5, "points":[{"x":2,"open":true}], "segments":[{"from":2,"to":5,"openFrom":true}] }
Every figure also gets an "alt" string (text description for accessibility/print). Only include a figure when the item genuinely needs one (geometry, graphs, scatterplots, data displays, two-way tables). Keep coordinates clean.
GENERAL FIGURE RULES:
- "alt" must be a clean, static description of what is drawn — NEVER include reasoning, self-corrections, or meta-commentary ("wait", "recalculated", "corrected figure").
- A point stated to lie on a circle of center O and radius r must be emitted at O + r·(cos θ, sin θ) for its angle θ, so it renders exactly on the circle (do not approximate).
- The figure must be consistent with the stem and must not reveal the answer: option/label values in the figure must match the stem's, and a table for a "which option satisfies…" item must not include a worked answer column.
- Dimension each edge/quantity exactly once (either a segment label or a free label, not both).`;
