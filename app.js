const STORAGE_KEY = "vortex-preview-v1";

const savedState = (() => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
})();

let chats = Array.isArray(savedState.chats) ? savedState.chats : [];
let projects = Array.isArray(savedState.projects)
  ? savedState.projects
  : [
      { name: "Личный сайт", description: "Моё портфолио и цифровое пространство", tag: "РАЗРАБОТКА" },
      { name: "Новая идея", description: "Место для планов, заметок и вдохновения", tag: "ИДЕИ" },
    ];
let currentChatId = null;
let toastTimer;

const views = {
  ai: document.getElementById("view-ai"),
  projects: document.getElementById("view-projects"),
  codex: document.getElementById("view-codex"),
};

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ chats, projects }));
  } catch {
    showToast("Не удалось сохранить данные в браузере.");
  }
}

function showToast(message) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 3000);
}

function navigate(view) {
  Object.entries(views).forEach(([name, element]) => {
    element.classList.toggle("hidden", name !== view);
  });
  document.querySelectorAll(".nav-item").forEach((item) => {
    item.classList.toggle("active", item.dataset.view === view);
  });
  const current = document.getElementById("breadcrumb-current");
  const main = document.getElementById("breadcrumb-main");
  const labels = { ai: ["AI", currentChatId ? getChat(currentChatId)?.title || "Новый чат" : "Новый чат"], projects: ["Проекты", "Все проекты"], codex: ["Кодекс", "Вход"] };
  [main.textContent, current.textContent] = labels[view];
  if (view === "ai") document.getElementById("message-input").focus({ preventScroll: true });
}

function getChat(id) {
  return chats.find((chat) => chat.id === id);
}

function renderChatList() {
  const list = document.getElementById("chat-list");
  list.replaceChildren();
  chats.slice().reverse().slice(0, 12).forEach((chat) => {
    const button = document.createElement("button");
    button.className = `chat-row${chat.id === currentChatId ? " selected" : ""}`;
    button.textContent = chat.title;
    button.title = chat.title;
    button.addEventListener("click", () => openChat(chat.id));
    list.append(button);
  });
}

function createProjectCard(project, index) {
  const card = document.createElement("article");
  card.className = `project-card ${index % 2 ? "project-cyan" : "project-violet"}`;
  const top = document.createElement("div");
  top.className = "project-card-top";
  const symbol = document.createElement("span");
  symbol.className = "project-symbol";
  symbol.textContent = index % 2 ? "✧" : "◈";
  const more = document.createElement("button");
  more.className = "more-button";
  more.type = "button";
  more.textContent = "···";
  more.setAttribute("aria-label", "Дополнительные действия");
  top.append(symbol, more);

  const content = document.createElement("div");
  content.className = "project-card-content";
  const tag = document.createElement("span");
  tag.className = "project-tag";
  tag.textContent = project.tag;
  const title = document.createElement("h2");
  title.textContent = project.name;
  const description = document.createElement("p");
  description.textContent = project.description;
  content.append(tag, title, description);

  const bottom = document.createElement("div");
  bottom.className = "project-card-bottom";
  const updated = document.createElement("span");
  updated.textContent = index < 2 ? `Обновлён ${index === 0 ? "сегодня" : "вчера"}` : "Обновлён только что";
  const open = document.createElement("span");
  open.className = "project-open";
  open.textContent = "↗";
  bottom.append(updated, open);
  card.append(top, content, bottom);
  return card;
}

function renderProjects() {
  const grid = document.getElementById("project-grid");
  grid.replaceChildren(...projects.map(createProjectCard));
  const createCard = document.createElement("button");
  createCard.className = "new-project-card";
  createCard.id = "new-project-card";
  createCard.innerHTML = "<span>＋</span><strong>Создать проект</strong><small>Начни с чистого листа</small>";
  createCard.addEventListener("click", openProjectDialog);
  grid.append(createCard);
  const count = projects.length;
  document.getElementById("project-count").textContent = `${count} ${count === 1 ? "проект" : count < 5 ? "проекта" : "проектов"}`;
  document.querySelector('.nav-item[data-view="projects"] .nav-count').textContent = count;
}

