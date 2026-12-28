const SUPABASE_URL = "https://earsrcqdgvrmhuakemfb.supabase.co";
const SUPABASE_KEY = "sb_publishable_QRnsMY2bca90BE6-xU3Dew_3UGj3Q2_";
let supabase = null;
const $ = (id) => document.getElementById(id);
const store = {
  get(key, fallback) { try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} }
};
let user = null, conversationId = null, messages = [], tasks = [], memories = [];
function cleanMessages(value) {
  if (!Array.isArray(value)) return [];
  return value.filter(item => item && (item.role === "user" || item.role === "assistant") && !item.pending && typeof (item.content ?? item.text) === "string" && String(item.content ?? item.text).trim().length > 0).slice(-100);
}
let ownerPanelOpen = false;
let cloudReady = false;
let aiEngine = null, aiLoading = false;
let selectedProvider = store.get("darko.provider", "auto");
let activeProvider = "none";
let speakReplies = false;
let replyVoice = null;
let replyRate = Number(store.get("ivana.replyRate", 1)) || 1;
let replyPitch = Number(store.get("ivana.replyPitch", 1)) || 1;
function loadReplyVoices() {
  const select = $("reply-voice"); if (!select || !("speechSynthesis" in window)) return;
  const voices = speechSynthesis.getVoices(); const saved = store.get("ivana.replyVoice", "");
  select.replaceChildren(); const automatic = document.createElement("option"); automatic.value = ""; automatic.textContent = "Device default voice"; select.append(automatic);
  voices.forEach((voice, index) => { const option = document.createElement("option"); option.value = String(index); option.textContent = `${voice.name} (${voice.lang})`; select.append(option); });
  const match = voices.findIndex(v => `${v.name}|${v.lang}` === saved); if (match >= 0) select.value = String(match);
  select.dataset.voiceKeys = JSON.stringify(voices.map(v => `${v.name}|${v.lang}`));
}
const AI_MODEL = "Qwen2.5-0.5B-Instruct-q4f16_1-MLC";

function status(message, error = false) {
  const el = $("account-status");
  if (el) { el.textContent = message; el.dataset.error = String(error); }
}
function renderAccount() {
  $("guest-panel").classList.add("hidden");
  $("account-form").classList.toggle("hidden", !!user || !ownerPanelOpen);
  $("account-signed-in").classList.toggle("hidden", !user);
  document.querySelectorAll(".owner-only").forEach(el => el.classList.toggle("hidden", !user || !cloudReady));
  $("account-email").textContent = user?.email || "";
  $("owner-access").textContent = user ? "Account" : "Sign In";
  $("account-status").textContent = user ? "Owner account connected. Private data syncs to this account." : ownerPanelOpen ? "Owner sign-in is optional. Close this panel to continue as a guest." : "Guest mode is active. Sign in only to access your private workspace.";
}
function persistMessages() {
  messages = cleanMessages(messages);
  if (user && cloudReady) store.set(`ivana.owner.${user.id}.messages`, messages);
  else if (!user) store.set("ivana.guest.messages", messages);
}
function persistTasks() { if (user) store.set(`ivana.owner.${user.id}.tasks`, tasks); }
function resetToGuest() {
  user = null; cloudReady = false; conversationId = null;
  messages = cleanMessages(store.get("ivana.guest.messages", [])); tasks = []; memories = []; ownerPanelOpen = false;
  $("memory-input").value = ""; renderAccount(); renderMessages(); renderTasks();
}
$("owner-access").addEventListener("click", () => { ownerPanelOpen = true; renderAccount(); });
$("owner-close").addEventListener("click", () => { ownerPanelOpen = false; renderAccount(); });
async function invoke(body) {
  const { data, error } = await supabase.functions.invoke("ivana-sync", { body });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}
