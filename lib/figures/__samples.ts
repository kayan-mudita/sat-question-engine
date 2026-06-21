/**
 * lib/figures/__samples.ts
 * One canonical sample FigureSpec per kind.
 * Import these in a test/storybook to exercise every renderer path.
 */

import type { FigureSpec } from "../figure-spec";

/** function_graph — parabola with vertex point and gridlines */
export const sampleFunctionGraph: FigureSpec = {
  kind: "function_graph",
  title: "f(x) = x² − 2x − 3",
  alt: "Parabola opening upward, crossing the x-axis at x = −1 and x = 3, with vertex at (1, −4).",
  xRange: [-4, 6],
  yRange: [-6, 8],
  showGrid: true,
  functions: [
    { expr: "x^2 - 2*x - 3", color: "#1a7abf", label: "f(x)" },
  ],
  points: [
    { x: 1, y: -4, label: "vertex (1, −4)" },
    { x: -1, y: 0, open: true },
    { x: 3, y: 0, open: true },
  ],
};

/** geometry — right triangle ABC */
export const sampleGeometry: FigureSpec = {
  kind: "geometry",
  title: "Right Triangle",
  alt: "Right triangle with vertices A at the origin, B at (4, 0), and C at (0, 3). The right angle is at A.",
  points: [
    { id: "A", x: 0, y: 0, label: "A" },
    { id: "B", x: 4, y: 0, label: "B" },
    { id: "C", x: 0, y: 3, label: "C" },
  ],
  segments: [
    { from: "A", to: "B", label: "4" },
    { from: "A", to: "C", label: "3" },
    { from: "B", to: "C", label: "5" },
  ],
  polygons: [
    { points: ["A", "B", "C"] },
  ],
  angles: [
    { at: "A", from: "B", to: "C", right: true },
  ],
};

/** data_plot — scatter with least-squares best-fit line */
export const sampleScatterPlot: FigureSpec = {
  kind: "data_plot",
  type: "scatter",
  title: "Study Hours vs. Score",
  alt: "Scatter plot showing a positive correlation between hours studied and test score.",
  xLabel: "Hours Studied",
  yLabel: "Score",
  points: [
    { x: 1, y: 55 },
    { x: 2, y: 60 },
    { x: 3, y: 65 },
    { x: 4, y: 70 },
    { x: 5, y: 80 },
    { x: 6, y: 82 },
    { x: 7, y: 90 },
    { x: 8, y: 95 },
  ],
  bestFit: true,
};

/** data_plot — bar chart */
export const sampleBarChart: FigureSpec = {
  kind: "data_plot",
  type: "bar",
  title: "Survey Results by Category",
  alt: "Bar chart with four categories A through D and values 12, 19, 7, and 24.",
  xLabel: "Category",
  yLabel: "Count",
  bars: [
    { label: "A", value: 12 },
    { label: "B", value: 19 },
    { label: "C", value: 7 },
    { label: "D", value: 24 },
  ],
};

/** data_plot — dot plot */
export const sampleDotPlot: FigureSpec = {
  kind: "data_plot",
  type: "dot",
  title: "Dot Plot of Test Scores",
  alt: "Dot plot with scores ranging from 70 to 90.",
  xLabel: "Score",
  values: [70, 72, 75, 75, 78, 80, 80, 80, 82, 85, 85, 88, 90],
};

/** data_plot — box plot */
export const sampleBoxPlot: FigureSpec = {
  kind: "data_plot",
  type: "box",
  title: "Box Plot of Heights (cm)",
  alt: "Box plot with minimum 150, Q1 162, median 170, Q3 178, maximum 195.",
  xLabel: "Height (cm)",
  values: [150, 155, 160, 162, 165, 168, 170, 172, 174, 176, 178, 180, 182, 185, 188, 195],
};

/** table — two-way frequency table */
export const sampleTable: FigureSpec = {
  kind: "table",
  title: "Two-Way Frequency Table",
  alt: "Table showing survey responses by gender. Males: 12 Yes, 8 No, 20 Total. Females: 15 Yes, 10 No, 25 Total. Total: 27 Yes, 18 No, 45 Total.",
  caption: "Survey: Do you prefer morning or afternoon classes?",
  headers: ["", "Morning", "Afternoon", "Total"],
  rows: [
    ["Male", 12, 8, 20],
    ["Female", 15, 10, 25],
    ["Total", 27, 18, 45],
  ],
};

/** number_line — inequality x > 2 */
export const sampleNumberLine: FigureSpec = {
  kind: "number_line",
  title: "Solution Set: x > 2",
  alt: "Number line from −5 to 7, with an open circle at 2 and a shaded ray extending to the right.",
  min: -5,
  max: 7,
  step: 1,
  points: [{ x: 2, open: true }],
  segments: [{ from: 2, to: 7, openFrom: true, openTo: false }],
};

/** All samples in a flat array for iteration in tests */
export const ALL_SAMPLES: FigureSpec[] = [
  sampleFunctionGraph,
  sampleGeometry,
  sampleScatterPlot,
  sampleBarChart,
  sampleDotPlot,
  sampleBoxPlot,
  sampleTable,
  sampleNumberLine,
];
