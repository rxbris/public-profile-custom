import { test } from "node:test";
import assert from "node:assert/strict";
import { activeGrantWhere, isGrantActive, isPremium } from "@/lib/premium";
import { premiumGrantSchema, reasonOnlySchema, roleChangeSchema } from "@/lib/validators";

// Premium é concessão, não cargo: cada fonte (manual, assinatura, vitalício) vale sozinha.

const now = new Date("2026-12-03T12:00:00Z");
const past = new Date("2026-12-01T00:00:00Z");
const future = new Date("2027-01-01T00:00:00Z");

test("concessão ativa: não encerrada e sem prazo ou dentro dele", () => {
  assert.equal(isGrantActive({ revokedAt: null, expiresAt: null }, now), true, "sem prazo");
  assert.equal(isGrantActive({ revokedAt: null, expiresAt: future }, now), true, "dentro do prazo");
  assert.equal(isGrantActive({ revokedAt: null, expiresAt: past }, now), false, "prazo vencido");
  assert.equal(isGrantActive({ revokedAt: past, expiresAt: null }, now), false, "encerrada");
});

test("cancelar uma fonte não tira o Premium que vem de outra", () => {
  const grants = [
    { source: "STRIPE_MONTHLY", revokedAt: past, expiresAt: null }, // assinatura cancelada
    { source: "MANUAL", revokedAt: null, expiresAt: future }, // Premium dado pela Ultra
  ];
  const active = grants.filter((g) => isGrantActive(g, now));
  assert.equal(isPremium("MEMBER", active.length > 0), true);
});

test("a equipe (Ultra e moderador) é Premium sem concessão; membro só com concessão", () => {
  assert.equal(isPremium("MODERATOR", false), true);
  assert.equal(isPremium("MODERATOR", true), true);
  assert.equal(isPremium("MEMBER", true), true);
  assert.equal(isPremium("MEMBER", false), false);
  assert.equal(isPremium("ULTRA", false), true);
});

test("o filtro do banco usa o mesmo critério de isGrantActive", () => {
  assert.deepEqual(activeGrantWhere(now), { revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] });
});

test("ações da equipe exigem motivo; cargo nunca aceita ULTRA", () => {
  assert.equal(roleChangeSchema.safeParse({ role: "MODERATOR", reason: "ajuda no Discord" }).success, true);
  assert.equal(roleChangeSchema.safeParse({ role: "ULTRA", reason: "tentativa" }).success, false);
  assert.equal(roleChangeSchema.safeParse({ role: "MODERATOR" }).success, false, "sem motivo");
  assert.equal(premiumGrantSchema.safeParse({ duration: "30d", reason: "sorteio" }).success, true);
  assert.equal(premiumGrantSchema.safeParse({ duration: "10y", reason: "sorteio" }).success, false);
  assert.equal(reasonOnlySchema.safeParse({ reason: "" }).success, false);
  assert.equal(reasonOnlySchema.safeParse({ reason: "x".repeat(201) }).success, false);
});
