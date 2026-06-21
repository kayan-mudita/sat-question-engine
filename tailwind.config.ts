import type { Config } from "tailwindcss";
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#0d1117", panel: "#161b22", line: "#30363d",
        accent: "#3b82f6", accent2: "#8b5cf6", ok: "#22c55e", warn: "#f59e0b", bad: "#ef4444",
      },
    },
  },
  plugins: [],
};
export default config;
