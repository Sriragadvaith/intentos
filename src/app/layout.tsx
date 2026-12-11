import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "IntentOS · Teach once. Automate forever.",
  description: "Demonstration-based browser automation",
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <header className="border-b border-slate-200 bg-white">
          <nav className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4 text-sm" aria-label="Main navigation">
            <Link href="/" className="mr-auto text-xl font-semibold text-slate-950">IntentOS</Link>
            <Link href="/">Dashboard</Link>
            <Link href="/demo/students">Student portal</Link>
            <Link href="/demo/inventory">Inventory portal</Link>
          </nav>
        </header>
        <main className="mx-auto max-w-6xl px-5 py-8">{children}</main>
      </body>
    </html>
  );
}