function safeText(value) { return String(value ?? ""); }
function renderMessages() {
  const root = $("messages"); root.replaceChildren();
  const list = messages.length ? messages : [{role:"assistant",content:"Hi! I'm DARKO. You can try me without creating an account. Enable on-device AI to generate replies; voice replies are optional."}];
  for (const item of list) {
    const el = document.createElement("div"); el.className = "message " + (item.role === "user" ? "user" : "assistant");
    const label = document.createElement("span"); label.className = "speaker"; label.textContent = item.role === "user" ? "YOU" : "DARKO";
    const p = document.createElement("p"); p.textContent = safeText(item.content ?? item.text);
    el.append(label, p); root.append(el);
  }
  root.scrollTop = root.scrollHeight;
}
function renderTasks() {
  const root = $("task-list"); root.replaceChildren();
  tasks.forEach((task, index) => {
    const li = document.createElement("li"), check = document.createElement("input");
    check.type = "checkbox"; check.checked = task.status === "done" || task.done === true;
    check.addEventListener("change", async () => {
      task.status = check.checked ? "done" : "open"; task.done = check.checked; persistTasks(); renderTasks();
      if (user && task.id) try { await invoke({op:"task_update",id:task.id,status:task.status}); } catch (e) { status("Task sync failed: " + e.message, true); }
    });
    const span = document.createElement("span"); span.textContent = task.title ?? task.text ?? ""; if (check.checked) span.className = "done";
    const remove = document.createElement("button"); remove.className = "quiet-button"; remove.textContent = "Remove";
    remove.addEventListener("click", async () => {
      tasks.splice(index, 1); persistTasks(); renderTasks();
      if (user && task.id) try { await invoke({op:"task_delete",id:task.id}); } catch (e) { status("Task delete failed: " + e.message, true); }
    });
    li.append(check, span, remove); root.append(li);
  });
}
async function loadCloud() {
  cloudReady = false; conversationId = null; messages = []; tasks = []; memories = [];
  renderAccount(); renderMessages(); renderTasks();
  const data = await invoke({op:"bootstrap"});
  messages = cleanMessages(data.messages || []); tasks = data.tasks || []; memories = data.memories || [];
  const conversations = data.conversations || [];
  if (conversations.length) conversationId = conversations[0].id;
  else conversationId = (await invoke({op:"conversation_create",title:"My first conversation"})).conversation.id;
  persistMessages(); persistTasks();
  $("memory-input").value = memories[0]?.content || "";
  cloudReady = true; renderAccount(); renderMessages(); renderTasks();
}
async function refreshSession() {
  const { data } = await supabase.auth.getSession();
  user = data.session?.user || null; renderAccount();
  if (user) {
    try { await loadCloud(); status("Connected and synced."); }
    catch (e) { status("Signed in, but cloud sync needs attention: " + e.message, true); }
  } else { resetToGuest(); }
}
$("account-form").addEventListener("submit", async e => {
  e.preventDefault();
  if (!supabase) { status("Account service is still loading. Please try again in a moment.", true); return; }
  const email = $("auth-email").value.trim(), password = $("auth-password").value;
  const action = $("auth-action").value; $("auth-submit").disabled = true;
  try {
    if (action === "signup") {
      const { data, error } = await supabase.auth.signUp({email,password});
      if (error) throw error;
      if (!data.session) status("Account created. Check your email to confirm, then sign in.");
      else { user = data.user; renderAccount(); await loadCloud(); }
    } else {
      const { data, error } = await supabase.auth.signInWithPassword({email,password});
      if (error) throw error;
      user = data.user; renderAccount(); await loadCloud(); status("Signed in and synced.");
    }
  } catch (err) { status(err.message || "Authentication failed.", true); }
  finally { $("auth-submit").disabled = false; }
});
$("auth-mode").addEventListener("click", () => {
  const signup = $("auth-action").value !== "signup";
  $("auth-action").value = signup ? "signup" : "signin";
  $("auth-submit").textContent = signup ? "Create account" : "Sign in";
  $("auth-mode").textContent = signup ? "Already have an account? Sign in" : "New to DARKO? Create account";
});
$("sign-out").addEventListener("click", async () => { if (supabase) await supabase.auth.signOut(); resetToGuest(); status("Signed out. You are now using guest mode."); });
document.querySelectorAll(".nav").forEach(button => button.addEventListener("click", () => {
  document.querySelectorAll(".nav").forEach(b => b.classList.toggle("active", b === button));
  document.querySelectorAll(".view").forEach(v => v.classList.add("hidden"));
  $(button.dataset.view + "-view").classList.remove("hidden");
  $("view-title").textContent = button.querySelector("span")?.textContent?.trim() || button.textContent.trim();
}));
loadReplyVoices();
if ("speechSynthesis" in window) speechSynthesis.addEventListener("voiceschanged", loadReplyVoices);
$("reply-rate").value = String(replyRate); $("reply-pitch").value = String(replyPitch);
$("reply-rate").addEventListener("input", e => { replyRate = Number(e.target.value); store.set("ivana.replyRate", replyRate); });
$("reply-pitch").addEventListener("input", e => { replyPitch = Number(e.target.value); store.set("ivana.replyPitch", replyPitch); });
$("reply-voice").addEventListener("change", e => { const voices = speechSynthesis.getVoices(); replyVoice = voices[Number(e.target.value)] || null; store.set("ivana.replyVoice", replyVoice ? `${replyVoice.name}|${replyVoice.lang}` : ""); });
$("speak-replies").addEventListener("change", e => { speakReplies = e.target.checked; if (!speakReplies && "speechSynthesis" in window) speechSynthesis.cancel(); });
$("ai-provider").value = selectedProvider;
$("ai-provider").addEventListener("change", e => { selectedProvider=e.target.value; store.set("darko.provider",selectedProvider); $("provider-status").textContent=selectedProvider==="auto"?"Auto mode chooses an available configured engine based on the question.":"Selected engine: "+selectedProvider+". Cloud engines require owner sign-in and server configuration."; });
$("check-provider-status").addEventListener("click", async () => {
 const button=$("check-provider-status"), panel=$("provider-health");
 if(!supabase){panel.textContent="Account service is still loading.";return;}
 if(!user){panel.textContent="Sign in to the owner account to check cloud engine configuration. Guest mode remains available for on-device AI.";return;}
 button.disabled=true;panel.textContent="Checking secure server configuration…";
 try{
  const {data,error}=await supabase.functions.invoke("darko-chat",{body:{action:"status"}});
  if(error)throw error;if(data?.error)throw new Error(data.error);
  const labels={openai:"OpenAI",claude:"Claude",gemini:"Gemini",deepseek:"DeepSeek"};
  panel.replaceChildren();
  Object.entries(labels).forEach(([key,label])=>{
   const line=document.createElement("p");line.className="provider-health-row";
   const name=document.createElement("strong");name.textContent=label;
   const state=document.createElement("span");state.textContent=data.providers?.[key]?"Configured — not live-tested":"Not configured";
   state.dataset.state=data.providers?.[key]?"ready":"missing";line.append(name,state);panel.append(line);
  });
  const note=document.createElement("p");note.className="provider-health-note";note.textContent="This checks whether a server credential is present. It does not send a test prompt or confirm the provider is responding.";panel.append(note);
 }catch(err){panel.textContent="Could not check engine configuration: "+(err.message||"Please try again.");}
 finally{button.disabled=false;}
});
$("enable-ai").addEventListener("click", async () => {
  if (aiEngine || aiLoading) return;
  if (!navigator.gpu) {
    $("ai-status").textContent = "This browser or device does not support WebGPU, which this local AI model needs.";
    return;
  }
  aiLoading = true; $("enable-ai").disabled = true;
  $("ai-status").textContent = "Preparing the on-device AI. The first download is large and may use significant data and device memory.";
  try {
    const webllm = await import("https://esm.run/@mlc-ai/web-llm");
    aiEngine = await webllm.CreateMLCEngine(AI_MODEL, {
      initProgressCallback: progress => {
        const percent = Number.isFinite(progress?.progress) ? Math.round(progress.progress * 100) : null;
        $("ai-status").textContent = percent === null ? (progress?.text || "Downloading and preparing the AI model…") : "Preparing local AI: " + percent + "%";
      }
    });
    $("ai-status").textContent = "On-device AI is ready. Your messages are processed on this device.";
    $("enable-ai").textContent = "AI ready";
  } catch (err) {
    aiEngine = null;
    $("ai-status").textContent = "Could not start local AI: " + (err?.message || "This device may not have enough supported memory or graphics capability.");
    $("enable-ai").disabled = false;
  } finally { aiLoading = false; }
});

