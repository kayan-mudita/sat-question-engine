import "./globals.css";
import type { Metadata } from "next";
import Link from "next/link";
import { ToastHost } from "@/components/Toast";

export const metadata: Metadata = {
  title: "SAT Question Engine",
  description: "Generate original, test-faithful SAT questions in any subsection style.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="min-h-screen">
          {/* Double-ruled masthead — printed-exam register. */}
          <header className="border-b border-line">
            <div className="border-b-2 border-brass/60">
              <div className="mx-auto max-w-6xl px-5 h-14 flex items-center justify-between">
                <Link href="/generate" className="font-display text-lg tracking-tight">
                  <span className="text-brass">§</span> SAT Question Engine
                </Link>
                <nav className="flex items-center gap-4 text-sm text-gray-300">
                  <Link href="/generate" className="hover:text-brass">Generate</Link>
                  <Link href="/builder" className="hover:text-brass">Builder</Link>
                  <Link href="/library" className="hover:text-brass">Library</Link>
                  <Link href="/dashboard" className="hover:text-brass">Dashboard</Link>
                  <Link href="/analytics" className="hover:text-brass">Analytics</Link>
                  <Link href="/account" className="hover:text-brass">Account</Link>
                  <form action="/api/auth/logout" method="post">
                    <button className="text-gray-500 hover:text-brass">Sign out</button>
                  </form>
                </nav>
              </div>
            </div>
          </header>
          <main className="mx-auto max-w-6xl px-5 py-6">{children}</main>
          <ToastHost />
        </div>
      </body>
    </html>
  );
}
