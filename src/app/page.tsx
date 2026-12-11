import Link from "next/link";
import { IntentCore } from "./intent-core";

const chapters = [
  ["01 / INTENTION", "Every action begins with intention.", "A person defines the outcome by doing the work once.", "◌  →  ◇"],
  ["02 / OBSERVATION", "Teach by doing.", "The Chrome extension records local form interactions, accessible names and navigation.", "⌁  ⇢  ⌁"],
  ["03 / UNDERSTANDING", "Human behavior becomes machine understanding.", "Nebius turns a validated demonstration into a reusable workflow with CSV bindings.", "◈  ─  ◈"],
  ["04 / EXECUTION", "One demonstration. Reusable intelligence.", "Playwright executes approved rows and verifies persisted receipts.", "▤  →  ⬡"],
  ["05 / ADAPTATION", "Intelligence responds when the interface changes.", "A failed selector triggers a bounded model decision. The runner checks the replacement against the portal contract before continuing.", "⌁  ╳  ⌁"],
  ["06 / VERIFICATION", "Intelligence, proven.", "Historical local prototype results from the final verified test run.", "✓  ◇  ✓"],
] as const;

export default function Website() {
  return <div className="website">
    <section className="hero-scene" aria-labelledby="hero-heading">
      <div className="hero-copy">
        <p className="eyebrow">INTENTOS / INTELLIGENCE IN MOTION</p>
        <h1 id="hero-heading">TEACH ONCE.<br /><em>AUTOMATE FOREVER.</em></h1>
        <p className="hero-lede">The intelligence layer between human intention and machine execution.</p>
        <p className="hero-description">IntentOS learns from human demonstrations, transforms repetitive browser tasks into reusable workflows, and adapts when local demo interfaces change.</p>
        <div className="hero-actions"><Link className="action-primary" href="/dashboard">Launch IntentOS <span>↗</span></Link><a className="action-quiet" href="#intelligence">Explore the intelligence ↓</a></div>
      </div>
      <IntentCore className="hero-core" />
      <div className="hero-index">01 / 09 <span>SCROLL TO EXPLORE</span></div>
    </section>
    <div id="intelligence" className="story">
      {chapters.map(([number, heading, description, art], index) =>
        <section key={number} className={`story-chapter chapter-${index}`}>
          <div className="chapter-ascii" aria-hidden="true">{Array.from({length: 7}, (_, i) => <span key={i}>{art.repeat(i % 2 ? 5 : 7)}</span>)}</div>
          <div className="chapter-copy"><p className="eyebrow">{number}</p><h2>{heading}</h2><p>{description}</p>
            {index === 5 && <div className="benchmark"><strong>40 <small>verified receipts</small></strong><strong>11/11 <small>changed controls repaired</small></strong><strong>20 <small>duplicate rows skipped</small></strong><p>Measured in local student and inventory demonstrations on 11 December 2026. <Link href="/analytics">View results ↗</Link></p></div>}
          </div>
        </section>)}
      <section className="applications"><p className="eyebrow">07 / APPLICATIONS</p><h2>Built for tasks people can teach.</h2><div><Link href="/demo/students">Student registration <span>Live demo ↗</span></Link><Link href="/demo/inventory">Inventory management <span>Live demo ↗</span></Link><p>Examination marks, commerce operations, invoicing, onboarding and testing are illustrative future uses.</p></div></section>
      <section className="team"><p className="eyebrow">08 / THE TEAM</p><h2>Engineered with intent.</h2><div><p><strong>Advaith</strong>Technical Lead</p><p><strong>Kishan</strong>Research and Innovation</p><p><strong>Basheer</strong>Documentation and Presentation</p></div></section>
      <section className="final-scene"><p className="eyebrow">09 / FINAL LAUNCH</p><IntentCore /><h2>The future of automation is taught.</h2><p>IntentOS · Teach once. Automate forever.</p><Link className="action-primary" href="/dashboard">Enter the workspace ↗</Link></section>
    </div>
  </div>;
}
