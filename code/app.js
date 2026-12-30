const API = "https://vevin-ai.wanjalalevin11.workers.dev";
const SESSION_KEY = "vevin_session";
const $ = (id) => document.getElementById(id);

let session = readJson(localStorage, SESSION_KEY, {});
let conversations = readJson(localStorage, `vevin_code_chats:${session.email || ""}`, []);
let current = null;
let controller = null;
let attachedFiles = [];
let codingMode = "Agent";
let signingUp = false;

function readJson(storage, key, fallback) {
  try {
    return JSON.parse(storage.getItem(key)) || fallback;
  } catch {
    return fallback;
  }
}

function save() {
  try {
    localStorage.setItem(`vevin_code_chats:${session.email || ""}`, JSON.stringify(conversations));
  } catch {
    setStatus("Could not save chats on this device.", true);
  }
}

function setStatus(message, isError = false) {
  let status = $("status-message");
  if (!status) {
    status = document.createElement("p");
    status.id = "status-message";
    status.className = "message-content";
    status.setAttribute("role", "status");
    $("messages").append(status);
  }
  status.textContent = message;
  status.style.color = isError ? "#ff9c93" : "";
}

function updateAccount() {
  const signedIn = Boolean(session.token);
  $("account-name").textContent = session.email || "Sign in";
  $("account-plan").textContent = signedIn ? "Vevin account" : "Connect your account";
  $("avatar").textContent = session.email ? session.email[0].toUpperCase() : "V";
  $("top-signin").textContent = signedIn ? "Sign out" : "Sign in";
}

function openAuth() {
  $("auth-error").textContent = "";
  if (!$("auth-dialog").open) $("auth-dialog").showModal();
}

function setCurrent(conversation) {
  current = conversation;
  $("welcome").hidden = Boolean(current?.messages.length);
  render();
}

function renderHistory() {
  const history = $("history");
  history.replaceChildren();
  if (!conversations.length) {
    const empty = document.createElement("div");
    empty.className = "history-empty";
    empty.textContent = "Your recent conversations will show up here.";
    history.append(empty);
    return;
  }
  conversations.slice(0, 30).forEach((conversation) => {
    const button = document.createElement("button");
    button.className = `history-item${conversation === current ? " selected" : ""}`;
    button.textContent = conversation.title;
    button.title = conversation.title;
    button.onclick = () => setCurrent(conversation);
    history.append(button);
  });
}

function renderContext() {
  const container = $("context-files");
  container.replaceChildren();
  $("file-count").textContent = String(attachedFiles.length);
  $("context-badge").textContent = String(attachedFiles.length);
  $("context-mode").textContent = codingMode;
  if (!attachedFiles.length) {
    const empty = document.createElement("p");
    empty.className = "context-empty";
    empty.textContent = "Add files to give Vevin code context.";
    container.append(empty);
    return;
  }
  attachedFiles.forEach((file, index) => {
    const item = document.createElement("div");
    item.className = "context-file";
    const icon = document.createElement("span");
    icon.textContent = "</>";
    const name = document.createElement("span");
    name.textContent = file.name;
    name.title = file.name;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "×";
    remove.setAttribute("aria-label", `Remove ${file.name}`);
    remove.onclick = () => {
      attachedFiles.splice(index, 1);
      renderContext();
    };
    item.append(icon, name, remove);
    container.append(item);
  });
}

function findCode(text) {
  const match = text.match(/```(?:html|htm)?\s*\n([\s\S]*?)```/i);
  return match ? match[1] : null;
}

function render() {
  renderHistory();
  const messages = $("messages");
  messages.replaceChildren();
  $("welcome").hidden = Boolean(current?.messages.length);
  if (!current) return;

  current.messages.forEach((message, index) => {
    const row = document.createElement("article");
    row.className = `message ${message.role}`;
    if (message.role === "assistant") {
      const avatar = document.createElement("div");
      avatar.className = "message-avatar";
      avatar.textContent = "</>";
      row.append(avatar);
    }
    const body = document.createElement("div");
    body.className = "message-body";
    const content = document.createElement("div");
    content.className = "message-content";
    content.textContent = message.content || "";
    body.append(content);
    if (message.pending) {
      content.innerHTML = '<span class="typing">Working on it <i></i><i></i><i></i></span>';
    } else if (message.role === "assistant" && message.content) {
      const tools = document.createElement("div");
      tools.className = "message-tools";
      const copy = document.createElement("button");
      copy.textContent = "Copy response";
      copy.onclick = () => copyText(message.content);
      tools.append(copy);
      const code = findCode(message.content);
      if (code) {
        const preview = document.createElement("button");
        preview.className = "primary-tool";
        preview.textContent = "Preview HTML";
        preview.onclick = () => showPreview(code);
        tools.append(preview);
        const copyCode = document.createElement("button");
        copyCode.textContent = "Copy HTML";
        copyCode.onclick = () => copyText(code);
        tools.append(copyCode);
      }
      body.append(tools);
    }
    row.append(body);
    messages.append(row);
  });
  messages.scrollTop = messages.scrollHeight;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    setStatus("Copied to clipboard.");
  } catch {
    setStatus("Clipboard access is unavailable in this browser.", true);
  }
}

