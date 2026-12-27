import "./globals.css";
import type { Metadata } from "next";
export const metadata: Metadata = {
  title: { default: "Setwise — Digital SAT practice", template: "%s · Setwise" },
  description: "Try targeted SAT drills, generate timed practice tests and learn from your score report.",
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
