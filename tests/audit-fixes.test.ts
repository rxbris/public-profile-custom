import { test } from "node:test";
import assert from "node:assert/strict";
import {
  banSchema,
  loginSchema,
  newUsernameSchema,
  profileUpdateSchema,
  signupSchema,
  usernameSchema,
} from "@/lib/validators";
import { buildObjectKey, kindFromKey, signUploadToken, verifyUploadToken } from "@/lib/storage";
import { mimeOfFile } from "@/lib/media-rules";
import { can, hasPrivilege, isBanActive, outranks } from "@/lib/roles";
import { isReservedUsername } from "@/lib/usernames";

process.env.JWT_SECRET ??= "test-secret-".padEnd(64, "x");

// Regressões das correções das auditorias.

test("updateProfile não aceita campos de mídia (só o commit do upload grava mídia)", () => {
  for (const field of ["avatarUrl", "backgroundUrl", "customCursorUrl", "backgroundType"]) {
    assert.equal(profileUpdateSchema.safeParse({ [field]: "/default-bg.mp4" }).success, false, field);
  }
});

test("token de upload amarra a chave ao perfil, ao tipo e expira", () => {
  const key = buildObjectKey("avatar", "image/png");
  const now = Date.now();
  const token = signUploadToken("perfil-a", "avatar", key, now);
  assert.equal(verifyUploadToken(token, "perfil-a", "avatar", key, now), true);
  assert.equal(verifyUploadToken(token, "perfil-b", "avatar", key, now), false, "outro perfil");
  assert.equal(verifyUploadToken(token, "perfil-a", "cursor", key, now), false, "outro tipo");
  assert.equal(verifyUploadToken(token, "perfil-a", "avatar", buildObjectKey("avatar", "image/png"), now), false);
  assert.equal(verifyUploadToken(token, "perfil-a", "avatar", key, now + 61 * 60_000), false, "expirado");
  assert.equal(verifyUploadToken("", "perfil-a", "avatar", key, now), false);
  assert.equal(verifyUploadToken(`${token}.x`, "perfil-a", "avatar", key, now), false);
  assert.equal(kindFromKey(key), "avatar");
  assert.equal(kindFromKey("../avatar/x.png"), null);
});

test("novos usernames não começam/terminam com ponto nem têm '..'", () => {
  for (const bad of [".rubris", "rubris.", "ru..bris"]) {
    assert.equal(newUsernameSchema.safeParse(bad).success, false, bad);
  }
  assert.equal(newUsernameSchema.safeParse("ru.bris").success, true);
});

test("senha nova: mínimo 8, sem senhas comuns e diferente do usuário/e-mail", () => {
  const base = { username: "rubris99", email: "rubris@example.com", confirmPassword: "" };
  const ok = (password: string) => signupSchema.safeParse({ ...base, password, confirmPassword: password }).success;
  assert.equal(ok("curta12"), false);
  assert.equal(ok("12345678"), false);
  assert.equal(ok("RUBRIS99"), false);
  assert.equal(ok("rubris@example.com"), false);
  assert.equal(ok("cavalo-azul-77"), true);
});

test("username exige letra ou número e usa o mesmo formato no login", () => {
  for (const bad of ["...", "---", "_._", "ab", "a b c"]) {
    assert.equal(usernameSchema.safeParse(bad).success, false, bad);
  }
  assert.equal(usernameSchema.parse("  rubris  "), "rubris");
  assert.equal(loginSchema.safeParse({ username: "...", password: "senhaforte1" }).success, false);
});

test("rotas e arquivos do site são nomes reservados", () => {
  for (const name of ["icon.svg", "icons", "opengraph-image", "twitter-image", "apple-icon.png", "LOGOUT"]) {
    assert.equal(isReservedUsername(name), true, name);
  }
});

test("banimento: temporário expira, permanente não, null não é banido", () => {
  const now = new Date("2026-11-27T12:00:00Z");
  assert.equal(isBanActive({ bannedAt: null, banExpiresAt: null }, now), false);
  assert.equal(isBanActive({ bannedAt: now, banExpiresAt: null }, now), true);
  assert.equal(isBanActive({ bannedAt: now, banExpiresAt: new Date("2026-11-28T00:00:00Z") }, now), true);
  assert.equal(isBanActive({ bannedAt: now, banExpiresAt: new Date("2026-11-27T11:00:00Z") }, now), false);
});

test("cargos seguem a hierarquia Membro < Moderador < Ultra", () => {
  assert.equal(hasPrivilege("MEMBER", "MODERATOR"), false);
  assert.equal(hasPrivilege("MODERATOR", "MODERATOR"), true);
  assert.equal(hasPrivilege("ULTRA", "MODERATOR"), true);
  assert.equal(hasPrivilege("MODERATOR", "ULTRA"), false);
});

test("só se age sobre cargo menor: moderador não mexe em moderador nem na Ultra", () => {
  assert.equal(outranks("MODERATOR", "MEMBER"), true);
  assert.equal(outranks("MODERATOR", "MODERATOR"), false);
  assert.equal(outranks("MODERATOR", "ULTRA"), false);
  assert.equal(outranks("ULTRA", "MODERATOR"), true);
  assert.equal(outranks("ULTRA", "ULTRA"), false, "nem a Ultra age sobre si mesma");
  assert.equal(outranks("MEMBER", "MEMBER"), false);
});

test("permissões: moderador bane, dá badges e vê o log; só a Ultra cuida de cargos, Premium e exclusão", () => {
  for (const p of ["users.view", "users.ban", "users.badges", "audit.view"] as const) {
    assert.equal(can("MODERATOR", p), true, p);
    assert.equal(can("ULTRA", p), true, p);
    assert.equal(can("MEMBER", p), false, p);
  }
  for (const p of ["users.create", "users.delete", "users.role", "premium.manage"] as const) {
    assert.equal(can("MODERATOR", p), false, p);
    assert.equal(can("ULTRA", p), true, p);
    assert.equal(can("MEMBER", p), false, p);
  }
});

test("banSchema só aceita as durações oferecidas no painel", () => {
  assert.equal(banSchema.safeParse({ duration: "7d", reason: "spam no perfil" }).success, true);
  assert.equal(banSchema.safeParse({ duration: "perm", reason: "spam" }).success, true);
  assert.equal(banSchema.safeParse({ duration: "999d", reason: "spam" }).success, false);
  assert.equal(banSchema.safeParse({ duration: "7d" }).success, false, "motivo é obrigatório (vai para o log)");
  assert.equal(banSchema.safeParse({ duration: "7d", reason: "  a " }).success, false, "motivo curto demais");
});

test("tipo do arquivo cai para a extensão quando o navegador não informa", () => {
  assert.equal(mimeOfFile({ type: "", name: "musica.OGG" }), "audio/ogg");
  assert.equal(mimeOfFile({ type: "", name: "foto.webp" }), "image/webp");
  assert.equal(mimeOfFile({ type: "audio/mpeg", name: "x.ogg" }), "audio/mpeg");
  assert.equal(mimeOfFile({ type: "", name: "sem-extensao" }), "");
});
