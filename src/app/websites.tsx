"use client";
import { useEffect, useState, type ReactNode } from "react";
import { inspectRegistration } from "@/lib/registration";
import type { Site, Plan } from "@/lib/nexus";
type Registered = Site & { enabled: boolean; id: string };
type Saved = Plan & { id: string };
type FileData = { filename: string; csv?: string; base64?: string };
type Review = {
  ticket: string;
  workflow: Plan;
  rows: Record<string, string>[];
};
type Result = {
  state: string;
  repairs?: number;
  reason?: string;
  output?: string;
};
async function call<T>(body?: object): Promise<T> {
  const response = await fetch(
    "/api/nexus",
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  ).catch(() => {
    throw Error(
      "Could not reach the local IntentOS server. Check the connection and try again.",
    );
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "Request failed.");
  return data;
}
const normalize = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9]/g, "");
function targets(recording: Plan["recording"]) {
  return recording.actions
    .filter((a) => a.action === "field")
    .map((a) => a.target);
}
function match(recording: Plan["recording"], columns: string[]) {
  return targets(recording).map(
    (f) =>
      columns.find((c) => normalize(c) === normalize(f.label)) ||
      columns.find((c) => normalize(c) === normalize(f.name || "")) ||
      "",
  );
}
export function Websites({ prompt = false }: { prompt?: boolean }) {
  const [urlsInput, setUrlsInput] = useState("");
  let inspection = "";
  if (urlsInput.trim()) {
    try {
      inspection = inspectRegistration(urlsInput).summary;
    } catch (e) {
      inspection = (e as Error).message;
    }
  }
  const [sites, setSites] = useState<Registered[]>([]);
  const [plans, setPlans] = useState<Saved[]>([]);
  const [siteId, select] = useState("");
  const [draft, setDraft] = useState<Plan>();
  const [saved, setSaved] = useState("");
  const [file, setFile] = useState<FileData>();
  const [columns, setColumns] = useState<string[]>([]);
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [review, setReview] = useState<Review>();
  const [results, setResults] = useState<Result[]>([]);
  const [session, setSession] = useState("");
  const site = sites.find((s) => s.id === siteId);
  async function refresh() {
    const data = await call<{ sites: Registered[]; plans: Saved[] }>();
    setSites(data.sites);
    setPlans(data.plans);
  }
  useEffect(() => {
    void refresh().catch(() => setMessage("Could not load websites."));
  }, []);
  function clear() {
    setReview(undefined);
    setResults([]);
    setMessage("");
  }
  function choose(id: string) {
    clear();
    select(id);
    setSession("");
    setDraft(undefined);
    setSaved("");
    setColumns([]);
    setFile(undefined);
    setInstruction("");
  }
  async function task(fn: () => Promise<void>) {
    setBusy(true);
    clear();
    try {
      await fn();
    } catch (e) {
      setMessage(
        e instanceof SyntaxError
          ? "Invalid recording JSON."
          : e instanceof Error
            ? e.message
            : "Request failed.",
      );
    } finally {
      setBusy(false);
    }
  }
  function patch(change: Partial<Plan>) {
    clear();
    if (draft) setDraft({ ...draft, ...change });
  }
  const controls: ReactNode = (
    <>
      <label>
        Authorized website
        <select value={siteId} onChange={(e) => choose(e.target.value)}>
          <option value="">Choose website</option>
          {sites.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} · {s.origin}
            </option>
          ))}
        </select>
      </label>
      {site && (
        <div key={siteId}>
          <p>
            {site.enabled
              ? "Operator allowlist active · approval required"
              : "Execution disabled · registration and planning only"}
          </p>
          <p>
            {site.origin === "https://docs.google.com" ? (
              "Google Forms registration saved. Recording and execution require a verified Google Forms adapter."
            ) : (
              <>
                Paste these exact URLs into My Websites in the extension. Record
                navigation first, then fill one form and submit. Login pages
                must stay separate.
              </>
            )}
          </p>
          <pre>{site.paths.map((path) => site.origin + path).join("\n")}</pre>
          <button
            type="button"
            onClick={() => {
              if (
                confirm(
                  "Remove this registration and saved workflows? Also forget access in the extension.",
                )
              )
                void task(async () => {
                  await call({ op: "revoke", id: siteId });
                  choose("");
                  await refresh();
                });
            }}
          >
            Remove website and workflows
          </button>
          <h3>Workflow studio</h3>
          <label>
            Saved website workflow
            <select
              value={saved}
              onChange={(e) => {
                clear();
                setSaved(e.target.value);
                const p = plans.find((w) => w.id === e.target.value);
                if (p) {
                  const { id, ...rest } = p;
                  setSaved(id);
                  setDraft(rest);
                } else setDraft(undefined);
              }}
            >
              <option value="">New demonstration</option>
              {plans
                .filter((w) => w.siteId === siteId)
                .map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Import website recording
            <input
              type="file"
              accept=".json"
              onChange={(e) => {
                const input = e.target.files?.[0];
                e.target.value = "";
                if (input)
                  void task(async () => {
                    if (input.size > 200000)
                      throw Error("Recording too large.");
                    const recording = JSON.parse(await input.text());
                    if (
                      recording.version !== 2 ||
                      recording.origin !== site.origin ||
                      !Array.isArray(recording.actions) ||
                      recording.actions.some(
                        (a: { action: string; target?: { label?: string } }) =>
                          !a ||
                          typeof a.action !== "string" ||
                          (a.action === "field" &&
                            typeof a.target?.label !== "string"),
                      )
                    )
                      throw Error("Choose the matching website export.");
                    setSaved("");
                    setDraft({
                      siteId,
                      name: site.name + " workflow",
                      recording,
                      bindings: match(recording, columns),
                      result: "",
                      extract: false,
                    });
                  });
              }}
            />
          </label>
          <label>
            Website dataset · CSV, XLSX or JSON
            <input
              type="file"
              accept=".csv,.xlsx,.json"
              onChange={(e) => {
                const input = e.target.files?.[0];
                if (!input) return;
                void task(async () => {
                  setFile(undefined);
                  setColumns([]);
                  if (input.size > 2000000) throw Error("File too large.");
                  const data: FileData = { filename: input.name };
                  if (/\.xlsx$/i.test(input.name)) {
                    const bytes = new Uint8Array(await input.arrayBuffer());
                    let binary = "";
                    for (let i = 0; i < bytes.length; i += 8192)
                      binary += String.fromCharCode(
                        ...bytes.subarray(i, i + 8192),
                      );
                    data.base64 = btoa(binary);
                  } else data.csv = await input.text();
                  const { columns } = await call<{ columns: string[] }>({
                    op: "columns",
                    file: data,
                  });
                  setFile(data);
                  setColumns(columns);
                  if (draft)
                    setDraft({
                      ...draft,
                      bindings: match(draft.recording, columns).map((v, i) =>
                        columns.includes(draft.bindings[i])
                          ? draft.bindings[i]
                          : v,
                      ),
                    });
                });
              }}
            />
          </label>
          {draft && (
            <>
              <label>
                Workflow name
                <input
                  value={draft.name}
                  onChange={(e) => patch({ name: e.target.value })}
                />
              </label>
              <label>
                Expected status after navigation or submission
                <input
                  value={draft.result}
                  onChange={(e) => patch({ result: e.target.value })}
                  placeholder="Exact visible status message"
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={draft.extract}
                  onChange={(e) => patch({ extract: e.target.checked })}
                />{" "}
                Allow reading the status and its suffix
              </label>
              {targets(draft.recording).map((f, i) => (
                <label key={i}>
                  {String(f.label)} · {String(f.kind)}
                  <select
                    value={draft.bindings[i]}
                    onChange={(e) =>
                      patch({
                        bindings: draft.bindings.map((v, j) =>
                          i === j ? e.target.value : v,
                        ),
                      })
                    }
                  >
                    <option value="">Choose column</option>
                    {Array.from(new Set([...columns, draft.bindings[i]]))
                      .filter(Boolean)
                      .map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                  </select>
                </label>
              ))}
              <label>
                Website instruction
                <input
                  value={instruction}
                  placeholder="Map Asset title to Title and Zone to Area"
                  onChange={(e) => {
                    clear();
                    setInstruction(e.target.value);
                  }}
                />
              </label>
              <p>
                Nebius receives your instruction, field labels and column names.
                It can suggest bindings within the recording. Review the
                expected status and all columns before running.
              </p>
              <button
                type="button"
                onClick={() =>
                  void task(async () =>
                    setDraft(
                      await call<Plan>({
                        op: "generate",
                        instruction,
                        columns,
                        workflow: {
                          ...draft,
                          bindings: targets(draft.recording).map(
                            (f) => f.label,
                          ),
                        },
                      }),
                    ),
                  )
                }
              >
                Generate with Nebius
              </button>
              <button
                type="button"
                onClick={() =>
                  void task(async () => {
                    const r = await call<{ id: string }>({
                      op: "save",
                      workflow: draft,
                      id: saved || undefined,
                    });
                    setSaved(r.id);
                    await refresh();
                    setMessage("Workflow saved.");
                  })
                }
              >
                Save workflow
              </button>
              <button
                type="button"
                onClick={() =>
                  void task(async () => {
                    const copy = { ...draft, name: draft.name + " copy" };
                    const r = await call<{ id: string }>({
                      op: "save",
                      workflow: copy,
                    });
                    setSaved(r.id);
                    setDraft(copy);
                    await refresh();
                  })
                }
              >
                Duplicate workflow
              </button>
              <button
                type="button"
                onClick={() =>
                  void task(async () =>
                    setReview(
                      await call<Review>({
                        op: "preview",
                        workflow: draft,
                        file,
                      }),
                    ),
                  )
                }
              >
                Dry run
              </button>
              {review && (
                <section>
                  <h3>Review exact actions and rows</h3>
                  <p>
                    Offline preview only. Approval expires in three minutes.
                  </p>
                  <pre>
                    {JSON.stringify(
                      { workflow: review.workflow, rows: review.rows },
                      null,
                      2,
                    )}
                  </pre>
                  {site.login && (
                    <button
                      type="button"
                      disabled={!site.enabled}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          setSession(
                            (
                              await call<{ session: string }>({
                                op: "login",
                                id: siteId,
                              })
                            ).session,
                          );
                          setMessage(
                            "Sign in manually in the separate browser, then approve here.",
                          );
                        } catch {
                          setMessage("Login browser unavailable.");
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      Open manual login
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!site.enabled || (!!site.login && !session)}
                    onClick={() =>
                      void task(async () => {
                        setSession("");
                        const r = await call<{ results: Result[] }>({
                          op: "execute",
                          approved: true,
                          ticket: review.ticket,
                          session: session || undefined,
                        });
                        setResults(r.results);
                      })
                    }
                  >
                    Approve and execute {review.rows.length} rows on{" "}
                    {site.origin}
                  </button>
                </section>
              )}
              {results.map((r, i) => (
                <p key={i}>
                  Row {i + 1} · {r.state} · {r.repairs ?? 0} repairs {r.output}{" "}
                  {r.reason}
                </p>
              ))}
            </>
          )}
        </div>
      )}
    </>
  );
  return (
    <section className="nexus" aria-label="My Websites">
      <p className="eyebrow">NEXUS / PERMISSIONED WEBSITES</p>
      <fieldset disabled={busy}>
        {prompt ? (
          <p>
            Plan from a registered demonstration or{" "}
            <a href="/websites">register a website</a>.
          </p>
        ) : (
          <details open={!sites.length}>
            <summary>Register an authorized website</summary>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                void task(async () => {
                  const { origin, paths } = inspectRegistration(
                    String(data.get("urls")),
                  );
                  const r = await call<{ id: string }>({
                    op: "register",
                    site: {
                      name: data.get("name"),
                      origin,
                      paths,
                      login: data.get("login") || undefined,
                      consent: data.has("consent"),
                    },
                  });
                  await refresh();
                  choose(r.id);
                });
              }}
            >
              <label>
                Website name
                <input required name="name" />
              </label>
              <label>
                Allowed URLs including submission destination
                <textarea
                  name="urls"
                  value={urlsInput}
                  onChange={(e) => setUrlsInput(e.target.value)}
                  required
                  placeholder="One exact HTTPS URL per line"
                />
              </label>
              <label>
                Optional separate login path
                <input name="login" placeholder="/login" />
              </label>
              <label>
                <input name="consent" type="checkbox" required /> I have
                permission to automate these pages.
              </label>
              <p aria-live="polite">{inspection}</p>
              <button>Register website</button>
            </form>
          </details>
        )}
        {controls}
      </fieldset>
      <p role="status">{busy ? "Working…" : message}</p>
    </section>
  );
}
