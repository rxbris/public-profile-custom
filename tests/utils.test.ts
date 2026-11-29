import { test } from "node:test";
import assert from "node:assert/strict";
import { clamp, formatCount, formatElapsed, formatNumber, formatTime } from "@/lib/utils";

test("formatTime", () => {
  assert.equal(formatTime(366), "6:06");
  assert.equal(formatTime(0), "0:00");
  assert.equal(formatTime(3759), "1:02:39");
  assert.equal(formatTime(Infinity), "0:00");
  assert.equal(formatTime(-5), "0:00");
});

test("formatCount / formatNumber use pt-BR", () => {
  // O Intl separa "1,2" de "mil" com espaço não separável (U+00A0).
  const plain = (s: string) => s.replace(/\s/g, " ");
  assert.equal(formatCount(166), "166");
  assert.equal(plain(formatCount(1234)), "1,2 mil");
  assert.equal(formatNumber(1200), "1.200");
});

test("clamp", () => {
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(clamp(-1, 0, 3), 0);
  assert.equal(clamp(2, 0, 3), 2);
});


test("formatElapsed picks the largest sensible unit", () => {
  const MIN = 60_000;
  assert.equal(formatElapsed(30_000), "menos de 1 min");
  assert.equal(formatElapsed(-5), "menos de 1 min");
  assert.equal(formatElapsed(5 * MIN), "5 min");
  assert.equal(formatElapsed(3 * 60 * MIN), "3 h");
  assert.equal(formatElapsed(25 * 60 * MIN), "1 dia");
  assert.equal(formatElapsed(4 * 24 * 60 * MIN), "4 dias");
  assert.equal(formatElapsed(65 * 24 * 60 * MIN), "2 meses");
  assert.equal(formatElapsed(800 * 24 * 60 * MIN), "2 anos");
});
