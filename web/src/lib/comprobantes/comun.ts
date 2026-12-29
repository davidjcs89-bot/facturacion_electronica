import 'server-only';
import { sql } from '../db';
import { el, t, limpiar, escTexto } from '../sri/xml';
import type { ModeloRide } from '../sri/ride';
import { conRucProveedor } from '../constantes';

export type EmisorXml = {
  id: number; ruc: string; razon_social: string; nombre_comercial: string; direccion_matriz: string;
  obligado_conta: boolean; cintirbuyente_especial: boolean; numero_con_especial: string | null;
  codigo_ambiente: string; id_impuesto_iva_actual: number; logo: Uint8Array | null; logo_mime: string | null;
};

export async function datosEmisor(id: number): Promise<EmisorXml> {
  const [e] = await sql<EmisorXml[]>`
    select e.id, e.ruc, e.razon_social, e.nombre_comercial, e.direccion_matriz, e.obligado_conta,
           e.cintirbuyente_especial, e.numero_con_especial, a.codigo_ambiente, e.id_impuesto_iva_actual,
           l.contenido logo, l.tipo_mime logo_mime
    from emisor e
    join tipo_ambientes a on a.id = e.tipo_ambiente
    left join logo_emisor l on l.id_emisor = e.id
    where e.id = ${id}`;
  if (!e) throw new Error('Emisor no encontrado');
  return e;
}

export function infoTributaria(e: EmisorXml, claveAcceso: string, codDoc: string, numero: string) {
  const [estab, ptoEmi, secuencial] = numero.split('-');
  return el(
    'infoTributaria',
    null,
    // El ambiente lo fija la clave de acceso (puede ser el de un punto de PRUEBAS aunque el emisor esté en producción)
    t('ambiente', /^\d{49}$/.test(claveAcceso) ? claveAcceso.charAt(23) : e.codigo_ambiente),
    t('tipoEmision', '1'),
    t('razonSocial', limpiar(e.razon_social)),
    t('nombreComercial', limpiar(e.nombre_comercial)),
    t('ruc', e.ruc),
    t('claveAcceso', claveAcceso),
    t('codDoc', codDoc),
    t('estab', estab),
    t('ptoEmi', ptoEmi),
    t('secuencial', secuencial),
    t('dirMatriz', limpiar(e.direccion_matriz)),
  );
}

/** Bloque infoAdicional; siempre incluye «RUC Proveedor» (Anexo 26 de la ficha tecnica del SRI) */
export function infoAdicional(campos: { nombre: string; descripcion: string }[]) {
  const validos = conRucProveedor(campos.filter((c) => c.nombre && c.descripcion));
  // El esquema del SRI admite maximo 15 campos adicionales
  if (validos.length > 15)
    throw new Error('El comprobante tiene demasiados datos adicionales: el SRI admite 15 y uno lo ocupa «RUC Proveedor». Deje máximo 14.');
  return el('infoAdicional', null, validos.map((c) => el('campoAdicional', { nombre: limpiar(c.nombre) }, escTexto(limpiar(c.descripcion)))));
}

export function nombreAmbiente(codigo: string) {
  return codigo === '2' ? 'PRODUCCIÓN' : 'PRUEBAS';
}

export function emisorRide(e: EmisorXml, dirEstablecimiento: string | null): ModeloRide['emisor'] {
  return {
    ruc: e.ruc,
    razonSocial: e.razon_social,
    nombreComercial: e.nombre_comercial,
    dirMatriz: e.direccion_matriz,
    dirEstablecimiento,
    contribuyenteEspecial: e.cintirbuyente_especial ? e.numero_con_especial : null,
    obligadoContabilidad: e.obligado_conta,
    logo: e.logo && e.logo_mime ? { bytes: e.logo, mime: e.logo_mime } : null,
  };
}

/** Codigo SRI del tipo de identificacion del cliente (04 RUC, 05 cedula, 06 pasaporte, 07 consumidor final, 08 exterior) */
export async function clienteXml(idCliente: number) {
  const [c] = await sql<{ nombre_cliente: string; identificacion: string; direccion: string | null; correo: string | null; telefono_movil: string | null; telefono_fijo: string | null; codigo_tipo: string; tipo_identificacion: number }[]>`
    select c.nombre_cliente, c.identificacion, c.direccion, c.correo, c.telefono_movil, c.telefono_fijo,
           t.codigo codigo_tipo, c.tipo_identificacion
    from clientes c join tipo_identificacion t on t.id = c.tipo_identificacion
    where c.id = ${idCliente}`;
  if (!c) throw new Error('Cliente no encontrado');
  // Clientes antiguos guardados con el tipo equivocado: 13 dígitos terminados en 001… es RUC; 10 dígitos es cédula.
  if (c.codigo_tipo === '05' && /^\d{13}$/.test(c.identificacion) && Number(c.identificacion.slice(10)) >= 1) c.codigo_tipo = '04';
  else if (c.codigo_tipo === '04' && /^\d{10}$/.test(c.identificacion)) c.codigo_tipo = '05';
  return c;
}

export function money2(n: number | null | undefined) {
  return Number(n ?? 0).toFixed(2);
}

/**
 * Agrega el correo y el teléfono del cliente a los datos adicionales del XML (si el usuario no los puso ya),
 * para que queden fijos en el comprobante autorizado: el SRI pide el correo del receptor para anular.
 * No se agregan a consumidor final ni si ya no hay espacio (máximo 15 campos contando «RUC Proveedor»).
 */
export function conContactoCliente(
  c: { correo: string | null; telefono_movil: string | null; telefono_fijo: string | null; codigo_tipo: string },
  campos: { nombre: string; descripcion: string }[],
): { nombre: string; descripcion: string }[] {
  if (c.codigo_tipo === '07') return campos;
  const lista = [...campos];
  const hay = (re: RegExp) => lista.some((a) => re.test(a.nombre ?? ''));
  const llenos = () => lista.filter((a) => a.nombre && a.descripcion).length;
  const correo = c.correo?.trim().toLowerCase();
  if (correo && !hay(/mail|correo/i) && llenos() < 14) lista.push({ nombre: 'Email', descripcion: correo.slice(0, 300) });
  const tel = (c.telefono_movil || c.telefono_fijo)?.trim();
  if (tel && !hay(/tel|cel/i) && llenos() < 14) lista.push({ nombre: 'Teléfono', descripcion: tel.slice(0, 300) });
  return lista;
}

/** Correo del receptor tal como quedó en el XML autorizado (campo adicional Email/Correo), o null */
export function correoEnXml(xml: string | null): string | null {
  if (!xml) return null;
  const m = xml.match(/<campoAdicional\s+nombre="[^"]*(?:mail|correo)[^"]*"\s*>([^<]*)</i);
  const v = m?.[1]?.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
  return v ? v.toLowerCase() : null;
}

/** Lee el XML autorizado guardado del comprobante y devuelve el correo que quedó en él */
export async function correoAutorizado(tipo: number, id: number): Promise<string | null> {
  const { xmlAutorizado } = await import('./xmlGuardado');
  const [d] = await sql<{ xml_retornado: string | null; xml_retornado_gz: Uint8Array | null }[]>`
    select xml_retornado::text, xml_retornado_gz from documentos_electronicos
    where id_tipo_comprobante = ${tipo} and id_comprobante = ${id} and (xml_retornado is not null or xml_retornado_gz is not null)
    order by id desc limit 1`;
  try { return correoEnXml(xmlAutorizado(d?.xml_retornado, d?.xml_retornado_gz)); } catch { return null; }
}
