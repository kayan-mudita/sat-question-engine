import type { Config } from "tailwindcss";
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Warm examiner's-desk dark: espresso ink, oxblood action, brass highlight.
        ink: "#161210", panel: "#1f1a15", tone: "#282017", line: "#3d3226",
        accent: "#b0492b", accent2: "#c89a5e", brass: "#c89a5e",
        muted: "#a49584", ok: "#7fb069", warn: "#d9a441", bad: "#d16a5a",
      },
      fontFamily: {
        display: ["Georgia", "'Times New Roman'", "serif"],
      },
    },
  },
  plugins: [],
};
export default config;