function newChat() {
  const chat = { id: crypto.randomUUID(), title: "Новый чат", messages: [] };
  chats.push(chat);
  currentChatId = chat.id;
  persist();
  renderChatList();
  document.getElementById("welcome-screen").classList.remove("hidden");
  document.getElementById("conversation").classList.add("hidden");
  document.getElementById("conversation").replaceChildren();
  navigate("ai");
}

function openChat(id) {
  const chat = getChat(id);
  if (!chat) return;
  currentChatId = id;
  renderChatList();
  const welcome = document.getElementById("welcome-screen");
  const conversation = document.getElementById("conversation");
  welcome.classList.toggle("hidden", chat.messages.length > 0);
  conversation.classList.toggle("hidden", chat.messages.length === 0);
  conversation.replaceChildren();
  chat.messages.forEach((message) => appendMessage(message.role, message.content));
  navigate("ai");
}

function appendMessage(role, content) {
  const row = document.createElement("div");
  row.className = `message ${role}`;
  const avatar = document.createElement("div");
  avatar.className = "message-avatar";
  avatar.textContent = role === "assistant" ? "✳" : "Я";
  const body = document.createElement("div");
  body.className = "message-body";
  if (role === "assistant") {
    const label = document.createElement("div");
    label.className = "message-label";
    label.textContent = "VORTEX AI";
    const answer = document.createElement("div");
    answer.className = "demo-answer";
    answer.textContent = content;
    body.append(label, answer);
  } else {
    body.textContent = content;
  }
  row.append(avatar, body);
  document.getElementById("conversation").append(row);
}

async function submitMessage(value) {
  const text = value.trim();
  if (!text) return;
  if (!currentChatId || !getChat(currentChatId)) {
    const chat = { id: crypto.randomUUID(), title: text.slice(0, 32), messages: [] };
    chats.push(chat);
    currentChatId = chat.id;
  }
  const chat = getChat(currentChatId);
  if (chat.messages.length === 0 && chat.title === "Новый чат") chat.title = text.slice(0, 32);
  chat.messages.push({ role: "user", content: text });
  persist();
  renderChatList();
  document.getElementById("welcome-screen").classList.add("hidden");
  const conversation = document.getElementById("conversation");
  conversation.classList.remove("hidden");
  conversation.replaceChildren();
  chat.messages.forEach((message) => appendMessage(message.role, message.content));
  const thinking = document.createElement("div");
  thinking.className = "message assistant";
  thinking.innerHTML = '<div class="message-avatar">✳</div><div class="message-body thinking">VORTEX анализирует запрос…</div>';
  conversation.append(thinking);
  conversation.scrollTop = conversation.scrollHeight;
  document.getElementById("message-input").value = "";
  document.getElementById("message-input").style.height = "auto";
  navigate("ai");

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: chat.messages.slice(-20) }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || `Ошибка сервера (${response.status}).`);
    if (typeof result.reply !== "string" || !result.reply.trim()) throw new Error("Сервер вернул пустой ответ.");

    chat.messages.push({ role: "assistant", content: result.reply });
    persist();
    renderChatList();
    if (currentChatId === chat.id) {
      conversation.replaceChildren();
      chat.messages.forEach((message) => appendMessage(message.role, message.content));
      conversation.scrollTop = conversation.scrollHeight;
    }
  } catch (error) {
    thinking.remove();
    showToast(error instanceof Error ? error.message : "Не удалось получить ответ от AI.");
  }
}