function showPreview(code) {
  $("preview-frame").srcdoc = code;
  $("preview-dialog").showModal();
}

function newConversation() {
  if (controller) return;
  setCurrent(null);
  $("prompt").value = "";
  $("prompt").focus();
}

function buildPrompt(input) {
  const modeInstructions = {
    Agent: "Act as a coding agent: inspect the supplied context, plan the change, implement or explain the code, and call out verification steps.",
    Review: "Act as a code reviewer: find concrete bugs, security issues, regressions, and missing tests. Do not make broad speculative changes.",
    Ask: "Act as a code expert: explain the supplied code clearly, answer the question, and include concise examples when useful.",
  };
  const files = attachedFiles.map((file) => `Attached file: ${file.name}\n\`\`\`\n${file.content.slice(0, 12000)}\n\`\`\``).join("\n\n");
  return `${modeInstructions[codingMode]}\n\n${input}${files ? `\n\n${files}` : ""}`;
}

async function submitPrompt(event) {
  event?.preventDefault();
  if (controller) {
    controller.abort();
    return;
  }
  const prompt = $("prompt").value.trim();
  if (!prompt) return;
  if (!session.token) {
    openAuth();
    return;
  }

  const content = buildPrompt(prompt);
  if (!current) {
    current = { id: crypto.randomUUID(), title: prompt.slice(0, 48), messages: [] };
    conversations.unshift(current);
  }
  current.messages.push({ role: "user", content });
  current.messages.push({ role: "assistant", content: "", pending: true });
  $("prompt").value = "";
  $("prompt").style.height = "";
  attachedFiles = [];
  $("file-chip").hidden = true;
  renderContext();
  render();
  save();

  controller = new AbortController();
  $("send-button").querySelector("span:first-child").textContent = "Stop";
  const assistantMessage = current.messages[current.messages.length - 1];
  const messages = current.messages
    .filter((message) => !message.pending)
    .slice(-20)
    .map((message) => ({ role: message.role, content: message.content.slice(0, 4000) }));
  while (messages.length > 1 && new TextEncoder().encode(JSON.stringify(messages)).length > 60000) messages.shift();

  let responseText = "";
  let error = "";
  try {
    const response = await fetch(API, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.token}`,
      },
      body: JSON.stringify({ messages, stream: true, agent: "code" }),
    });
    if (response.status === 401) {
      localStorage.removeItem(SESSION_KEY);
      session = {};
      updateAccount();
      openAuth();
    }
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || `Request failed (${response.status})`);
    }
    if (!response.body) throw new Error("This browser cannot stream the AI response.");

    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const lines = (buffer + value).split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) {
        if (!line.startsWith("data:") || line.includes("[DONE]")) continue;
        try {
          const data = JSON.parse(line.slice(5));
          responseText += data.choices?.[0]?.delta?.content || data.response || "";
        } catch {
          // Ignore incomplete or non-JSON SSE events.
        }
      }
      if (responseText) {
        assistantMessage.content = responseText;
        assistantMessage.pending = false;
        render();
      }
    }
    if (buffer.startsWith("data:") && !buffer.includes("[DONE]")) {
      try {
        const data = JSON.parse(buffer.slice(5));
        responseText += data.choices?.[0]?.delta?.content || data.response || "";
      } catch {
        // A trailing partial event is not a complete response.
      }
    }
    if (!responseText) error = "The reply was empty. Please try again.";
  } catch (exception) {
    if (exception.name !== "AbortError") {
      error = navigator.onLine ? exception.message : "You appear to be offline. Reconnect and try again.";
    }
  }

  controller = null;
  $("send-button").querySelector("span:first-child").textContent = "Send";
  assistantMessage.pending = false;
  assistantMessage.content = responseText || (error ? `Could not get a reply: ${error}` : "Stopped.");
  save();
  render();
}

async function authenticate(event) {
  event.preventDefault();
  $("auth-error").textContent = "";
  $("auth-submit").disabled = true;
  $("auth-submit").textContent = signingUp ? "Creating account…" : "Signing in…";
  try {
    const response = await fetch(`${API}${signingUp ? "/signup" : "/login"}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: $("email").value, password: $("password").value }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not sign in.");
    localStorage.setItem(SESSION_KEY, JSON.stringify(data));
    session = data;
    conversations = readJson(localStorage, `vevin_code_chats:${session.email || ""}`, []);
    $("auth-dialog").close();
    updateAccount();
    render();
  } catch (error) {
    $("auth-error").textContent = error.message || "Could not connect. Please try again.";
  } finally {
    $("auth-submit").disabled = false;
    $("auth-submit").textContent = signingUp ? "Create account" : "Sign in";
  }
}

