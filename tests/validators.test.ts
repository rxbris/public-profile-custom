import { test } from "node:test";
import assert from "node:assert/strict";
import { changePasswordSchema, loginSchema, profileUpdateSchema, socialLinkSchema, reorderSchema, sanitizeText, trackUpdateSchema } from "@/lib/validators";

test("socialLinkSchema rejects non-https and malicious URLs", () => {
  const bad = [
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    " javascript:alert(document.cookie)",
    "data:text/html,<script>alert(1)</script>",
    "http://example.com",
    "vbscript:msgbox(1)",
    "//evil.com",
    "https://user:pass@evil.com",
    "file:///etc/passwd",
    "not a url",
  ];
  for (const url of bad) {
    assert.equal(socialLinkSchema.safeParse({ platform: "x", url }).success, false, url);
  }
  const ok = socialLinkSchema.parse({ platform: "github", url: "https://github.com/rubris", label: "<b>GitHub</b>" });
  assert.equal(ok.label, "GitHub");
});

test("socialLinkSchema rejects unknown platforms and extra keys", () => {
  assert.equal(socialLinkSchema.safeParse({ platform: "evil", url: "https://x.com" }).success, false);
  assert.equal(socialLinkSchema.safeParse({ platform: "x", url: "https://x.com", profileId: "other" }).success, false);
});

test("loginSchema enforces lengths and charset", () => {
  assert.equal(loginSchema.safeParse({ username: "ab", password: "senhaforte1" }).success, false);
  assert.equal(loginSchema.safeParse({ username: "a".repeat(31), password: "senhaforte1" }).success, false);
  assert.equal(loginSchema.safeParse({ username: "admin", password: "curta12" }).success, false);
  assert.equal(loginSchema.safeParse({ username: "adm' OR 1=1--", password: "senhaforte1" }).success, false);
  assert.equal(loginSchema.safeParse({ username: "admin", password: "senhaforte1" }).success, true);
});

test("profileUpdateSchema strips HTML and rejects media fields", () => {
  const parsed = profileUpdateSchema.parse({
    displayName: "<script>alert(1)</script>rubris",
    bio: "<img src=x onerror=alert(1)>ersticke †",
    location: "",
  });
  assert.equal(parsed.displayName, "alert(1)rubris");
  assert.equal(parsed.bio, "ersticke †");
  assert.equal(parsed.location, null);

  assert.equal(profileUpdateSchema.safeParse({ backgroundType: "SVG" }).success, false);
  assert.equal(profileUpdateSchema.safeParse({ backgroundUrl: "javascript:alert(1)" }).success, false);
  assert.equal(profileUpdateSchema.safeParse({ avatarUrl: "/../../etc/passwd" }).success, false);
  assert.equal(profileUpdateSchema.safeParse({ avatarUrl: "http://insecure.com/a.png" }).success, false);
  assert.equal(profileUpdateSchema.safeParse({ discordUserId: "abc" }).success, false);
  assert.equal(profileUpdateSchema.safeParse({ viewsCount: 999999 }).success, false, "unknown keys rejected");
  assert.equal(profileUpdateSchema.safeParse({ displayName: "<b></b>" }).success, false, "empty after sanitize");
});

test("reorderSchema requires unique UUIDs", () => {
  const id = "4c3c0a64-0000-4000-8000-000000000001";
  assert.equal(reorderSchema.safeParse([id, id]).success, false);
  assert.equal(reorderSchema.safeParse(["1; DROP TABLE"]).success, false);
  assert.equal(reorderSchema.safeParse([id]).success, true);
});

test("sanitizeText removes control chars and angle brackets", () => {
  assert.equal(sanitizeText("  a\u0000b <c  d>  "), "ab");
  assert.equal(sanitizeText("1 < 2"), "1 2");
});

test("profileUpdateSchema keeps manual activity and Discord status mutually exclusive", () => {
  assert.equal(profileUpdateSchema.safeParse({ showDiscordStatus: true, manualActivityType: "LISTENING" }).success, false);
  assert.equal(profileUpdateSchema.safeParse({ manualActivityType: "PLAYING", manualStatusText: "" }).success, false);
  assert.equal(profileUpdateSchema.safeParse({ showDiscordStatus: false, manualActivityType: "PLAYING", manualStatusText: "Elden Ring" }).success, true);
  assert.equal(profileUpdateSchema.safeParse({ showDiscordStatus: true, manualActivityType: null, manualStatusText: "" }).success, true);
});

