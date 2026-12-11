"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/", label: "Dashboard" },
  { href: "/demo/students", label: "Student portal" },
  { href: "/demo/inventory", label: "Inventory portal" },
];

export function NavLinks() {
  const pathname = usePathname();
  return (
    <div className="flex flex-wrap items-center gap-1 rounded-full bg-black/[0.04] p-1">
      {links.map((link) => {
        const active = pathname === link.href;
        return (
          <Link
            key={link.href}
            href={link.href}
            className={
              active
                ? "rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1d1d1f] shadow-[0_1px_3px_rgba(0,0,0,0.08)] no-underline"
                : "rounded-full px-3.5 py-1.5 text-xs font-medium text-[#515154] transition-colors hover:text-[#1d1d1f] no-underline"
            }
          >
            {link.label}
          </Link>
        );
      })}
    </div>
  );
}
