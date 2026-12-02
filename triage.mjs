const MODEL_TIMEOUT_MS = 300;
const MANUAL_REVIEW = Object.freeze({ status: "manual_review", topic: null, draft: null });
const TOPICS = ["delivery", "pricing", "other"];

// Возвращает текст заявки или null, если ввод невалиден:
// битый JSON, нет поля text, text не строка или пустая строка.
export function parseTriageRequest(rawBody) {
  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return null;
  }
  const text = payload?.text;
  if (typeof text !== "string" || text.trim() === "") return null;
  return text;
}

// Тема и черновик от модели или MANUAL_REVIEW, если модель упала, не ответила за 300 мс
// или вернула неподходящий ответ.
export async function triage(text, classify) {
  let raw;
  try {
    raw = await callModelWithTimeout(text, classify);
  } catch {
    return MANUAL_REVIEW;
  }
  const output = parseModelOutput(raw);
  if (output === null) return MANUAL_REVIEW;
  return { status: "ready", topic: output.topic, draft: output.draft };
}

// Ждёт модель не дольше MODEL_TIMEOUT_MS: по истечении отменяет запрос через signal
// и перестаёт ждать, даже если модель отмену игнорирует.
async function callModelWithTimeout(text, classify) {
  const controller = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error(`Модель не ответила за ${MODEL_TIMEOUT_MS} мс`));
    }, MODEL_TIMEOUT_MS);
  });
  try {
    return await Promise.race([classify(text, { signal: controller.signal }), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

// Тема и черновик из ответа модели или null, если ответ не подходит:
// не JSON, тема не из TOPICS или черновик не непустая строка.
function parseModelOutput(raw) {
  let output;
  try {
    output = JSON.parse(raw);
  } catch {
    return null;
  }
  const topic = output?.topic;
  const draft = output?.draft;
  if (!TOPICS.includes(topic)) return null;
  if (typeof draft !== "string" || draft.trim() === "") return null;
  return { topic, draft };
}
