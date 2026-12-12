// Injected only into the approved top-level tab. Never read field values.
(() => {
  if (globalThis.intentNexusInstalled) return;
  globalThis.intentNexusInstalled = true;
  const safe = (s) =>
    s &&
    s.length <= 100 &&
    !/password|passwd|passcode|auth|secret|cookie|session|token|otp|one.time|credit|card|cvv|captcha|key|bearer|csrf|ignore|override|instruction|[<>@]|[a-z0-9_-]{32}|(?:sk|pk|ghp)-|eyJ|v1\./i.test(
      s,
    );
  function describe(e) {
    const ref = e.getAttribute("aria-labelledby");
    const parent = (
      ref ? document.getElementById(ref) : e.labels?.[0]
    )?.cloneNode(true);
    if (parent?.matches("input,textarea,select")) return;
    parent
      ?.querySelectorAll("input,textarea,select")
      .forEach((control) => control.remove());
    const labelled = (e.getAttribute("aria-labelledby") || "").split(/\s+/).map(id => document.getElementById(id)?.textContent?.trim()).filter(Boolean).join(" ");
    const label = (
      e.getAttribute("aria-label") || labelled ||
      parent?.textContent ||
      (e.tagName === "BUTTON" ? e.innerText : "") ||
      ""
    )
      .trim()
      .replace(/\s+/g, " ");
    if (
      !safe(label) ||
      !safe([e.name, e.id, e.autocomplete, e.type, e.placeholder].join(" "))
    )
      return;
    return label;
  }
  function send(action) {
    chrome.runtime.sendMessage({ kind: "nexus", action }).catch(() => {});
  }
  document.addEventListener(
    "change",
    (event) => {
      const e = event.target;
      if (
        !event.isTrusted ||
        (!e.name && location.origin !== "https://docs.google.com") ||
        !e.matches("input,textarea,select") ||
        e.closest("[hidden],[inert]")
      )
        return;
      const kind = e.tagName === "SELECT" ? "select" : e.type;
      if (
        ![
          "text",
          "email",
          "number",
          "date",
          "checkbox",
          "select",
          "textarea",
        ].includes(kind)
      )
        return;
      const label = describe(e);
      if (label)
        send({
          action: "field",
          target: {
            kind,
            label,
            ...(e.id ? { id: e.id } : {}),
            ...(e.name ? { name: e.name } : {}),
          },
        });
    },
    true,
  );
  document.addEventListener(
    "submit",
    (event) => {
      if (
        !event.isTrusted ||
        !event.submitter ||
        event.target.method !== "post"
      )
        return;
      const url = new URL(
        event.submitter.hasAttribute("formaction")
          ? event.submitter.formAction
          : event.target.action,
      );
      const label = describe(event.submitter);
      if (label && url.origin === location.origin && !url.search && !url.hash)
        send({ action: "submit", path: url.pathname, label });
    },
    true,
  );
  document.addEventListener("click", event => {
    if (!event.isTrusted || location.origin !== "https://docs.google.com") return;
    const control = event.target.closest('[role="radio"], [role="button"]');
    if (!control) return;
    if (control.getAttribute("role") === "radio") {
      const group = control.closest('[role="radiogroup"]');
      const question = group?.getAttribute("aria-label") || (group?.getAttribute("aria-labelledby") || "").split(/\s+/).map(id => document.getElementById(id)?.textContent?.trim()).filter(Boolean)[0];
      const option = control.getAttribute("aria-label");
      if (safe(question) && safe(option)) send({action:"field", target:{kind:"radio",label:question,option}});
    }
  }, true);
  document.addEventListener("pointerdown", event => {
    if (!event.isTrusted || location.origin !== "https://docs.google.com") return;
    const control = event.target.closest('[role="button"]');
    if (control?.getAttribute("aria-label") === "Submit")
      send({action:"submit",path:location.pathname,label:"Submit"});
  }, true);
})();
