import { test } from "node:test";
import assert from "node:assert/strict";
import { codeSchema, emailSchema, loginIdentifierSchema, resetPasswordSchema, signupSchema } from "@/lib/validators";
import { maskEmail } from "@/lib/email";
import { generateCode, hashCode } from "@/lib/auth-challenge";

process.env.JWT_SECRET = "test-secret-".padEnd(64, "x");

test("emailSchema normaliza para minúsculas e recusa formatos inválidos", () => {
  assert.equal(emailSchema.parse("  Fulano@Gmail.COM "), "fulano@gmail.com");
  for (const bad of ["", "fulano", "fulano@", "@gmail.com", "a b@c.com", `${"a".repeat(250)}@x.com`]) {
    assert.equal(emailSchema.safeParse(bad).success, false, bad);
  }
});

test("signupSchema exige usuário válido, e-mail, senha mínima e confirmação igual", () => {
  const ok = { username: "rubris", email: "r@x.com", password: "minhasenha9", confirmPassword: "minhasenha9" };
  assert.equal(signupSchema.safeParse(ok).success, true);
  const mismatch = signupSchema.safeParse({ ...ok, confirmPassword: "outra12345" });
  assert.deepEqual(mismatch.error?.issues.map((i) => i.path.join(".")), ["confirmPassword"]);
  assert.equal(signupSchema.safeParse({ ...ok, username: "a b" }).success, false);
  assert.equal(signupSchema.safeParse({ ...ok, password: "123", confirmPassword: "123" }).success, false);
  // Campos extras (ex.: role) são recusados: ninguém se cadastra como Premium/Ultra.
  assert.equal(signupSchema.safeParse({ ...ok, role: "ULTRA" }).success, false);
});

test("loginIdentifierSchema aceita usuário ou e-mail", () => {
  assert.equal(loginIdentifierSchema.safeParse({ identifier: "rubris", password: "x" }).success, true);
  assert.equal(loginIdentifierSchema.safeParse({ identifier: "r@x.com", password: "x" }).success, true);
  assert.equal(loginIdentifierSchema.safeParse({ identifier: " ", password: "x" }).success, false);
  assert.equal(loginIdentifierSchema.safeParse({ identifier: "rubris", password: "" }).success, false);
});

test("codeSchema aceita exatamente 6 dígitos (ignora espaços)", () => {
  assert.equal(codeSchema.parse("123 456"), "123456");
  for (const bad of ["12345", "1234567", "12a456", ""]) assert.equal(codeSchema.safeParse(bad).success, false, bad);
});

test("resetPasswordSchema exige confirmação igual", () => {
  const base = { challengeId: "4c3c0a64-0000-4000-8000-000000000001", code: "123456", newPassword: "nova12345" };
  assert.equal(resetPasswordSchema.safeParse({ ...base, confirmPassword: "nova12345" }).success, true);
  assert.equal(resetPasswordSchema.safeParse({ ...base, confirmPassword: "outra1234" }).success, false);
});

test("maskEmail mostra só o começo do e-mail", () => {
  assert.equal(maskEmail("fabio@gmail.com"), "fa***@gmail.com");
  assert.equal(maskEmail("ab@x.com"), "a***@x.com");
  assert.equal(maskEmail("sem-arroba"), "***");
});

test("códigos: 6 dígitos e HMAC amarrado ao desafio e ao slot", () => {
  for (let i = 0; i < 200; i++) assert.match(generateCode(), /^\d{6}$/);
  const id = "4c3c0a64-0000-4000-8000-000000000001";
  const h = hashCode(id, "123456");
  assert.equal(h, hashCode(id, "123456"));
  assert.notEqual(h, hashCode(id, "123457"));
  assert.notEqual(h, hashCode("4c3c0a64-0000-4000-8000-000000000002", "123456"));
  assert.notEqual(h, hashCode(id, "123456", "b"));
  assert.ok(!h.includes("123456"));
});
