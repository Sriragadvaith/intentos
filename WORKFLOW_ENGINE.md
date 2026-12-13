# IntentOS Workflow Engine & Self-Healing 2.0

## 1. Execution State Machine (`src/lib/runs.ts`, `src/lib/engine.ts`)
Supported states: `prepared` (awaiting approval), `running`, `paused`, `completed`, `failed`, `cancelled`, `interrupted`.
- **Single Isolated Worker:** Only one browser run executes at a time; concurrent run starts return `409`.
- **Approval Expiration:** Pending previews expire after 10 minutes; paused runs expire after 60 minutes. Expired approvals are rejected (`409`) and never silently reused.
- **Restart Safety:** Any `running` or `paused` job persisted before a server restart transitions to `interrupted` in `runHistory()` and requires fresh operator preparation; existing receipts remain deduplicated via `UNIQUE(portal, identity_key)`.
- **Pre-Retry Verification:** Before clicking submit, `engine.ts` checks `getExisting(portal, values)` so an already-persisted record is never double-submitted.

## 2. Semantic Recovery Algorithm (Self-Healing 2.0, `src/lib/healing.ts`)
When a recorded selector `#id` fails `matchingLocator()` / `validateElementIndependently()`:
1. **Stage 1 (Original Locator):** Verify original `#id` or previously repaired `#id` in the session.
2. **Stage 2 (Deterministic Semantic Alternatives):** Match unique visible/enabled control in the same form by recorded accessible name/label, or (on generalized standard-HTML portals without `data-intentos-*` attributes) by unique HTML `name` attribute or sole `<button type="submit">`.
3. **Stage 3 (Recovery Memory Reuse):** Query `recovery_decisions` in SQLite for `(portal, original_id, field_key, action_type)` and revalidate live against the current DOM (**0 AI calls**).
4. **Stage 4 (Semantic Fingerprint Ranking):** On generalized portals, rank compatible controls using `scoreFingerprintMatch` (`tag`, `type`, `role`, `nameAttr`, `placeholder`, label token overlap, relative order) requiring `>= 0.72` score and `>= 0.15` margin over runner-up.
5. **Stage 5 (Nebius Structured Proposal):** Offer sanitized `{ index, name, type }` candidates to `reflection/beam` (max 2 attempts). Demo controls require `>= 0.75` confidence (`MIN_CONFIDENCE`); generalized submit buttons require `>= 0.85`. Every proposal must pass `validateElementIndependently()` (tag, type, form association, uniqueness, visibility, enabled state).
6. **Stage 6 (Optional Visual Analysis):** Explicitly gated / unavailable on text-only `reflection/beam`.
7. **Stage 7 (Human Intervention):** Throws `HumanIntervention` (`status: "paused"`), presenting safe candidates for operator selection and explicit resume approval.
