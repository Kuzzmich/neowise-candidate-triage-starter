import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseTriageRequest } from "../triage.mjs";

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