document.querySelectorAll(".nav-item").forEach((item) => {
  item.addEventListener("click", () => navigate(item.dataset.view));
});
document.getElementById("add-chat-small").addEventListener("click", newChat);
document.getElementById("composer-form").addEventListener("submit", (event) => {
  event.preventDefault();
  void submitMessage(document.getElementById("message-input").value);
});
document.getElementById("message-input").addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    document.getElementById("composer-form").requestSubmit();
  }
});
document.getElementById("message-input").addEventListener("input", (event) => {
  event.currentTarget.style.height = "auto";
  event.currentTarget.style.height = `${Math.min(event.currentTarget.scrollHeight, 140)}px`;
});
document.querySelectorAll(".prompt-card").forEach((button) => {
  button.addEventListener("click", () => {
    const prompt = button.dataset.prompt;
    if (!currentChatId) newChat();
    document.getElementById("message-input").value = prompt;
    document.getElementById("message-input").focus();
  });
});

const projectDialog = document.getElementById("project-dialog");
function openProjectDialog() {
  document.getElementById("project-form").reset();
  projectDialog.showModal();
}
document.getElementById("create-project").addEventListener("click", openProjectDialog);
document.getElementById("new-project-card").addEventListener("click", openProjectDialog);
document.getElementById("project-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = document.getElementById("project-name").value.trim();
  if (!name) return;
  const description = document.getElementById("project-description").value.trim() || "Новый проект";
  projects.push({ name, description, tag: "НОВЫЙ ПРОЕКТ" });
  persist();
  renderProjects();
  projectDialog.close();
  showToast(`Проект «${name}» создан в этом браузере.`);
});

document.getElementById("toggle-password").addEventListener("click", () => {
  const input = document.getElementById("password");
  input.type = input.type === "password" ? "text" : "password";
});
document.getElementById("login-form").addEventListener("submit", (event) => {
  event.preventDefault();
  showToast("Защищённый вход пока не подключён. Пароль не отправлен и не сохранён.");
});
document.getElementById("google-login").addEventListener("click", () => {
  showToast("Вход через Google станет доступен после настройки OAuth.");
});
document.getElementById("attach-button").addEventListener("click", () => {
  showToast("Загрузка файлов пока недоступна в Preview.");
});
document.getElementById("help-button").addEventListener("click", () => {
  showToast("Чтобы подключить AI, нажми на статус подключения вверху и добавь OpenAI API-ключ.");
});
document.querySelector(".workspace-switcher").addEventListener("click", () => showToast("Сейчас открыто личное пространство."));
document.querySelector(".mode-button").addEventListener("click", () => showToast("Сейчас используется модель, указанная в настройке сервера."));

const apiDialog = document.getElementById("api-dialog");
const apiKeyInput = document.getElementById("api-key");

async function refreshApiStatus() {
  const label = document.getElementById("api-status-label");
  const indicator = document.querySelector("#connect-api > span:first-child");
  try {
    const response = await fetch("/api/status");
    if (!response.ok) throw new Error(`Статус недоступен (${response.status}).`);
    const status = await response.json();
    label.textContent = status.configured ? `OPENAI · ${status.model}` : "AI НЕ ПОДКЛЮЧЁН";
    indicator.classList.toggle("connected", status.configured);
  } catch {
    label.textContent = "СЕРВЕР AI НЕДОСТУПЕН";
    indicator.classList.remove("connected");
  }
}

document.getElementById("connect-api").addEventListener("click", () => {
  apiKeyInput.value = "";
  apiDialog.showModal();
});
document.getElementById("api-dialog-close").addEventListener("click", () => apiDialog.close());
document.getElementById("api-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const apiKey = apiKeyInput.value.trim();
  if (!apiKey) return;
  try {
    const response = await fetch("/api/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Не удалось подключить ключ.");
    apiKeyInput.value = "";
    apiDialog.close();
    await refreshApiStatus();
    showToast("Ключ добавлен в память сервера. Можно отправить сообщение.");
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Не удалось подключить ключ.");
  }
});
document.getElementById("disconnect-api").addEventListener("click", async () => {
  try {
    const response = await fetch("/api/config", { method: "DELETE" });
    if (!response.ok) throw new Error(`Не удалось отключить ключ (${response.status}).`);
    apiKeyInput.value = "";
    await refreshApiStatus();
    showToast("Ключ отключён на сервере.");
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Не удалось отключить ключ.");
  }
});

renderChatList();
renderProjects();
navigate("ai");
void refreshApiStatus();
