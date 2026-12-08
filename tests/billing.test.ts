import { test } from "node:test";
import assert from "node:assert/strict";
import { PAST_DUE_GRACE_MS, PLANS, formatBRL, isPlanId, subscriptionGrantState } from "@/lib/billing";

// Assinatura mensal -> concessão STRIPE_MONTHLY. O acesso nunca passa do que foi pago.

const start = Date.parse("2026-12-01T00:00:00Z") / 1000;
const end = Date.parse("2027-01-01T00:00:00Z") / 1000;
const sub = (status: string) => ({ status, items: { data: [{ current_period_start: start, current_period_end: end }] } });

test("assinatura em dia: ativa até o fim do período pago", () => {
  for (const status of ["active", "trialing"]) {
    const state = subscriptionGrantState(sub(status));
    assert.equal(state.active, true, status);
    assert.equal(state.expiresAt?.getTime(), end * 1000, status);
  }
});

test("renovação não paga (past_due): só uma tolerância curta", () => {
  const state = subscriptionGrantState(sub("past_due"));
  assert.equal(state.active, true);
  assert.equal(state.expiresAt?.getTime(), start * 1000 + PAST_DUE_GRACE_MS);
});

test("cancelada, não paga ou incompleta: sem acesso", () => {
  for (const status of ["canceled", "unpaid", "incomplete", "incomplete_expired", "paused"]) {
    assert.equal(subscriptionGrantState(sub(status)).active, false, status);
  }
});

test("assinatura sem itens não concede nada", () => {
  assert.equal(subscriptionGrantState({ status: "active", items: { data: [] } }).active, false);
});

test("planos: só ids conhecidos, preços da tela", () => {
  assert.equal(isPlanId("mensal"), true);
  assert.equal(isPlanId("vitalicio"), true);
  assert.equal(isPlanId("gratis"), false);
  assert.equal(isPlanId({}), false);
  assert.equal(formatBRL(PLANS.mensal.amountCents), "7,90");
  assert.equal(formatBRL(PLANS.vitalicio.amountCents), "29,90");
  assert.equal(PLANS.mensal.recurring, true);
  assert.equal(PLANS.vitalicio.recurring, false);
});
