import type { Metadata } from "next";
import Link from "next/link";
import { NavLinks } from "./nav";
import "./globals.css";

export const metadata: Metadata = {
  title: "IntentOS · Teach once. Automate forever.",
  description: "Demonstration-based browser automation",
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen">
        <header className="sticky top-0 z-30 border-b border-black/[0.06] bg-white/80 backdrop-blur-xl">
          <nav
            className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-3.5"
            aria-label="Main navigation"
          >
            <Link href="/" className="flex items-center gap-2.5 text-[#1d1d1f] no-underline hover:text-[#1d1d1f]">
              <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-gradient-to-b from-[#1d1d1f] to-[#3a3a3c] text-white shadow-sm">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 3v4M12 17v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M3 12h4M17 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
                </svg>
              </span>
              <span className="text-base font-semibold tracking-[-0.02em]">IntentOS</span>
            </Link>
            <NavLinks />
          </nav>
        </header>
        <main className="mx-auto max-w-6xl px-6 py-10">{children}</main>
      </body>
    </html>
  );
}
