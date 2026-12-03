import type { NextConfig } from "next";

const r2Domain = process.env.R2_PUBLIC_DOMAIN?.replace(/^https?:\/\//, "").replace(/\/$/, "");
const isDev = process.env.NODE_ENV !== "production";

/** O que cada área do site precisa de terceiros. Nada além do necessário em cada rota. */
type CspScope = {
  /** Widget do post de divulgação do X (convite "crie o seu" no perfil público). */
  xEmbed: boolean;
  /** Lanyard (status do Discord no widget de atividade do perfil público). */
  lanyard: boolean;
  /** PUT direto no bucket R2 pela URL pré-assinada (painel). */
  r2Upload: boolean;
};

/**
 * Content-Security-Policy. Mídias só do próprio site e do bucket R2; imagens externas apenas dos CDNs
 * usados pelo widget de atividade (Discord/Spotify). Scripts inline são necessários para o payload do
 * App Router (sem nonce, a página seria 100% dinâmica); em desenvolvimento o HMR precisa de eval e WebSocket.
 * Scripts/frames do X e conexões com a Lanyard/R2 só entram nas rotas que os usam: /login e /customize
 * (sessão e senha) não executam script de terceiros.
 */
function contentSecurityPolicy(scope: CspScope): string {
  const r2 = r2Domain ? `https://${r2Domain}` : "";
  const x = scope.xEmbed ? ["https://platform.x.com", "https://platform.twitter.com"] : [];
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'", ...x, ...(isDev ? ["'unsafe-eval'"] : [])],
    "frame-src": x.length ? x : ["'none'"],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", r2, "https://cdn.discordapp.com", "https://media.discordapp.net", "https://i.scdn.co", "https://avatars.githubusercontent.com"],
    "media-src": ["'self'", "blob:", r2],
    "font-src": ["'self'", "data:"],
    "connect-src": [
      "'self'",
      ...(scope.lanyard ? ["https://api.lanyard.rest", "wss://api.lanyard.rest"] : []),
      ...(scope.r2Upload ? ["https://*.r2.cloudflarestorage.com"] : []),
      r2,
      ...(isDev ? ["ws:", "wss:"] : []),
    ],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
    ...(isDev ? {} : { "upgrade-insecure-requests": [] }),
  };
  return Object.entries(directives)
    .map(([name, values]) => [name, ...values.filter(Boolean)].join(" "))
    .join("; ");
}

const csp = (scope: CspScope) => [{ key: "Content-Security-Policy", value: contentSecurityPolicy(scope) }];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "1mb",
    },
  },
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: r2Domain ? [{ protocol: "https", hostname: r2Domain }] : [],
  },
  async headers() {
    // Quando várias regras casam com o mesmo caminho, a ÚLTIMA vence para a mesma chave:
    // a CSP padrão (páginas públicas) vem primeiro e as rotas sensíveis a substituem depois.
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          ...csp({ xEmbed: true, lanyard: true, r2Upload: false }),
          // HSTS só em produção (HTTPS); em desenvolvimento quebraria o acesso via http://.
          ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]),
        ],
      },
      { source: "/customize", headers: csp({ xEmbed: false, lanyard: false, r2Upload: true }) },
      { source: "/customize/:path*", headers: csp({ xEmbed: false, lanyard: false, r2Upload: true }) },
      { source: "/login", headers: csp({ xEmbed: false, lanyard: false, r2Upload: false }) },
      { source: "/login/:path*", headers: csp({ xEmbed: false, lanyard: false, r2Upload: false }) },
    ];
  },
};

export default nextConfig;