let generationActive=false,stopRequested=false;
function inlineMarkdown(parent,value){
 const t=String(value??""),re=/(\*\*[^*]+\*\*|__[^_]+__|\*[^*\n]+\*|_[^_\n]+_|\x60[^\x60]+\x60)/g;let pos=0,m;
 while((m=re.exec(t))){if(m.index>pos)parent.append(document.createTextNode(t.slice(pos,m.index)));const x=m[0],strong=x.startsWith("**")||x.startsWith("__"),code=x.charCodeAt(0)===96,n=document.createElement(strong?"strong":code?"code":"em");n.textContent=x.slice(strong||code?2:1,strong||code?-2:-1);parent.append(n);pos=m.index+x.length;}
 if(pos<t.length)parent.append(document.createTextNode(t.slice(pos)));
}
function renderMarkdown(parent,value){
 const lines=String(value??"").replace(/\r\n?/g,"\n").split("\n");let para=[],list=null,code=[],inside=false;
 const fp=()=>{if(para.length){const p=document.createElement("p");inlineMarkdown(p,para.join(" "));parent.append(p);para=[];}},fl=()=>{if(list){parent.append(list);list=null;}};
 for(const line of lines){if(line.trim().startsWith(String.fromCharCode(96).repeat(3))){fp();fl();if(inside){const pre=document.createElement("pre"),c=document.createElement("code");c.textContent=code.join("\n");pre.append(c);parent.append(pre);code=[];inside=false;}else inside=true;continue;}
 if(inside){code.push(line);continue;}const h=line.match(/^(#{1,3})\s+(.+)$/),b=line.match(/^\s*[-*]\s+(.+)$/),n=line.match(/^\s*\d+[.)]\s+(.+)$/);
 if(h){fp();fl();const e=document.createElement("h"+h[1].length);inlineMarkdown(e,h[2]);parent.append(e);}else if(b||n){fp();const tag=b?"ul":"ol";if(!list||list.tagName.toLowerCase()!==tag){fl();list=document.createElement(tag);}const li=document.createElement("li");inlineMarkdown(li,(b||n)[1]);list.append(li);}else if(!line.trim()){fp();fl();}else{fl();para.push(line.trim());}}
 if(inside){const pre=document.createElement("pre"),c=document.createElement("code");c.textContent=code.join("\n");pre.append(c);parent.append(pre);}fp();fl();
}
function renderMessages(){
 const root=$("messages");root.replaceChildren();const list=messages;const welcome=document.querySelector(".welcome");if(welcome)welcome.classList.toggle("hidden",messages.length>0);root.classList.toggle("has-messages",messages.length>0);const workspace=$("workspace");if(workspace)workspace.classList.toggle("has-canvas",!$("live-canvas").classList.contains("hidden"));const chatView=$("chat-view");if(chatView)chatView.classList.toggle("chat-empty",messages.length===0);
 list.forEach((item,i)=>{const el=document.createElement("article");el.className="message "+(item.role==="user"?"user":"assistant");const label=document.createElement("span");label.className="speaker";label.textContent=item.role==="user"?"YOU":"DARKO";const body=document.createElement("div");body.className="message-content";renderMarkdown(body,item.content??item.text);el.append(label,body);
 if(item.role==="assistant"&&messages.length&&!item.pending){const actions=document.createElement("div");actions.className="message-actions";const copy=document.createElement("button");copy.type="button";copy.className="quiet-button";copy.textContent="Copy";copy.addEventListener("click",async()=>{try{await navigator.clipboard.writeText(String(item.content??item.text??""));status("Reply copied.");}catch{status("Copy isn't available in this browser.",true);}});actions.append(copy);
 if(i===messages.length-1&&!generationActive){const again=document.createElement("button");again.type="button";again.className="quiet-button";again.textContent="Regenerate";again.addEventListener("click",regenerateLast);actions.append(again);}el.append(actions);}root.append(el);});root.scrollTop=root.scrollHeight;
}
function setGenerating(v){generationActive=v;$("chat-form").querySelector(".send-button").disabled=v;$("stop-generation").classList.toggle("hidden",!v);}
function ensureCanvasResponse(){
 const body=$("canvas-body");let node=$("canvas-live-response");
 if(!node){node=document.createElement("div");node.id="canvas-live-response";node.className="canvas-live-response";node.contentEditable="false";const heading=document.createElement("strong");heading.textContent="DARKO's response";node.append(heading);const content=document.createElement("div");content.id="canvas-live-content";node.append(content);body.append(node);}
 return $("canvas-live-content");
}
function appendCanvasFollowup(text){
 const body=$("canvas-body"),section=document.createElement("div");section.className="canvas-followup";const label=document.createElement("strong");label.textContent="Follow-up";const content=document.createElement("p");content.textContent=text;section.append(label,content);const response=$("canvas-live-response");if(response)body.insertBefore(section,response);else body.append(section);
}
function speakAnswer(answer){if(!speakReplies||!("speechSynthesis"in window))return;speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(answer);u.lang=navigator.language||"en-US";u.rate=replyRate;u.pitch=replyPitch;const vs=speechSynthesis.getVoices(),key=store.get("ivana.replyVoice","");u.voice=vs.find(v=>v.name+"|"+v.lang===key)||null;speechSynthesis.speak(u);}
async function requestCloudReply(history, provider){
 if(!supabase) throw new Error("The cloud service is still loading.");
 if(!user) throw new Error("Sign in to use cloud AI engines. Guest chats can still use on-device AI.");
 const {data,error}=await supabase.functions.invoke("darko-chat",{body:{provider,messages:history}});
 if(error) throw error;
 if(data?.error) throw new Error(data.error);
 return data;
}
async function generateReply(){
 const history=messages.filter(m=>!m.pending&&(m.role==="user"||m.role==="assistant")&&typeof(m.content??m.text)==="string").slice(-12).map(m=>({role:m.role,content:m.content??m.text}));
 setGenerating(true);stopRequested=false;
 const assistant={role:"assistant",content:"",pending:true};messages.push(assistant);renderMessages();
 try{
  let answer="",providerLabel="";
  if(selectedProvider==="local"){
   if(!aiEngine) throw new Error("On-device AI is not ready. Tap Enable on-device AI first.");
   const stream=await aiEngine.chat.completions.create({messages:[{role:"system",content:"You are DARKO, a helpful, careful personal assistant. Be clear, practical, respectful and concise."},...history],temperature:0.7,max_tokens:700,stream:true});
   for await(const chunk of stream){if(stopRequested)break;answer+=chunk.choices?.[0]?.delta?.content||"";assistant.content=answer;renderMessages();}
   providerLabel="On-device";
  }else{
   if(!user && !aiEngine) throw new Error("Cloud AI needs an owner sign-in. Guests can use on-device AI after enabling it.");
   try{
    const result=await requestCloudReply(history,selectedProvider);
    answer=String(result.reply||"");providerLabel=result.providerLabel||result.provider||"Cloud AI";
   }catch(cloudError){
    if(selectedProvider==="auto"&&aiEngine){const stream=await aiEngine.chat.completions.create({messages:[{role:"system",content:"You are DARKO, a helpful, careful personal assistant."},...history],temperature:0.7,max_tokens:700,stream:true});for await(const chunk of stream){if(stopRequested)break;answer+=chunk.choices?.[0]?.delta?.content||"";assistant.content=answer;renderMessages();}providerLabel="On-device fallback";}
    else throw cloudError;
   }
  }
  if(stopRequested){assistant.content=answer?answer+"\n\n[Generation stopped]":"Generation stopped.";$("ai-status").textContent="Generation stopped.";}
  else if(!answer.trim()){assistant.content="No response was returned. Please try again.";$("ai-status").textContent="No response was returned.";}
  else{$("ai-status").textContent="Answered by "+providerLabel+".";speakAnswer(answer);}
  activeProvider=providerLabel;$("provider-status").textContent="Last response: "+(providerLabel||"not available")+". Preference: "+selectedProvider+".";
  delete assistant.pending;persistMessages();renderMessages();
  if(user&&cloudReady&&conversationId&&answer.trim()){try{await invoke({op:"message_create",conversation_id:conversationId,role:"assistant",content:assistant.content});}catch(err){status("Reply generated, but cloud sync failed: "+err.message,true);}}
 }catch(err){
  messages.pop();persistMessages();renderMessages();$("ai-status").textContent=err?.message||"The AI request could not be completed.";
 }finally{setGenerating(false);}
}
async function regenerateLast(){if(generationActive)return;if(!messages.some(m=>m.role==="user")){$("ai-status").textContent="There isn't a message to regenerate yet.";return;}while(messages.length&&messages[messages.length-1].role==="assistant")messages.pop();persistMessages();renderMessages();await generateReply();}
$("stop-generation").addEventListener("click",()=>{stopRequested=true;try{aiEngine?.interruptGenerate?.();}catch{}$("ai-status").textContent="Stopping generation…";});
$("export-chat").addEventListener("click",()=>{const data=messages.map(m=>(m.role==="user"?"You":"DARKO")+":\n"+String(m.content??m.text??"")).join("\n\n");const blob=new Blob([data],{type:"text/plain;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="ivana-conversation.txt";a.click();URL.revokeObjectURL(url);});

function openLiveCanvas(prompt){
 const text=String(prompt||"").trim(), lower=text.toLowerCase();
 const wantsCanvas=/\b(write|draft|create|make|build|design|plan|organize|summari[sz]e|checklist|roadmap|tracker|dashboard|diagram|outline|template|proposal|report|schedule|compare)\b/.test(lower);
 if(!wantsCanvas&&!$("live-canvas").dataset.active)return;
 const panel=$("live-canvas"),body=$("canvas-body");
 if(!panel.dataset.active){
  panel.dataset.active="true";panel.classList.remove("hidden");
  const kind=/checklist|steps|tasks/.test(lower)?"Checklist":/plan|roadmap|schedule/.test(lower)?"Plan":/diagram|flow/.test(lower)?"Visual breakdown":/dashboard|tracker/.test(lower)?"Working tracker":/report|proposal/.test(lower)?"Document":"Live document";
  $("canvas-title").textContent=kind;
  $("canvas-description").textContent="A working space alongside your chat. Edit this draft directly; your changes stay in this browser.";
  body.textContent=kind+"\n\nYour request\n"+text+"\n\nWorking notes\nAdd, edit, and arrange your content here as you work with DARKO.";
  $("canvas-status").textContent="Editable draft · stored in this session";
 }else if(text){
  const note="\n\nFollow-up\n"+text;
  if(!body.textContent.includes(note.trim()))body.textContent+=note;
  $("canvas-status").textContent="Updated with your latest direction";
 }
 panel.classList.remove("hidden");
 const workspace=$("workspace");workspace.classList.add("has-canvas");
}
$("canvas-close").addEventListener("click",()=>{$("live-canvas").classList.add("hidden");delete $("live-canvas").dataset.active;$("workspace").classList.remove("has-canvas");});
$("canvas-export").addEventListener("click",()=>{
 const blob=new Blob([$("canvas-body").innerText],{type:"text/plain;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");
 a.href=url;a.download="ivana-workspace.txt";a.click();URL.revokeObjectURL(url);
});
$("chat-form").addEventListener("submit",async e=>{e.preventDefault();if(generationActive)return;const content=$("message-input").value.trim();if(!content)return;messages.push({role:"user",content});openLiveCanvas(content);persistMessages();renderMessages();$("message-input").value="";$("ai-status").textContent="Message received. Preparing a reply…";
 if(user&&cloudReady&&conversationId){try{await invoke({op:"message_create",conversation_id:conversationId,role:"user",content});}catch(err){status("Your message is on this device, but sync failed: "+err.message,true);}}await generateReply();});
$("task-form").addEventListener("submit", async e => {
  e.preventDefault(); if (!user || !cloudReady) { status("Sign in to use private tasks.", true); return; } const title = $("task-input").value.trim(); if (!title) return;
  let task = {title,status:"open",done:false};
  if (user && cloudReady) try { const result = await invoke({op:"task_create",title}); task = result.task; } catch (err) { status("Task saved locally; cloud sync failed: " + err.message, true); }
  tasks.push(task); persistTasks(); $("task-input").value = ""; renderTasks();
});
$("save-memory").addEventListener("click", async () => {
  const content = $("memory-input").value.trim();
  if (!user || !cloudReady) { $("memory-status").textContent = "Sign in to use private notes."; return; }
  if (!content) { $("memory-status").textContent = "Write a note before saving."; return; }
  if (user && cloudReady) {
    try { await invoke({op:"memory_clear"}); const result = await invoke({op:"memory_save",content}); memories = [result.memory]; $("memory-status").textContent = "Saved securely to your account."; }
    catch (err) { $("memory-status").textContent = "Cloud save failed: " + err.message; }
  }
});
$("clear-memory").addEventListener("click", async () => {
  if (!user || !cloudReady) { $("memory-status").textContent = "Sign in to manage private notes."; return; }
  $("memory-input").value = "";
  if (user && cloudReady) try { await invoke({op:"memory_clear"}); memories=[]; } catch (err) { $("memory-status").textContent = "Could not clear cloud note: " + err.message; return; }
  $("memory-status").textContent = "Note cleared.";
});
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
$("voice-button").addEventListener("click", () => {
  if (!Recognition) { $("memory-status").textContent = "Voice input isn't supported in this browser."; return; }
  const rec = new Recognition(); rec.lang = navigator.language || "en-US"; rec.interimResults = false;
  rec.onresult = e => { $("message-input").value = e.results[0][0].transcript; };
  rec.onerror = () => { $("memory-status").textContent = "Voice input couldn't start. Check microphone permission."; }; rec.start();
});
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
renderMessages(); renderTasks(); renderAccount();
(async function initializeSupabase() {
  try {
    const module = await import("https://esm.sh/@supabase/supabase-js@2.57.4");
    supabase = module.createClient(SUPABASE_URL, SUPABASE_KEY);
    supabase.auth.onAuthStateChange((_event, session) => { if (session?.user) { user = session.user; renderAccount(); } else if (user) { resetToGuest(); } });
    await refreshSession();
  } catch (err) {
    status("DARKO could not load its account service. Check your internet connection, then reload. " + (err?.message || ""), true);
  }
})();
