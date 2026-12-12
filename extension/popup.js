const controls = Object.fromEntries(["start", "pause", "resume", "stop", "reset", "export"].map((id) => [id, document.getElementById(id)]));
const error = document.getElementById("error");
let state;

function render() {
  const { status, actions, limitReached } = state;
  document.getElementById("status").textContent = `${status[0].toUpperCase() + status.slice(1)} · ${actions.length} actions${limitReached ? " · recording limit reached" : ""}`;
  const review=document.getElementById("review");
  review.replaceChildren(...actions.map(a=>{const li=document.createElement("li");li.textContent=[a.action,a.target?.label||a.label||a.path].filter(Boolean).join(" · ");return li}));
  controls.start.disabled = ["recording", "paused"].includes(status);
  controls.pause.disabled = status !== "recording";
  controls.resume.disabled = status !== "paused";
  controls.stop.disabled = !["recording", "paused"].includes(status);
  controls.reset.disabled = status === "idle";
  controls.export.disabled = status !== "stopped" || !actions.length;
}

async function command(command) {
  try {
    error.textContent = "";
    let tab;
    if (["start", "resume"].includes(command)) {
      [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.id && (command === "resume" || state?.status !== "recording")) {
        await chrome.tabs.sendMessage(tab.id, { kind: "begin" }).catch(() => {});
      }
    }
    if (["pause", "stop"].includes(command) && state?.status === "recording") {
      const destination = state.tabId;
      if (destination !== null) await chrome.tabs.sendMessage(destination, { kind: "flush" }).catch(() => {});
    }
    const result = await chrome.runtime.sendMessage({ kind: "control", command, tabId: tab?.id, url: tab?.url });
    if (result.error) throw new Error(result.error);
    state = result.state;
    render();
  } catch (failure) {
    error.textContent = failure.message;
  }
}

for (const id of ["start", "pause", "resume", "stop", "reset"]) controls[id].onclick = () => command(id);
controls.export.onclick = () => {
  const blob = new Blob([JSON.stringify(state.scope ? { version: 2, origin: state.origin, actions: state.actions } : { version: 1, actions: state.actions }, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "intentos-recording.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "session" || !changes["intentos-recording"]?.newValue) return;
  state = changes["intentos-recording"].newValue;
  render();
});
command("status");


document.getElementById("grant").onclick=async()=>{
 try{
 error.textContent="";
 const scope=document.getElementById("urls").value.trim().split(/\s+/).map(value=>{
   const url=new URL(value);
   if(url.origin==="https://docs.google.com" && /^\/forms\/(?:u\/\d+\/)?d\/(?:e\/)?[\w-]{10,160}\/viewform\/?$/.test(url.pathname)
     && [...url.searchParams.keys()].every(key=>key==="usp") && !url.hash)return url.origin+url.pathname;
   return value;
 });
 const {origin}=new URL(scope[0]);
 if(!scope.every(url=>new URL(url).origin===origin))throw Error("Use one website at a time.");
 if(origin!=="http://127.0.0.1:3197" && (!origin.startsWith("https://")||!await chrome.permissions.request({origins:[origin+"/*"]})))throw Error("Website access declined.");
 const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
 const result=await chrome.runtime.sendMessage({kind:"control",command:"website",scope,tabId:tab.id,url:tab.url});
 if(result.error)throw Error(result.error);
 state=result.state;render();
 }catch(failure){error.textContent=failure instanceof Error?failure.message:"Check the authorized website URL and Chrome permission."}
};
document.getElementById("revoke").onclick=async()=>{
 const origins=(await chrome.permissions.getAll()).origins.filter(o=>o.startsWith("https://"));
 if(origins.length)await chrome.permissions.remove({origins});
 if(state?.scope)await command("reset");
 document.getElementById("urls").value="";
};
