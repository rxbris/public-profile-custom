import type { Metadata, Viewport } from "next";
import {
  Cinzel,
  Creepster,
  Geist,
  Geist_Mono,
  Great_Vibes,
  Lexend,
  Monoton,
  Permanent_Marker,
  Playfair_Display,
  Silkscreen,
  UnifrakturMaguntia,
} from "next/font/google";
import { BRAND_NAME } from "@/lib/brand";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
// Fontes auxiliares/opcionais carregadas sob demanda (apenas quando alguma classe/regra da rota as usa).
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"], preload: false });
// Títulos da página inicial (classe font-heading).
const heading = Lexend({ variable: "--font-lexend", subsets: ["latin"], weight: ["500", "600", "700"], preload: false });
const display = UnifrakturMaguntia({ variable: "--font-display", subsets: ["latin"], weight: "400", preload: false });
// Fontes opcionais do nome de exibição (src/lib/display-name.ts). preload: false = o navegador só
// baixa o arquivo da fonte que algum elemento da página realmente usa.
const cinzel = Cinzel({ variable: "--font-cinzel", subsets: ["latin"], weight: ["600"], preload: false });
const playfair = Playfair_Display({ variable: "--font-playfair", subsets: ["latin"], weight: ["700"], style: ["italic"], preload: false });
const greatVibes = Great_Vibes({ variable: "--font-great-vibes", subsets: ["latin"], weight: "400", preload: false });
const marker = Permanent_Marker({ variable: "--font-marker", subsets: ["latin"], weight: "400", preload: false });
const monoton = Monoton({ variable: "--font-monoton", subsets: ["latin"], weight: "400", preload: false });
const creepster = Creepster({ variable: "--font-creepster", subsets: ["latin"], weight: "400", preload: false });
const silkscreen = Silkscreen({ variable: "--font-silkscreen", subsets: ["latin"], weight: "400", preload: false });
const nameFonts = [cinzel, playfair, greatVibes, marker, monoton, creepster, silkscreen].map((f) => f.variable).join(" ");

const siteUrl =
  process.env.SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: BRAND_NAME,
  description: "Perfil pessoal, links e música.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0a0a0a",
  colorScheme: "dark",
};

/**
 * Modo leve: em aparelho fraco (≤ 4 núcleos, ≤ 4 GB de RAM ou economia de dados ligada) marca o <html>
 * com data-lite antes da primeira pintura; o globals.css então desliga o desfoque de vidro (backdrop-filter),
 * que é refeito a cada quadro sobre o vídeo de fundo e é o que mais trava GPU fraca. O resto do visual fica igual.
 */
const LITE_MODE_SCRIPT = `try{var n=navigator,c=n.connection;if((c&&c.saveData)||(n.deviceMemory&&n.deviceMemory<=4)||(n.hardwareConcurrency&&n.hardwareConcurrency<=4))document.documentElement.setAttribute("data-lite","")}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  // overflow-x-clip (e não hidden) corta o excesso lateral sem criar um contêiner de
  // rolagem; com hidden, o position: sticky da navbar para de funcionar.
  // suppressHydrationWarning: o script abaixo pode adicionar data-lite antes do React hidratar.
  return (
    <html
      lang="pt-BR"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${display.variable} ${heading.variable} ${nameFonts} h-full overflow-x-clip antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: LITE_MODE_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col overflow-x-clip">{children}</body>
    </html>
  );
}
