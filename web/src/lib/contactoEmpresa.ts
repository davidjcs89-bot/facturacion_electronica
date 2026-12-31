/** Datos de contacto de la empresa (los llena la empresa en Configuración › Emisor; los ve el administrador del sistema) */
export type TelefonoContacto = { etiqueta: string; numero: string; whatsapp: boolean };
export type CorreoContacto = { etiqueta: string; correo: string };
export type ContactoEmpresa = {
  nombre: string; cargo: string;
  telefonos: TelefonoContacto[]; correos: CorreoContacto[];
  contador?: { nombre?: string; celular?: string; correo?: string } | null;
  preferido?: string; horario?: string;
  actualizado?: string; // ISO
};

export const CARGOS = ['Dueño / Gerente', 'Administrador', 'Contador', 'Asistente', 'Otro'];
export const ETIQUETAS_TEL = ['Celular', 'Oficina', 'Casa', 'Otro'];
export const ETIQUETAS_CORREO = ['Principal', 'Contabilidad', 'Facturación', 'Otro'];
export const PREFERIDOS = ['WhatsApp', 'Llamada', 'Correo'];

export const soloDigitos = (s: string) => (s ?? '').replace(/\D/g, '');
/** Número de Ecuador para wa.me: 0998495777 → 593998495777 */
export function numeroWhatsapp(n: string): string | null {
  let d = soloDigitos(n);
  if (d.startsWith('593')) d = d.slice(3);
  if (d.startsWith('0')) d = d.slice(1);
  return /^9\d{8}$/.test(d) ? `593${d}` : null;
}
const correoValido = (c: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c);

/** ¿Faltan el nombre o un teléfono? (aviso en Inicio) */
export const contactoIncompleto = (c: ContactoEmpresa | null | undefined) => !c || !c.nombre?.trim() || !c.telefonos?.length;

export function validarContacto(c: ContactoEmpresa): { error?: string; datos?: ContactoEmpresa } {
  const limpio = (s: unknown, max: number) => String(s ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
  const nombre = limpio(c.nombre, 80);
  if (!nombre) return { error: 'Escriba el nombre de la persona de contacto' };
  const telefonos = (c.telefonos ?? []).slice(0, 6)
    .map((t) => ({ etiqueta: ETIQUETAS_TEL.includes(t.etiqueta) ? t.etiqueta : 'Otro', numero: soloDigitos(t.numero), whatsapp: !!t.whatsapp }))
    .filter((t) => t.numero);
  if (!telefonos.length) return { error: 'Agregue al menos un teléfono' };
  for (const t of telefonos) {
    if (t.numero.length < 7 || t.numero.length > 13) return { error: `Teléfono no válido: ${t.numero}` };
    if (t.whatsapp && !numeroWhatsapp(t.numero)) return { error: `WhatsApp: ${t.numero} no es un celular de Ecuador (ej. 0991234567)` };
  }
  const correos = (c.correos ?? []).slice(0, 6)
    .map((x) => ({ etiqueta: ETIQUETAS_CORREO.includes(x.etiqueta) ? x.etiqueta : 'Otro', correo: limpio(x.correo, 120).toLowerCase() }))
    .filter((x) => x.correo);
  for (const x of correos) if (!correoValido(x.correo)) return { error: `Correo no válido: ${x.correo}` };
  const ct = c.contador ?? {};
  const contador = { nombre: limpio(ct.nombre, 80), celular: soloDigitos(ct.celular ?? ''), correo: limpio(ct.correo, 120).toLowerCase() };
  if (contador.correo && !correoValido(contador.correo)) return { error: `Correo del contador no válido: ${contador.correo}` };
  if (contador.celular && (contador.celular.length < 7 || contador.celular.length > 13)) return { error: 'Celular del contador no válido' };
  return {
    datos: {
      nombre, cargo: CARGOS.includes(c.cargo) ? c.cargo : 'Otro', telefonos, correos,
      contador: contador.nombre || contador.celular || contador.correo ? contador : null,
      preferido: PREFERIDOS.includes(c.preferido ?? '') ? c.preferido : 'WhatsApp',
      horario: limpio(c.horario, 80),
      actualizado: new Date().toISOString(),
    },
  };
}
