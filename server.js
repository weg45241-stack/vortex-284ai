const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const PORT = Number(process.env.PORT) || 8000;
const MODEL = process.env.OPENAI_MODEL || "gpt-4.1";
const SYSTEM_PROMPT = [
  "You are VORTEX AI, a capable and honest assistant. Respond in the user's language.",
  "Be clear about uncertainty and never claim to have performed actions you did not perform.",
  "Do not assist with harmful, illegal, abusive, or unauthorized activity.",
].join(" ");
const PUBLIC_FILES = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
]);

let activeApiKey = process.env.OPENAI_API_KEY || null;

function sendJson(response, status, body) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(body));
}

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 200_000) {
      const error = new Error("Запрос слишком большой.");
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    const error = new Error("Некорректный JSON в запросе.");
    error.statusCode = 400;
    throw error;
  }
}

async function handleChat(request, response) {
  if (!activeApiKey) {
    sendJson(response, 503, { error: "Добавь OpenAI API-ключ: нажми на статус подключения вверху." });
    return;
  }

  let body;
  try {
    body = await readJson(request);
  } catch (error) {
    sendJson(response, error.statusCode || 400, { error: error.message });
    return;
  }

  const messages = body?.messages;
  const validMessages = Array.isArray(messages)
    && messages.length > 0
    && messages.length <= 20
    && messages.every((message) =>
      message
      && ["user", "assistant"].includes(message.role)
      && typeof message.content === "string"
      && message.content.length > 0
      && message.content.length <= 10_000);

  if (!validMessages) {
    sendJson(response, 400, { error: "Сообщения пустые или имеют неверный формат." });
    return;
  }

  let upstream;
  try {
    upstream = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${activeApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
      }),
      signal: AbortSignal.timeout(90_000),
    });
  } catch (error) {
    console.error("OpenAI API connection failed:", error.message);
    const timedOut = error.name === "TimeoutError";
    const networkFailure = error.name === "TypeError" || /fetch failed|network|dns|resolve/i.test(error.message);
    sendJson(response, timedOut ? 504 : 502, {
      error: timedOut
        ? "OpenAI не ответил вовремя. Попробуй ещё раз."
        : networkFailure
          ? "Серверу недоступен api.openai.com: проверь DNS или интернет-соединение сервера."
          : "Не удалось подключиться к OpenAI.",
    });
    return;
  }

  const responseText = await upstream.text();
  let result;
  try {
    result = JSON.parse(responseText);
  } catch {
    console.error("OpenAI returned a non-JSON response:", upstream.status);
    sendJson(response, 502, { error: "OpenAI вернул ответ в неизвестном формате." });
    return;
  }

  if (!upstream.ok) {
    const providerError = result.error?.message;
    console.error("OpenAI API returned an error:", upstream.status, providerError || "");
    let message = `OpenAI вернул ошибку ${upstream.status}.`;
    if (upstream.status === 401) message = "OpenAI отклонил ключ. Проверь API-ключ.";
    if (upstream.status === 429) message = "Лимит OpenAI исчерпан или превышен. Проверь оплату и лимиты API.";
    if (upstream.status === 404) message = `Модель «${MODEL}» недоступна для этого API-аккаунта.`;
    sendJson(response, 502, { error: message });
    return;
  }

  const reply = result.choices?.[0]?.message?.content;
  if (typeof reply !== "string" || reply.length === 0) {
    console.error("OpenAI response did not contain message content.");
    sendJson(response, 502, { error: "OpenAI не вернул текст ответа." });
    return;
  }

  sendJson(response, 200, { reply });
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);

  if (request.method === "GET" && url.pathname === "/api/status") {
    sendJson(response, 200, { configured: Boolean(activeApiKey), model: MODEL });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/config") {
    let body;
    try {
      body = await readJson(request);
    } catch (error) {
      sendJson(response, error.statusCode || 400, { error: error.message });
      return;
    }

    if (typeof body.apiKey !== "string" || !body.apiKey.startsWith("sk-") || body.apiKey.length < 20) {
      sendJson(response, 400, { error: "Проверь ключ OpenAI. Он должен начинаться с sk-." });
      return;
    }

    activeApiKey = body.apiKey;
    sendJson(response, 200, { configured: true, model: MODEL });
    return;
  }

  if (request.method === "DELETE" && url.pathname === "/api/config") {
    activeApiKey = null;
    sendJson(response, 200, { configured: false, model: MODEL });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/chat") {
    await handleChat(request, response);
    return;
  }

  const file = PUBLIC_FILES.get(url.pathname);
  if (request.method !== "GET" || !file) {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found");
    return;
  }

  const filePath = path.join(__dirname, file[0]);
  fs.readFile(filePath, (error, content) => {
    if (error) {
      console.error("Could not read public file:", file[0], error.message);
      response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Could not load app");
      return;
    }
    response.writeHead(200, {
      "Content-Type": file[1],
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
    });
    response.end(content);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`VORTEX AI listening on port ${PORT}`);
});
