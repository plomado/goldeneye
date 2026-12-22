const field=document.querySelector("#alias"), button=document.querySelector("#permission");
const grants={origins:["https://chatgpt.com/*"]};
let enabled=false;
async function reflect(){
  enabled=await chrome.permissions.contains(grants);
  button.textContent=enabled?"Disable ChatGPT excerpts":"Allow ChatGPT excerpts";
}
chrome.storage.local.get("name").then(p=>field.value=p.name||"");
document.querySelector("#save").onclick=async()=>{
  await chrome.storage.local.set({name:field.value.trim()});
  document.querySelector("#notice").textContent="Profile name saved locally.";
};
button.onclick=async()=>{
  if(enabled) await chrome.permissions.remove(grants);
  else await chrome.permissions.request(grants);
  reflect();
};
reflect();
