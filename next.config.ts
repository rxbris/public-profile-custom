import type { NextConfig } from "next";

const r2Domain = process.env.R2_PUBLIC_DOMAIN?.replace(/^https?:\/\//, "").replace(/\/$/, "");
const isDev = process.env.NODE_ENV !== "production";
// Endpoint do PUT direto no R2 (URL pré-assinada). O SDK põe o bucket na frente do domínio
// (https://<bucket>.<conta>.r2.cloudflarestorage.com); bucket com ponto usa o domínio da conta e o
// bucket no caminho. Os dois ficam liberados, só para a conta do site quando o ID existe no build.
const r2Account = process.env.R2_ACCOUNT_ID?.trim().toLowerCase();
const r2UploadOrigins = r2Account
  ? [`https://${r2Account}.r2.cloudflarestorage.com`, `https://*.${r2Account}.r2.cloudflarestorage.com`]
  : ["https://*.r2.cloudflarestorage.com"];

/** O que cada área do site precisa de terceiros. Nada além do necessário em cada rota. */
type CspScope = {
  /** Lanyard (status do Discord no widget de atividade do perfil público). */
  lanyard: boolean;
};

/**
 * Content-Security-Policy. Mídias só do próprio site e do bucket R2; imagens externas apenas dos CDNs
 * usados pelo widget de atividade (Discord/Spotify). Scripts inline são necessários para o payload do
 * App Router (sem nonce, a página seria 100% dinâmica); em desenvolvimento o HMR precisa de eval e WebSocket.
 * Nenhum script ou frame de terceiros; a Lanyard só entra nas rotas que a usam.
 * O upload para o R2 fica liberado em todas as páginas: a CSP vale para o documento carregado primeiro,
 * e quem chega ao painel por navegação do cliente (depois do login, pelo menu) continua com a CSP da
 * página de origem. Restringir o R2 ao /customize fazia o envio falhar até a pessoa recarregar.
 */
// Capas dos jogos favoritos (mesmos hosts de STEAM_IMAGE_HOSTS e SGDB_IMAGE_HOST em src/lib/games.ts).
const GAME_IMAGES = [
  "https://cdn2.steamgriddb.com",
  "https://shared.akamai.steamstatic.com",
  "https://shared.cloudflare.steamstatic.com",
  "https://shared.fastly.steamstatic.com",
  "https://cdn.akamai.steamstatic.com",
  "https://cdn.cloudflare.steamstatic.com",
];

function contentSecurityPolicy(scope: CspScope): string {
  const r2 = r2Domain ? `https://${r2Domain}` : "";
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'", ...(isDev ? ["'unsafe-eval'"] : [])],
    "frame-src": ["'none'"],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", r2, "https://cdn.discordapp.com", "https://media.discordapp.net", "https://i.scdn.co", "https://avatars.githubusercontent.com", ...GAME_IMAGES],
    "media-src": ["'self'", "blob:", r2],
    "font-src": ["'self'", "data:"],
    "connect-src": [
      "'self'",
      ...(scope.lanyard ? ["https://api.lanyard.rest", "wss://api.lanyard.rest"] : []),
      ...r2UploadOrigins,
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
  // Em `next dev`, o Next imprime os argumentos de cada Server Action no terminal, inclusive senhas e
  // códigos de verificação digitados no login/cadastro. Desligado para nada sensível ir parar em log.
  logging: { serverFunctions: false },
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
          ...csp({ lanyard: true }),
          // HSTS só em produção (HTTPS); em desenvolvimento quebraria o acesso via http://.
          ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]),
        ],
      },
      { source: "/customize", headers: csp({ lanyard: false }) },
      { source: "/customize/:path*", headers: csp({ lanyard: false }) },
      { source: "/login", headers: csp({ lanyard: false }) },
      { source: "/login/:path*", headers: csp({ lanyard: false }) },
    ];
  },
};

export default nextConfig;
