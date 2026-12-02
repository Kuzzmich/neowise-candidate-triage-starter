import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { classify } from "../mock-ai.mjs";
import { parseTriageRequest, triage } from "../triage.mjs";

const MANUAL_REVIEW = { status: "manual_review", topic: null, draft: null };

describe("Проверка входа: пустой, отсутствующий, нестроковый ввод или битый JSON → 400", () => {
  it("возвращает текст заявки из JSON с непустым полем text", () => {
    assert.equal(parseTriageRequest(JSON.stringify({ text: "Где мой заказ?" })), "Где мой заказ?");
  });

  const invalidBodies = [
    ["пустое тело", ""],
    ["битый JSON", '{"text": "Где мой заказ?"'],
    ["тело — null", "null"],
    ["тело — массив", JSON.stringify(["Где мой заказ?"])],
    ["тело — строка", JSON.stringify("Где мой заказ?")],
    ["нет поля text", JSON.stringify({})],
    ["text — пустая строка", JSON.stringify({ text: "" })],
    ["text — только пробелы", JSON.stringify({ text: " \n\t " })],
    ["text — null", JSON.stringify({ text: null })],
    ["text — число", JSON.stringify({ text: 42 })],
    ["text — массив", JSON.stringify({ text: ["Где мой заказ?"] })],
  ];

  for (const [name, body] of invalidBodies) {
    it(`отклоняет ввод: ${name}`, () => {
      assert.equal(parseTriageRequest(body), null);
    });
  }
});

describe("Вызов модели: ждём не дольше 300 мс, при таймауте или ошибке → manual_review", () => {
  it("модель ответила вовремя → ответ модели", async () => {
    assert.deepEqual(await triage("Когда будет доставка?", classify), {
      status: "ready",
      topic: "delivery",
      draft: "Спасибо за обращение. Уточним детали заявки.",
    });
  });

  it("[timeout] → manual_review примерно через 300 мс, а не через 1,2 с", async () => {
    const startedAt = performance.now();
    const result = await triage("Где мой заказ? [timeout]", classify);
    const elapsedMs = performance.now() - startedAt;
    assert.deepEqual(result, MANUAL_REVIEW);
    assert.ok(elapsedMs >= 250 && elapsedMs < 1000, `ждали модель ${Math.round(elapsedMs)} мс`);
  });

  it("[error] → manual_review", async () => {
    assert.deepEqual(await triage("Где мой заказ? [error]", classify), MANUAL_REVIEW);
  });

  it("модель зависла и игнорирует отмену → manual_review через 300 мс, запрос к модели отменён", { timeout: 2_000 }, async () => {
    let signal;
    const hangingModel = (text, options) => {
      signal = options?.signal;
      return new Promise(() => {});
    };
    const startedAt = performance.now();
    const result = await triage("Где мой заказ?", hangingModel);
    const elapsedMs = performance.now() - startedAt;
    assert.deepEqual(result, MANUAL_REVIEW);
    assert.ok(elapsedMs < 1000, `ждали модель ${Math.round(elapsedMs)} мс`);
    assert.equal(signal?.aborted, true);
  });
});

describe("Ответ модели: тема delivery, pricing или other и непустой черновик, иначе → manual_review", () => {
  for (const marker of ["[bad-json]", "[bad-topic]", "[empty-draft]"]) {
    it(`${marker} → manual_review`, async () => {
      assert.deepEqual(await triage(`Где мой заказ? ${marker}`, classify), MANUAL_REVIEW);
    });
  }

  const unsuitableOutputs = [
    ["JSON null", "null"],
    ["JSON-массив", "[]"],
    ["JSON-строка", JSON.stringify("delivery")],
    ["нет темы", JSON.stringify({ draft: "Спасибо за обращение." })],
    ["тема в другом регистре", JSON.stringify({ topic: "Delivery", draft: "Спасибо за обращение." })],
    ["нет черновика", JSON.stringify({ topic: "delivery" })],
    ["черновик не строка", JSON.stringify({ topic: "delivery", draft: 42 })],
  ];

  for (const [name, output] of unsuitableOutputs) {
    it(`неподходящий ответ (${name}) → manual_review`, async () => {
      assert.deepEqual(await triage("Где мой заказ?", async () => output), MANUAL_REVIEW);
    });
  }

  it("заявка про цену → ready, тема pricing", async () => {
    assert.deepEqual(await triage("Какая цена у тарифа?", classify), {
      status: "ready",
      topic: "pricing",
      draft: "Спасибо за обращение. Уточним детали заявки.",
    });
  });

  it("прочая заявка → ready, тема other", async () => {
    assert.deepEqual(await triage("Здравствуйте, вопрос по договору", classify), {
      status: "ready",
      topic: "other",
      draft: "Спасибо за обращение. Уточним детали заявки.",
    });
  });

  it("лишние поля из ответа модели, включая status, в ответ не попадают", async () => {
    const model = async () => JSON.stringify({ status: "sent", topic: "other", draft: "Ответ клиенту", debug: true });
    assert.deepEqual(await triage("Где мой заказ?", model), {
      status: "ready",
      topic: "other",
      draft: "Ответ клиенту",
    });
  });
});