$("composer").addEventListener("submit", submitPrompt);
$("prompt").addEventListener("input", (event) => {
  event.target.style.height = "";
  event.target.style.height = `${Math.min(event.target.scrollHeight, 150)}px`;
});
$("prompt").addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey && matchMedia("(pointer:fine)").matches) {
    event.preventDefault();
    $("composer").requestSubmit();
  }
});
$("new-chat").addEventListener("click", newConversation);
document.querySelectorAll(".starter-card").forEach((button) => {
  button.addEventListener("click", () => {
    $("prompt").value = button.dataset.prompt;
    $("prompt").focus();
    $("prompt").dispatchEvent(new Event("input"));
  });
});
$("attach-button").addEventListener("click", () => $("file-input").click());
$("add-context").addEventListener("click", () => $("file-input").click());
$("file-input").addEventListener("change", async (event) => {
  const files = [...event.target.files];
  event.target.value = "";
  if (!files.length) return;
  for (const file of files) {
    if (file.size > 200000) {
      setStatus(`${file.name} is too large. Attach files under 200 KB.`, true);
      continue;
    }
    if (!attachedFiles.some((item) => item.name === file.name)) {
      attachedFiles.push({ name: file.name, content: await file.text() });
    }
  }
  $("file-name").textContent = attachedFiles.length === 1 ? attachedFiles[0].name : `${attachedFiles.length} files`;
  $("file-chip").hidden = false;
  renderContext();
});
$("remove-file").addEventListener("click", () => {
  attachedFiles = [];
  $("file-chip").hidden = true;
  renderContext();
});
$("top-signin").addEventListener("click", () => {
  if (!session.token) {
    openAuth();
    return;
  }
  if (!confirm("Sign out of Vevin Code?")) return;
  localStorage.removeItem(SESSION_KEY);
  session = {};
  conversations = [];
  current = null;
  updateAccount();
  render();
});
$("account-button").addEventListener("click", () => {
  if (!session.token) openAuth();
  else $("top-signin").click();
});
$("auth-form").addEventListener("submit", authenticate);
$("auth-toggle").addEventListener("click", () => {
  signingUp = !signingUp;
  $("auth-title").textContent = signingUp ? "Create your account" : "Sign in to keep coding";
  $("auth-submit").textContent = signingUp ? "Create account" : "Sign in";
  $("auth-toggle").innerHTML = signingUp
    ? "Already have an account? <strong>Sign in</strong>"
    : "New to Vevin? <strong>Create an account</strong>";
});
$("auth-close").addEventListener("click", () => $("auth-dialog").close());
$("preview-close").addEventListener("click", () => $("preview-dialog").close());
$("preview-dialog").addEventListener("close", () => {
  $("preview-frame").srcdoc = "";
});
$("nav-chat").addEventListener("click", () => {
  $("nav-chat").classList.add("active");
  $("nav-preview").classList.remove("active");
  $("active-view").textContent = "Code";
  $("prompt").focus();
});
$("nav-preview").addEventListener("click", () => {
  $("nav-preview").classList.add("active");
  $("nav-chat").classList.remove("active");
  $("active-view").textContent = "Preview";
  const lastReply = [...(current?.messages || [])].reverse().find((message) => message.role === "assistant" && !message.pending);
  const code = lastReply ? findCode(lastReply.content) : null;
  if (code) showPreview(code);
  else setStatus("Ask Vevin to build an HTML page, then preview the reply.");
});
$("mobile-menu").addEventListener("click", () => $("sidebar").classList.toggle("open"));
$("mode-button").addEventListener("click", () => $("mode-dialog").showModal());
$("mode-close").addEventListener("click", () => $("mode-dialog").close());
document.querySelectorAll(".mode-option").forEach((option) => {
  option.addEventListener("click", () => {
    codingMode = option.dataset.mode;
    document.querySelectorAll(".mode-option").forEach((item) => {
      const selected = item === option;
      item.classList.toggle("active", selected);
      item.querySelector("b").textContent = selected ? "✓" : "";
    });
    $("mode-label").textContent = codingMode;
    $("mode-dialog").close();
    renderContext();
  });
});
$("context-toggle").addEventListener("click", () => $("context-panel").classList.toggle("closed"));
$("context-close").addEventListener("click", () => $("context-panel").classList.add("closed"));
$("repository-switcher").addEventListener("click", () => {
  $("context-toggle").click();
});
document.querySelector(".main").addEventListener("click", (event) => {
  if (event.target.closest(".mobile-menu")) return;
  $("sidebar").classList.remove("open");
});

updateAccount();
render();
renderContext();
