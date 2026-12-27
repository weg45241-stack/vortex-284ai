const SYSTEM_PROMPT =
  "You are VORTEX AI, a capable and honest assistant. Respond in the user's language. " +
  "Be clear about uncertainty and never claim to have performed actions you did not perform. " +
  "Do not assist with harmful, illegal, abusive, or unauthorized activity.";

module.exports = async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");

  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    response.status(405).json({ error: "Используй POST-запрос." });
    return;
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    response.status(503).json({ error: "OpenAI API-ключ не настроен на сервере." });
    return;
  }

  const messages = request.body?.messages;
  const validMessages =
    Array.isArray(messages)
    && messages.length > 0
    && messages.length <= 20
    && messages.every((message) =>
      message
      && ["user", "assistant"].includes(message.role)
      && typeof message.content === "string"
      && message.content.length > 0
      && message.content.length <= 10_000);

  if (!validMessages) {
    response.status(400).json({ error: "Сообщения пустые или имеют неверный формат." });
    return;
  }

  try {
    const upstream = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-4.1",
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
      }),
      signal: AbortSignal.timeout(90_000),
    });

    const result = await upstream.json();
    if (!upstream.ok) {
      let message = `OpenAI вернул ошибку ${upstream.status}.`;
      if (upstream.status === 401) message = "OpenAI отклонил ключ. Проверь API-ключ.";
      if (upstream.status === 429) message = "Лимит OpenAI исчерпан или превышен.";
      if (upstream.status === 404) message = "Указанная модель недоступна для этого API-аккаунта.";
      response.status(502).json({ error: message });
      return;
    }

    const reply = result.choices?.[0]?.message?.content;
    if (typeof reply !== "string" || !reply.trim()) {
      response.status(502).json({ error: "OpenAI не вернул текст ответа." });
      return;
    }

    response.status(200).json({ reply });
  } catch (error) {
    const timedOut = error?.name === "TimeoutError";
    response.status(timedOut ? 504 : 502).json({
      error: timedOut ? "OpenAI не ответил вовремя." : "Не удалось подключиться к OpenAI.",
    });
  }
}
