"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/", label: "Website" },
  { href: "/#industries", label: "Industries" },
  { href: "/dashboard", label: "Command Center" },
  { href: "/command-prompt", label: "Command Prompt" },
  { href: "/recorder", label: "Recorder" },
  { href: "/workflows", label: "Workflows" },
  { href: "/execution", label: "Execution" },
  { href: "/automations", label: "Automations" },
  { href: "/self-healing", label: "Self-Healing" },
  { href: "/demos", label: "Demo Portals" },
  { href: "/websites", label: "My Websites" },
  { href: "/docs", label: "Docs" },
];

export function NavLinks() {
  const pathname = usePathname();
  return (
    <div className="nav-items">
      {links.map((link) => {
        const active = pathname === link.href;
        return (
          <Link
            key={link.href}
            href={link.href}
            className={active ? "nav-active" : ""}
          >
            {link.label}
          </Link>
        );
      })}
    </div>
  );
}
