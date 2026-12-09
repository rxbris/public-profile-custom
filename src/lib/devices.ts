/**
 * Qual aparelho é qual no perfil público, em pé ou deitado. Antes valia só a largura, e um celular
 * deitado (ex.: 844 × 390) caía no layout de tablet. Agora:
 *
 * - tablet: de 768 px a 1279 px de largura com mais de 500 px de altura (em pé ou deitado), qualquer
 *   tela de 1024 px a 1279 px, e os tablets grandes deitados (até 1366 px, com toque);
 * - celular: abaixo de 1280 px e fora do tablet (inclui o celular deitado, baixo e largo);
 * - computador: o resto (1280 px ou mais).
 *
 * Como o perfil de computador/celular só aparece fora do tablet, ele usa `xl:` (computador) e
 * `max-xl:` (celular) do Tailwind; o tablet tem a variante própria `tablet:` em src/app/globals.css,
 * com esta mesma consulta (um teste confere).
 */
export const TABLET_QUERY =
  "(min-width: 768px) and (max-width: 1279.98px) and (min-height: 500.02px), (min-width: 1024px) and (max-width: 1279.98px), (min-width: 1280px) and (max-width: 1366px) and (pointer: coarse)";

/** Tipo de aparelho gravado nas estatísticas de visitas (o mesmo nome do enum DeviceKind do banco). */
export type DeviceName = "DESKTOP" | "TABLET" | "PHONE";

/** Aparelho deste navegador pela mesma regra do layout (só no cliente). */
export function currentDevice(): DeviceName {
  if (window.matchMedia(TABLET_QUERY).matches) return "TABLET";
  return window.matchMedia("(min-width: 1280px)").matches ? "DESKTOP" : "PHONE";
}
