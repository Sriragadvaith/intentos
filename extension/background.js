const storageKey = "intentos-recording";
const popupUrl = chrome.runtime.getURL("popup.html");
const actionsLimit = 250;
const googleResponder = /^\/forms\/(?:u\/\d+\/)?d\/(?:e\/)?[\w-]{10,160}\/viewform\/?$/;
function scopedUrl(url) {
  const parsed = new URL(url);
  if (parsed.origin === "https://docs.google.com" && googleResponder.test(parsed.pathname)
    && [...parsed.searchParams.keys()].every(key => key === "usp") && !parsed.hash) {
    return parsed.origin + parsed.pathname;
  }
  return url;
}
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

async function inject(tabId,url,scope){
 if(!scope.includes(scopedUrl(url)))throw Error("Outside scope");
 const u=new URL(url);
 if(u.origin!=="http://127.0.0.1:3197" && (u.protocol!=="https:"||!await chrome.permissions.contains({origins:[u.origin+"/*"]})))throw Error("Permission required");
 await chrome.scripting.executeScript({target:{tabId},files:["nexus.js"]});
}
function onNavigation(details) {
  if (details.frameId !== 0) return;
  useState(async (state) => {
    if (state.status !== "recording" || state.tabId !== details.tabId) return state;
    if(state.scope){
      if(state.actions.at(-1)?.action==="submit")return {...state,status:"stopped"};
      try{await inject(state.tabId,details.url,state.scope)}catch{return {...state,status:"paused"}}
      return add(state,{action:"navigate",path:new URL(details.url).pathname});
    }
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

async function updateFromPopup(state, message) {
  switch (message.command) {
    case "website":{
     const {scope,tabId,url}=message;
     if(["recording","paused"].includes(state.status)||!scope.length||scope.length>12)throw Error("Invalid scope");
     const {origin,pathname}=new URL(url);
     for(const value of scope){
       const u=new URL(value);
       const google=origin==="https://docs.google.com" && googleResponder.test(u.pathname);
       if(value!==origin+u.pathname||!google&&!/^\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]*$/i.test(u.pathname)||!google&&/login|signin|logout|cookie|password|token|oauth|session|secret|captcha|[a-z0-9_-]{32}/i.test(u.pathname))throw Error("Unsupported page");
     }
     await inject(tabId,url,scope);
     return add({...initial(),origin,scope,tabId,status:"recording"},{action:"navigate",path:pathname});
   }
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
      if(state.scope){
        if(state.status!=="paused"||message.tabId!==state.tabId)throw Error("Return to the original website tab.");
        await inject(state.tabId,message.url,state.scope);
        const path=new URL(message.url).pathname;
        const resumed={...state,status:"recording"};
        return state.actions.findLast(a=>a.action==="navigate")?.path===path?resumed:add(resumed,{action:"navigate",path});
      }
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
  const operation = useState(async (state) => {
    if (message.kind === "control" && sender.url === popupUrl) return updateFromPopup(state, message);
    if(state.scope){
     if(message.kind!=="nexus"||state.status!=="recording"||sender.frameId!==0||sender.tab?.id!==state.tabId||!state.scope.includes(scopedUrl(sender.url)))return state;
     if(state.origin.startsWith("https:")&&!await chrome.permissions.contains({origins:[state.origin+"/*"]}))return {...state,status:"stopped"};
     const a=message.action;
     if(a.action==="submit"){
       if(!state.scope.includes(state.origin+a.path))return {...state,status:"paused"};
       return {...add(state,a),status:"stopped"};
     }
     if(a.action!=="field"||state.actions.some(x=>x.target?.label===a.target.label))return state;
     return add(state,a);
    }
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
  operation.then((state) => respond(sender.url===popupUrl ? {state} : {}), (error) => respond({ error: error.message }));
  return true;
});
