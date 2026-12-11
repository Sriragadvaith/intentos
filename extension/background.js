const storageKey = "intentos-recording";
const popupUrl = chrome.runtime.getURL("popup.html");
const actionsLimit = 250;
let queue = Promise.resolve();

const initial = () => ({ status: "idle", tabId: null, origin: "", actions: [] });

function demoLocation(value) {
  if (!value) return null;
  const { origin, protocol, hostname, pathname } = new URL(value);
  if (protocol !== "http:" || !["127.0.0.1", "localhost"].includes(hostname)
    || !["/demo/students", "/demo/inventory", "/demo/facilities", "/demo/ecommerce", "/demo/pharmacy", "/demo/logistics", "/demo/hr"].includes(pathname)) return null;
  return { origin, path: pathname };
}

function useState(callback) {
  const operation = queue.then(async () => {
    const stored = await chrome.storage.session.get(storageKey);
    const state = stored[storageKey] ?? initial();
    const next = await callback(state);
    if (next !== state) {
      await chrome.storage.session.set({ [storageKey]: next });
      await chrome.action.setBadgeText({ text: next.status === "recording" ? "REC" : next.status === "paused" ? "II" : "" });
    }
    return next;
  });
  queue = operation.catch(() => {});
  return operation;
}

function add(state, action) {
  const last = state.actions.at(-1);
  if (JSON.stringify(last) === JSON.stringify(action) && action.action !== "navigate") return state;
  if (state.actions.length >= actionsLimit) return { ...state, status: "stopped", limitReached: true };
  return { ...state, actions: [...state.actions, action] };
}

function onNavigation(details) {
  if (details.frameId !== 0) return;
  useState((state) => {
    if (state.status !== "recording" || state.tabId !== details.tabId) return state;
    const location = demoLocation(details.url);
    if (location?.origin !== state.origin) return state;
    return add(state, { action: "navigate", path: location.path });
  }).catch(console.error);
}

chrome.webNavigation.onCommitted.addListener(onNavigation);
chrome.webNavigation.onHistoryStateUpdated.addListener(onNavigation);
chrome.tabs.onRemoved.addListener((tabId) => {
  useState((state) => state.tabId === tabId ? { ...state, tabId: null, status: "stopped" } : state).catch(console.error);
});

function updateFromPopup(state, message) {
  switch (message.command) {
    case "status": return state;
    case "reset": return initial();
    case "stop": return { ...state, status: state.status === "idle" ? "idle" : "stopped" };
    case "pause": return state.status === "recording" ? { ...state, status: "paused" } : state;
    case "start": {
      if (["recording", "paused"].includes(state.status)) throw new Error("Stop the active recording first.");
      const location = demoLocation(message.url);
      if (!location || !Number.isInteger(message.tabId)) throw new Error("Open an IntentOS demo portal in the active tab.");
      return add({ ...initial(), origin: location.origin, tabId: message.tabId, status: "recording" }, { action: "navigate", path: location.path });
    }
    case "resume": {
      const location = demoLocation(message.url);
      if (state.status !== "paused" || !location || location.origin !== state.origin || message.tabId !== state.tabId) {
        throw new Error("Return to the original demo tab to resume.");
      }
      const lastNavigation = state.actions.findLast(({ action }) => action === "navigate");
      const next = { ...state, status: "recording" };
      return lastNavigation?.path === location.path ? next : add(next, { action: "navigate", path: location.path });
    }
    default: throw new Error("Unknown recorder action.");
  }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  const operation = useState((state) => {
    if (message.kind === "control" && sender.url === popupUrl) return updateFromPopup(state, message);
    if (message.kind !== "record" || state.status !== "recording" || sender.frameId !== 0 || sender.tab?.id !== state.tabId) return state;
    const location = demoLocation(sender.url);
    if (location?.origin !== state.origin) return state;
    if (message.redact) {
      const lastNavigation = state.actions.findLastIndex(({ action }) => action === "navigate");
      const actions = state.actions.filter((action, index) => index <= lastNavigation
        || !["type", "select"].includes(action.action) || action.target.id !== message.redact);
      return { ...state, actions };
    }
    const lastNavigation = state.actions.findLast(({ action }) => action === "navigate");
    const next = lastNavigation?.path === location.path ? state : add(state, { action: "navigate", path: location.path });
    return next.status === "recording" ? add(next, message.action) : next;
  });
  operation.then((state) => respond({ state }), (error) => respond({ error: error.message }));
  return true;
});
