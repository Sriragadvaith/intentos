import { Websites } from "../websites";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Dashboard } from "../dashboard";
import { IntentCore } from "../intent-core";
import { SectionExtras } from "../section-extras";
import { FeatureExplorer } from "@/components/omega/feature-explorer";
import { ChronosAutomationsView } from "@/components/chronos/automations-view";
import { publicShowcase } from "@/lib/public-showcase";

import { ImmersiveExplanation } from "@/components/omega/immersive-explanation";

const sections: Record<string, { number: string; title: string; lead: string; tone: string }> = {
  websites: { number: "16", title: "My Websites", lead: "Register approved pages, teach a form and review each browser run.", tone: "network" },
  "command-prompt": { number: "00", title: "Command Prompt", lead: "Plan an inspectable local workflow from a natural language instruction.", tone: "signal" },
  dashboard: { number: "01", title: "Command Center", lead: "One place to observe, prepare, approve and verify local automation.", tone: "core" },
  recorder: { number: "02", title: "Observation Lab", lead: "Import a real Chrome extension demonstration. Inspect the recorded actions and keep private values out of the workflow.", tone: "signal" },
  intelligence: { number: "03", title: "Reasoning Chamber", lead: "Ask Nebius to turn recorded behavior into a structured, validated task.", tone: "core" },
  workflows: { number: "04", title: "Workflow Studio", lead: "Map every field, inspect the reusable JSON and prepare a browser run.", tone: "network" },
  datasets: { number: "05", title: "Dataset Manager", lead: "Load synthetic CSV records, check columns and bind them to form fields.", tone: "rows" },
  execution: { number: "06", title: "Execution Center", lead: "Review each submission, grant approval and follow verified browser execution.", tone: "network" },
  automations: { number: "06B", title: "Automations", lead: "Persistent future execution, folder monitoring, incremental sync, and verified reporting.", tone: "core" },
  "self-healing": { number: "07", title: "Self-Healing Lab", lead: "Inspect actual selector failures and the model's validated recovery decisions.", tone: "fracture" },
  approvals: { number: "08", title: "Human Intervention", lead: "Resolve paused runs when the engine cannot safely identify a replacement.", tone: "fracture" },
  history: { number: "09", title: "Execution History", lead: "Read durable run logs, receipt counts and duplicate decisions.", tone: "rows" },
  analytics: { number: "10", title: "Measured Results", lead: "See actual local runs alongside clearly labeled historical prototype results.", tone: "rows" },
  demos: { number: "11", title: "Demo Portals", lead: "Seven controlled industry environments for teaching and testing browser tasks.", tone: "network" },
  system: { number: "12", title: "System Health", lead: "Check provider configuration and the local runtime without revealing credentials.", tone: "signal" },
  docs: { number: "13", title: "Field Notes", lead: "A concise guide to demonstrations, approvals, recovery and local operation.", tone: "rows" },
  settings: { number: "14", title: "Preferences", lead: "Choose visual quality and motion for this browser.", tone: "core" },
  presentation: { number: "15", title: "Presentation Mode", lead: "Project live run progress and recovery decisions for the jury.", tone: "core" },
};

export function generateStaticParams() { return Object.keys(sections).map((section) => ({ section })); }

export default async function SectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const details = sections[section];
  if (!details) notFound();
  const showcase = publicShowcase();
  return <div className={`operation operation-${section}`}>
    <header className="operation-heading">
      <div><p className="eyebrow">INTENTOS / {details.number}</p><h1>{details.title}</h1><p>{details.lead}</p></div>
      <div className="operation-graphic" aria-hidden="true">
        {details.tone === "core" ? <IntentCore /> : <span>{details.tone === "fracture" ? "⟐ ─ ╱ ─ ⟐" : details.tone === "network" ? "◈ ─ ◇ ─ ◈" : details.tone === "rows" ? "▤  ▤  ▤" : "⌁  ◇  ⌁"}</span>}
      </div>
    </header>
    <div className="operation-content">
      {showcase && <section className="panel" aria-label="Public showcase notice">
        <h2>Public showcase</h2>
        <p className="!text-[#515154]">Explore the cinematic explanations, documentation and seven industry forms. Browser automation, submissions, saved data and AI calls run only in the trusted local IntentOS application.</p>
        <p className="!text-[#515154]"><Link href="/demos">Explore demo portals</Link> · <Link href="/docs">Read field notes</Link></p>
      </section>}
      {(["recorder", "datasets", "demos"] as const).map(mode => section === mode && <ImmersiveExplanation key={mode} mode={mode} />)}
      {showcase && section === "workflows" && <ImmersiveExplanation mode="workflows" />}
      {section === "command-prompt" && <FeatureExplorer initial="prompt" />}
      {section === "execution" && <FeatureExplorer initial="execution" live={!showcase} />}
      {section === "automations" && !showcase && <ChronosAutomationsView />}
      {section === "self-healing" && <FeatureExplorer initial="healing" live={!showcase} />}
      {section === "docs" && <FeatureExplorer initial="docs" />}
      {!showcase && ["dashboard","recorder","intelligence","workflows","datasets","execution","self-healing","approvals","history","analytics","system","command-prompt"].includes(section) && <Dashboard section={section} />}
      {!showcase && (section==="websites"||section==="command-prompt") && <Websites prompt={section==="command-prompt"} />}
      {(!showcase || ["demos", "docs", "settings"].includes(section)) && <SectionExtras section={section} />}
      {showcase && section === "dashboard" && <SectionExtras section="demos" />}
    </div>
    <footer className="operation-footer"><Link href="/">← Website</Link><Link href="/dashboard">Command Center ↗</Link></footer>
  </div>;
}