test("trackUpdateSchema sanitizes text and rejects unknown keys", () => {
  const parsed = trackUpdateSchema.parse({ title: "<b>Demolition</b> Lovers", artist: "" });
  assert.equal(parsed.title, "Demolition Lovers");
  assert.equal(parsed.artist, null);
  assert.equal(trackUpdateSchema.safeParse({ title: "x".repeat(61), artist: "" }).success, false);
  assert.equal(trackUpdateSchema.safeParse({ title: "a", artist: "b", audioUrl: "https://evil.com/x.mp3" }).success, false);
});

test("changePasswordSchema exige confirmação igual, nova diferente da atual e tamanho mínimo", () => {
  const ok = { currentPassword: "antiga123", newPassword: "nova12345", confirmPassword: "nova12345" };
  assert.equal(changePasswordSchema.safeParse(ok).success, true);

  const mismatch = changePasswordSchema.safeParse({ ...ok, confirmPassword: "outra1234" });
  assert.equal(mismatch.success, false);
  assert.deepEqual(mismatch.error?.issues.map((i) => i.path.join(".")), ["confirmPassword"]);

  const same = changePasswordSchema.safeParse({ currentPassword: "igual1234", newPassword: "igual1234", confirmPassword: "igual1234" });
  assert.equal(same.success, false);
  assert.deepEqual(same.error?.issues.map((i) => i.path.join(".")), ["newPassword"]);

  assert.equal(changePasswordSchema.safeParse({ ...ok, newPassword: "123", confirmPassword: "123" }).success, false);
  assert.equal(changePasswordSchema.safeParse({ ...ok, currentPassword: "" }).success, false);
  // Campos extras (ex.: userId de outra conta) são recusados.
  assert.equal(changePasswordSchema.safeParse({ ...ok, userId: "x" }).success, false);
});

test("socialLinksSaveSchema validates the whole list and rejects duplicates", async () => {
  const { socialLinksSaveSchema } = await import("@/lib/validators");
  const id = "6f1c1b7e-1d2a-4c3b-9a8e-0f1e2d3c4b5a";
  const ok = socialLinksSaveSchema.safeParse([
    { id, platform: "github", label: "", url: "https://github.com/rubris", isActive: true },
    { id: null, platform: "x", label: "<b>X</b>", url: "https://x.com/rubris", isActive: false },
  ]);
  assert.equal(ok.success, true);
  assert.equal(ok.success && ok.data[1].label, "X");
  const dup = { id, platform: "github", label: "", url: "https://github.com/a", isActive: true };
  assert.equal(socialLinksSaveSchema.safeParse([dup, dup]).success, false);
  const bad = socialLinksSaveSchema.safeParse([{ id: null, platform: "x", label: "", url: "javascript:alert(1)", isActive: true }]);
  assert.equal(bad.success, false);
  assert.ok(!bad.success && bad.error.issues.some((i) => i.path.join(".") === "0.url"));
  const many = Array.from({ length: 21 }, () => ({ id: null, platform: "x", label: "", url: "https://x.com", isActive: true }));
  assert.equal(socialLinksSaveSchema.safeParse(many).success, false);
});

test("tracksSaveSchema requires a file for new tracks and caps the playlist", async () => {
  const { tracksSaveSchema } = await import("@/lib/validators");
  const file = { key: "audio/abc.mp3", token: "t" };
  assert.equal(tracksSaveSchema.safeParse({ tracks: [{ id: null, title: "a", artist: "" }], shuffleTracks: false }).success, false);
  assert.equal(
    tracksSaveSchema.safeParse({ tracks: [{ id: null, title: "a", artist: "", audio: file, cover: null }], shuffleTracks: true }).success,
    true,
  );
  // O formato aceita até 6 (Premium); o limite de 2 sem Premium é conferido na ação, com a sessão.
  const track = () => ({ id: null, title: "", artist: "", audio: file });
  assert.equal(tracksSaveSchema.safeParse({ tracks: Array.from({ length: 6 }, track), shuffleTracks: false }).success, true);
  assert.equal(tracksSaveSchema.safeParse({ tracks: Array.from({ length: 7 }, track), shuffleTracks: false }).success, false);
  assert.equal(
    tracksSaveSchema.safeParse({ tracks: [], shuffleTracks: false, profileId: "other" }).success,
    false,
  );
});
