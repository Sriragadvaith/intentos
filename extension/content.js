(() => {
  const portal = {
    "/demo/students": "students",
    "/demo/inventory": "inventory",
    "/demo/facilities": "facilities",
    "/demo/ecommerce": "ecommerce",
    "/demo/pharmacy": "pharmacy",
    "/demo/logistics": "logistics",
    "/demo/hr": "hr",
  };
  const fields = {
    students: { name: "text", email: "email", program: "select", term: "select" },
    inventory: { sku: "text", product: "text", quantity: "number", category: "select", warehouse: "select" },
    facilities: { booking_id: "text", requester: "text", room: "select", booking_date: "text", safety_confirmed: "checkbox" },
    ecommerce: { product_id: "text", product_name: "text", category: "select", price: "number", quantity: "number", description: "textarea" },
    pharmacy: { batch_number: "text", medicine_name: "text", expiry_date: "date", stock_quantity: "number", supplier: "select" },
    logistics: { shipment_id: "text", destination: "text", package_weight: "number", delivery_status: "select" },
    hr: { employee_id: "text", employee_name: "text", department: "select", designation: "text", joining_date: "date" },
  };
  const fieldId = /^[A-Za-z][A-Za-z0-9_-]{0,79}$/;
  const privateField = /password|passcode|passwd|secret|token|otp|credential|api[ _-]?key|auth[ _-]?code|one[ _-]?time|(?:current|new)[ _-]?password/i;
  const privateValue = /\bBearer\s+\S+|\bBasic\s+[A-Za-z0-9+/=]{12,}|\b(?:password|passcode|api[ _-]?key|(?:access|refresh|id)[ _-]?token|client[ _-]?secret)\s*[:=]\s*\S+|\b(?:sk|pk|ghp|github_pat|xox[baprs])[-_][A-Za-z0-9_-]{8,}|\bv1\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}|\bAKIA[A-Z0-9]{16}\b|\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b|-----BEGIN [A-Z ]*PRIVATE KEY-----/i;
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const highEntropy = /^(?:(?=.*[a-z])(?=.*[A-Z])(?=.*\d)|(?=.*[+/=]))[A-Za-z0-9_+/=-]{32,}$/;
  const clean = (value) => value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  const isSecret = (value) => {
    const trimmed = value.trim();
    return Boolean(trimmed) && (privateValue.test(trimmed) || (!uuidPattern.test(trimmed) && highEntropy.test(trimmed)));
  };
  const send = (message) => chrome.runtime.sendMessage({ kind: "record", ...message }).catch(() => {});
  let lastFormClick;
  let edited = new WeakSet();

  function describe(element) {
    const activePortal = portal[location.pathname];
    const form = element.form;
    const isGeneralized = activePortal && !["students", "inventory"].includes(activePortal);
    if (!activePortal || !form || (!isGeneralized && form.dataset.intentosForm !== activePortal) || !fieldId.test(element.id) || element.disabled) return null;
    const tag = element.tagName.toLowerCase();
    const type = tag === "select" ? "select" : tag === "textarea" ? "textarea" : element.type;
    const submit = tag === "button" && type === "submit" && (isGeneralized || element.hasAttribute("data-intentos-submit"));
    const field = submit ? "submit" : (isGeneralized ? element.name : element.dataset.intentosField);
    if (!submit && (!Object.hasOwn(fields[activePortal], field) || fields[activePortal][field] !== type)) return null;
    const label = clean([...(element.labels ?? [])].map((node) => node.textContent).join(" "));
    const fromId = element.getAttribute("aria-labelledby")?.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ");
    const name = clean(fromId || element.getAttribute("aria-label") || label || (submit ? element.textContent : ""));
    if (!name || privateField.test([element.id, element.name, element.autocomplete, name, label].join(" "))
      || isSecret(element.id) || isSecret(name) || (label && isSecret(label))) return null;
    const role = { select: "combobox", submit: "button", number: "spinbutton", text: "textbox", email: "textbox", date: "textbox", textarea: "textbox", checkbox: "checkbox" }[type];
    return { id: element.id, tag, field, type, role, name: name.slice(0, 120), ...(label ? { label: label.slice(0, 120) } : {}) };
  }

  function capture(element) {
    if (!edited.delete(element)) return;
    const target = describe(element);
    if (!target || target.type === "submit") {
      if (fieldId.test(element.id) && !isSecret(element.id) && element.hasAttribute("data-intentos-field")) return send({ redact: element.id });
      return;
    }
    if (target.type === "checkbox") {
      return send({ action: { action: "check", target, value: element.checked ? "true" : "false" } });
    }
    const value = element.value;
    if (value.length > 300 || isSecret(value.trim())) return send({ redact: target.id });
    return send({ action: { action: target.tag === "select" ? "select" : "type", target, value } });
  }

  document.addEventListener("input", (event) => {
    if (event.isTrusted && (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || event.target instanceof HTMLTextAreaElement)) edited.add(event.target);
  }, true);

  document.addEventListener("change", (event) => {
    if (event.isTrusted && (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || event.target instanceof HTMLTextAreaElement)) capture(event.target);
  }, true);

  document.addEventListener("click", (event) => {
    if (!event.isTrusted || !(event.target instanceof Element)) return;
    const control = event.target.closest("input,select,textarea,button");
    if (!control) return;
    const target = describe(control);
    if (!target) return;
    if (target.field === "submit") {
      for (const input of control.form.elements) if (input.matches("input,select,textarea")) capture(input);
      lastFormClick = { control, at: performance.now() };
    }
    send({ action: { action: "click", target } });
  }, true);

  document.addEventListener("submit", (event) => {
    if (!event.isTrusted || !event.submitter || !event.target.matches("form")) return;
    if (lastFormClick?.control === event.submitter && performance.now() - lastFormClick.at < 1000) return;
    const target = describe(event.submitter);
    if (!target) return;
    for (const control of event.target.elements) if (control.matches("input,select,textarea")) capture(control);
    send({ action: { action: "click", target } });
  }, true);

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.url !== chrome.runtime.getURL("popup.html")) return;
    if (message.kind === "begin") {
      edited = new WeakSet();
      respond();
      return;
    }
    if (message.kind !== "flush") return;
    const focused = document.activeElement;
    if (!(focused instanceof HTMLInputElement || focused instanceof HTMLSelectElement || focused instanceof HTMLTextAreaElement)) { respond(); return; }
    Promise.resolve(capture(focused)).finally(() => respond());
    return true;
  });
})();
