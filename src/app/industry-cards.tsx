import Link from "next/link";
import { portals, type PortalId } from "@/lib/portals";
import { workflowTemplates } from "@/lib/templates";

const orderedPortals: PortalId[] = ["ecommerce", "pharmacy", "logistics", "hr", "students", "inventory", "facilities"];

function IndustryIcon({ portal }: { portal: PortalId }) {
  switch (portal) {
    case "ecommerce":
      return (
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
          <path d="M3 6h18" />
          <path d="M16 10a4 4 0 0 1-8 0" />
        </svg>
      );
    case "pharmacy":
      return (
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <rect x="4" y="4" width="16" height="16" rx="3" />
          <path d="M12 8v8M8 12h8" />
        </svg>
      );
    case "logistics":
      return (
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M10 17h4V5H2v12h3" />
          <path d="M14 8h4l4 4v5h-2" />
          <circle cx="7.5" cy="17.5" r="2.5" />
          <circle cx="17.5" cy="17.5" r="2.5" />
        </svg>
      );
    case "hr":
      return (
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <circle cx="9" cy="7" r="4" />
          <path d="M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2" />
          <path d="M19 8v6M22 11h-6" />
        </svg>
      );
    case "students":
      return (
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M22 10 12 5 2 10l10 5 10-5Z" />
          <path d="M6 12v5c3 2 9 2 12 0v-5" />
        </svg>
      );
    case "inventory":
      return (
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="m12 2 9 5-9 5-9-5 9-5Z" />
          <path d="m3 12 9 5 9-5" />
          <path d="m3 17 9 5 9-5" />
        </svg>
      );
    case "facilities":
      return (
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M3 21h18" />
          <path d="M5 21V7l7-4 7 4v14" />
          <path d="M9 21v-6h6v6" />
        </svg>
      );
  }
}

export function IndustryCards({ compact = false }: { compact?: boolean }) {
  return (
    <div className="industry-grid">
      {orderedPortals.map((id, index) => {
        const def = portals[id];
        const templates = workflowTemplates.filter((t) => t.portal === id);
        return (
          <article key={id} data-portal={id} className="industry-card">
            <div className="industry-card-head">
              <span className="industry-icon">
                <IndustryIcon portal={id} />
              </span>
              <span className="industry-kicker">
                {String(index + 1).padStart(2, "0")} / {def.industry.toUpperCase()}
              </span>
            </div>

            <h3>{def.title}</h3>
            <p className="industry-desc">{def.description}</p>

            {!compact && (
              <div className="industry-meta">
                <div>
                  <span className="meta-label">Capabilities</span>
                  <p>
                    {def.fields.length} typed fields ({def.generalized ? "standard HTML semantics" : "controlled selectors"}) · layout recovery · duplicate-safe receipts
                  </p>
                </div>
                <div>
                  <span className="meta-label">Templates</span>
                  <p>{templates.map((t) => t.name).join(" · ")}</p>
                </div>
              </div>
            )}

            <div className="industry-actions">
              <Link className="industry-open" href={`/demo/${id}`}>
                Open Portal ↗
              </Link>
              <a className="industry-dl" href={`/samples/${id}.xlsx`} download>
                Download Excel
              </a>
              <a className="industry-dl" href={`/samples/${id}.csv`} download>
                Download CSV
              </a>
            </div>
          </article>
        );
      })}
    </div>
  );
}
