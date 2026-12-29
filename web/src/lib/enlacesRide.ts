/**
 * Redes y página web de la empresa que se imprimen al pie del PDF (RIDE) de las facturas, como enlaces que se abren.
 * Solo van en el PDF: el XML que va al SRI no cambia (Ficha técnica: «Se podrán imprimir datos adicionales en el RIDE»).
 */
export type EnlacesRide = { instagram?: string; tiktok?: string; facebook?: string; whatsapp?: string; web?: string; frase?: string };
export type EnlacePdf = { etiqueta: string; texto: string; url: string };

export const MAX_ENLACES = 4;
const usuario = (s?: string) => (s ?? '').trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?[^/]+\//i, '').replace(/[/?#].*$/, '');
const usuarioValido = (s: string) => /^[A-Za-z0-9._-]{1,60}$/.test(s);
export const celular = (s?: string) => (s ?? '').replace(/\D/g, '').replace(/^593/, '').replace(/^0/, '');
export const web = (s?: string) => (s ?? '').trim().replace(/^https?:\/\//i, '').replace(/\/$/, '');
const webValida = (s: string) => /^[\w-]+(\.[\w-]+)+(\/[\w\-./?=&%#]*)?$/.test(s) && s.length <= 120;

/** Revisa los datos; devuelve el error o los datos limpios */
export function validarEnlaces(e: EnlacesRide): { error?: string; datos?: EnlacesRide } {
  const d: EnlacesRide = {
    instagram: usuario(e.instagram), tiktok: usuario(e.tiktok), facebook: usuario(e.facebook),
    whatsapp: celular(e.whatsapp), web: web(e.web), frase: (e.frase ?? '').trim().replace(/\s+/g, ' ').slice(0, 60),
  };
  for (const [k, n] of [['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['facebook', 'Facebook']] as const)
    if (d[k] && !usuarioValido(d[k]!)) return { error: `${n}: escriba solo el usuario, sin espacios` };
  if (d.whatsapp && !/^9\d{8}$/.test(d.whatsapp)) return { error: 'WhatsApp: escriba el celular de 9 dígitos, ej. 998495777' };
  if (d.web && !webValida(d.web)) return { error: 'Página web: escriba una dirección válida, ej. divadcloset.com' };
  return { datos: d };
}

/** Lista de enlaces a imprimir (máximo 4, en este orden) */
export function enlacesPdf(e: EnlacesRide | null | undefined): EnlacePdf[] {
  if (!e) return [];
  const l: EnlacePdf[] = [];
  const ig = usuario(e.instagram), tt = usuario(e.tiktok), fb = usuario(e.facebook), wa = celular(e.whatsapp), w = web(e.web);
  if (ig && usuarioValido(ig)) l.push({ etiqueta: 'Instagram', texto: `@${ig}`, url: `https://instagram.com/${ig}` });
  if (tt && usuarioValido(tt)) l.push({ etiqueta: 'TikTok', texto: `@${tt}`, url: `https://tiktok.com/@${tt}` });
  if (fb && usuarioValido(fb)) l.push({ etiqueta: 'Facebook', texto: fb, url: `https://facebook.com/${fb}` });
  if (wa && /^9\d{8}$/.test(wa)) l.push({ etiqueta: 'WhatsApp', texto: `+593 ${wa}`, url: `https://wa.me/593${wa}` });
  if (w && webValida(w)) l.push({ etiqueta: 'Web', texto: w, url: `https://${w}` });
  return l.slice(0, MAX_ENLACES);
}
