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
