(() => {
  const portal = { "/demo/students": "students", "/demo/inventory": "inventory" };
  const fields = {
    students: { name: "text", email: "email", program: "select", term: "select" },
    inventory: { sku: "text", product: "text", quantity: "number", category: "select", warehouse: "select" },
  };
  const fieldId = /^[A-Za-z][A-Za-z0-9_-]{0,79}$/;
  const privateField = /password|passcode|passwd|secret|token|otp|credential|api[ _-]?key|auth[ _-]?code|one[ _-]?time/i;
  const privateValue = /\bBearer\s+\S+|\b(?:sk|pk|ghp|github_pat|xox[baprs])[-_][A-Za-z0-9_-]{8,}|\bAKIA[A-Z0-9]{16}\b|\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b|-----BEGIN [A-Z ]*PRIVATE KEY-----/i;
  const highEntropy = /^[A-Za-z0-9_+/=-]{32,}$/;
  const clean = (value) => value.replace(/\s+/g, " ").trim();
  const isSecret = (value) => privateValue.test(value) || highEntropy.test(value);
  const send = (message) => chrome.runtime.sendMessage({ kind: "record", ...message }).catch(() => {});
  let lastFormClick;

  function describe(element) {
    const activePortal = portal[location.pathname];
    const form = element.form;
    if (!activePortal || form?.dataset.intentosForm !== activePortal || !fieldId.test(element.id) || element.disabled) return null;
    const tag = element.tagName.toLowerCase();
    const type = tag === "select" ? "select" : element.type;
    const submit = tag === "button" && type === "submit" && element.hasAttribute("data-intentos-submit");
    const field = submit ? "submit" : element.dataset.intentosField;
    if (!submit && (!Object.hasOwn(fields[activePortal], field) || fields[activePortal][field] !== type)) return null;
    const label = clean([...(element.labels ?? [])].map((node) => node.textContent).join(" "));
    const fromId = element.getAttribute("aria-labelledby")?.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ");
    const name = clean(fromId || element.getAttribute("aria-label") || label || (submit ? element.textContent : ""));
    if (!name || privateField.test([element.id, element.name, element.autocomplete, name, label].join(" "))
      || isSecret(name) || (label && isSecret(label))) return null;
    const role = { select: "combobox", submit: "button", number: "spinbutton", text: "textbox", email: "textbox" }[type];
    return { id: element.id, tag, field, type, role, name: name.slice(0, 120), ...(label ? { label: label.slice(0, 120) } : {}) };
  }

  function capture(element) {
    const target = describe(element);
    if (!target || target.type === "submit") {
      if (fieldId.test(element.id) && element.hasAttribute("data-intentos-field")) return send({ redact: element.id });
      return;
    }
    const value = element.value;
    if (value.length > 120 || isSecret(value.trim())) return send({ redact: target.id });
    return send({ action: { action: target.tag === "select" ? "select" : "type", target, value } });
  }

  document.addEventListener("change", (event) => {
    if (event.isTrusted && (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement)) capture(event.target);
  }, true);

  document.addEventListener("click", (event) => {
    if (!event.isTrusted || !(event.target instanceof Element)) return;
    const control = event.target.closest("input,select,button");
    if (!control) return;
    const target = describe(control);
    if (!target) return;
    if (target.field === "submit") {
      for (const input of control.form.elements) if (input.matches("input,select")) capture(input);
      lastFormClick = { control, at: performance.now() };
    }
    send({ action: { action: "click", target } });
  }, true);

  document.addEventListener("submit", (event) => {
    if (!event.isTrusted || !event.submitter || !event.target.matches("form[data-intentos-form]")) return;
    if (lastFormClick?.control === event.submitter && performance.now() - lastFormClick.at < 1000) return;
    const target = describe(event.submitter);
    if (!target) return;
    for (const control of event.target.elements) if (control.matches("input,select")) capture(control);
    send({ action: { action: "click", target } });
  }, true);

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (message.kind !== "flush" || sender.url !== chrome.runtime.getURL("popup.html")) return;
    const focused = document.activeElement;
    if (!(focused instanceof HTMLInputElement || focused instanceof HTMLSelectElement)) { respond(); return; }
    Promise.resolve(capture(focused)).finally(() => respond());
    return true;
  });
})();
