import type { Metadata } from "next";
import Link from "next/link";
import { NavLinks } from "./nav";
import { Preferences } from "./preferences";
import { publicShowcase } from "@/lib/public-showcase";
import "./globals.css";

export const metadata: Metadata = {
  title: "IntentOS · Teach once. Automate forever.",
  description: "Demonstration-based browser automation",
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen">
        <Preferences />
        {publicShowcase() && <div role="status" className="border-b border-[#d4ff00]/20 bg-[#14191c] px-4 py-2 text-center text-xs font-medium text-[#d4ff00]">Public showcase · browser automation and submissions are available in the trusted local application only.</div>}
        <header className="site-header">
          <nav
            className="site-nav"
            aria-label="Main navigation"
          >
            <Link href="/" className="brand">
              <span className="brand-icon">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 3v4M12 17v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M3 12h4M17 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
                </svg>
              </span>
              <span>INTENTOS</span>
            </Link>
            <NavLinks />
          </nav>
        </header>
        <main className="site-main">{children}</main>
      </body>
    </html>
  );
}
