const SUPABASE_URL = "https://earsrcqdgvrmhuakemfb.supabase.co";
const SUPABASE_KEY = "sb_publishable_QRnsMY2bca90BE6-xU3Dew_3UGj3Q2_";
let supabase = null;
const $ = (id) => document.getElementById(id);
const store = {
  get(key, fallback) { try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} }
};
let user = null, conversationId = null, messages = [], tasks = [], memories = [];
let ownerPanelOpen = false;
let cloudReady = false;
let aiEngine = null, aiLoading = false;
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
  $("account-status").textContent = user ? "Owner account connected. Private data syncs to this account." : ownerPanelOpen ? "Owner sign-in is optional. Close this panel to continue as a guest." : "Guest mode is active. Sign in only to access your private workspace.";
}
function persistMessages() {
  if (user && cloudReady) store.set(`ivana.owner.${user.id}.messages`, messages);
  else if (!user) store.set("ivana.guest.messages", messages);
}
function persistTasks() { if (user) store.set(`ivana.owner.${user.id}.tasks`, tasks); }
function resetToGuest() {
  user = null; cloudReady = false; conversationId = null;
  messages = store.get("ivana.guest.messages", []); tasks = []; memories = []; ownerPanelOpen = false;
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
  const list = messages.length ? messages : [{role:"assistant",content:"Hi! I'm IVANA. You can try me without creating an account. Enable on-device AI to generate replies; voice replies are optional."}];
  for (const item of list) {
    const el = document.createElement("div"); el.className = "message " + (item.role === "user" ? "user" : "assistant");
    const label = document.createElement("span"); label.className = "speaker"; label.textContent = item.role === "user" ? "YOU" : "IVANA";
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
  messages = data.messages || []; tasks = data.tasks || []; memories = data.memories || [];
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
  $("auth-mode").textContent = signup ? "Already have an account? Sign in" : "New to IVANA? Create account";
});
$("sign-out").addEventListener("click", async () => { if (supabase) await supabase.auth.signOut(); resetToGuest(); status("Signed out. You are now using guest mode."); });
document.querySelectorAll(".nav").forEach(button => button.addEventListener("click", () => {
  document.querySelectorAll(".nav").forEach(b => b.classList.toggle("active", b === button));
  document.querySelectorAll(".view").forEach(v => v.classList.add("hidden"));
  $(button.dataset.view + "-view").classList.remove("hidden");
  $("view-title").textContent = button.querySelector("span").textContent;
}));
loadReplyVoices();
if ("speechSynthesis" in window) speechSynthesis.addEventListener("voiceschanged", loadReplyVoices);
$("reply-rate").value = String(replyRate); $("reply-pitch").value = String(replyPitch);
$("reply-rate").addEventListener("input", e => { replyRate = Number(e.target.value); store.set("ivana.replyRate", replyRate); });
$("reply-pitch").addEventListener("input", e => { replyPitch = Number(e.target.value); store.set("ivana.replyPitch", replyPitch); });
$("reply-voice").addEventListener("change", e => { const voices = speechSynthesis.getVoices(); replyVoice = voices[Number(e.target.value)] || null; store.set("ivana.replyVoice", replyVoice ? `${replyVoice.name}|${replyVoice.lang}` : ""); });
$("speak-replies").addEventListener("change", e => { speakReplies = e.target.checked; if (!speakReplies && "speechSynthesis" in window) speechSynthesis.cancel(); });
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
$("chat-form").addEventListener("submit", async e => {
  e.preventDefault(); const content = $("message-input").value.trim(); if (!content) return;
  const item = {role:"user",content}; messages.push(item); persistMessages(); renderMessages(); $("message-input").value = "";
  if (user && cloudReady && conversationId) {
    try { await invoke({op:"message_create",conversation_id:conversationId,role:"user",content}); }
    catch (err) { status("Your message is on this device, but sync failed: " + err.message, true); }
  }
  if (!aiEngine) {
    $("ai-status").textContent = user && cloudReady ? "Your message is saved to your private account. Enable on-device AI above to generate a reply." : "Your message is only in this temporary guest session. Enable on-device AI above to generate a reply.";
    return;
  }
  const submit = $("chat-form").querySelector(".send-button"); submit.disabled = true;
  $("ai-status").textContent = "IVANA is thinking on this device…";
  try {
    const history = messages.filter(m => m && (m.role === "user" || m.role === "assistant") && typeof (m.content ?? m.text) === "string").slice(-12).map(m => ({role:m.role,content:m.content ?? m.text}));
    const result = await aiEngine.chat.completions.create({
      messages: [{role:"system",content:"You are IVANA, a helpful, careful personal assistant. Be clear, practical, respectful and concise. Do not claim to have performed actions you have not performed. If unsure, say so."}, ...history],
      temperature: 0.7,
      max_tokens: 512
    });
    const answer = result.choices?.[0]?.message?.content?.trim() || "I couldn't produce a response. Please try again.";
    messages.push({role:"assistant",content:answer}); persistMessages(); renderMessages();
    if (speakReplies && "speechSynthesis" in window) { speechSynthesis.cancel(); const utterance = new SpeechSynthesisUtterance(answer); utterance.lang = navigator.language || "en-US"; utterance.rate = replyRate; utterance.pitch = replyPitch; const voices = speechSynthesis.getVoices(); const voiceKey = store.get("ivana.replyVoice", ""); utterance.voice = voices.find(v => `${v.name}|${v.lang}` === voiceKey) || null; speechSynthesis.speak(utterance); }
    if (user && cloudReady && conversationId) {
      try { await invoke({op:"message_create",conversation_id:conversationId,role:"assistant",content:answer}); }
      catch (err) { status("Reply generated, but cloud sync failed: " + err.message, true); }
    }
    $("ai-status").textContent = "Reply generated locally on this device.";
  } catch (err) {
    $("ai-status").textContent = "The local AI could not answer: " + (err?.message || "Please try again.");
  } finally { submit.disabled = false; }
});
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
    status("IVANA could not load its account service. Check your internet connection, then reload. " + (err?.message || ""), true);
  }
})();
