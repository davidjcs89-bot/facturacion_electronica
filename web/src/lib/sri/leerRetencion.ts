import { XMLParser } from 'fast-xml-parser';

const parser = new XMLParser({ ignoreAttributes: true, removeNSPrefix: true, parseTagValue: false, trimValues: true,
  processEntities: { maxTotalExpansions: 5_000_000, maxExpandedLength: 50_000_000 } });
const lista = <T,>(x: T | T[] | undefined | null): T[] => (x == null ? [] : Array.isArray(x) ? x : [x]);
const num = (x: unknown) => Number(String(x ?? '0').replace(',', '.')) || 0;
const txt = (x: unknown) => (x == null ? '' : String(x).trim());
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export type LineaRet = { impuesto: 'renta' | 'iva' | 'isd'; codigo: string; base: number; porcentaje: number; valor: number; documento: string };
export type RetencionLeida = {
  ruc: string; razonSocial: string; numero: string; clave: string; fecha: string;
  sujeto: string; lineas: LineaRet[]; renta: number; iva: number; documentos: string[];
};

/** Lee el comprobante de retención (versión 1.0 o 2.0) que un cliente le emitió a la empresa */
export function leerRetencion(xml: string): RetencionLeida {
  const buscar = (nodo: unknown, prof = 0): Record<string, any> | null => { // eslint-disable-line @typescript-eslint/no-explicit-any
    if (nodo == null || prof > 6) return null;
    if (typeof nodo === 'string') return nodo.includes('<') ? buscar(parser.parse(nodo), prof + 1) : null;
    if (typeof nodo !== 'object') return null;
    const o = nodo as Record<string, unknown>;
    if (o.comprobanteRetencion && typeof o.comprobanteRetencion === 'object') return o.comprobanteRetencion as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    for (const k of ['autorizacion', 'comprobante', 'RespuestaAutorizacionComprobante', 'autorizaciones']) {
      const r = buscar(o[k], prof + 1);
      if (r) return r;
    }
    return null;
  };
  const raiz = buscar(parser.parse(xml.replace(/^\uFEFF/, '')));
  if (!raiz?.infoTributaria || !raiz?.infoCompRetencion) throw new Error('El archivo no es un comprobante de retención electrónico del SRI.');
  const it = raiz.infoTributaria, inf = raiz.infoCompRetencion;
  const tipo = (c: string): LineaRet['impuesto'] => (c === '1' ? 'renta' : c === '2' ? 'iva' : 'isd');
  const lineas: LineaRet[] = [];
  // Versión 1.0: <impuestos><impuesto>…</impuesto></impuestos>
  for (const x of lista(raiz.impuestos?.impuesto) as Record<string, unknown>[]) {
    lineas.push({ impuesto: tipo(txt(x.codigo)), codigo: txt(x.codigoRetencion), base: num(x.baseImponible), porcentaje: num(x.porcentajeRetener), valor: num(x.valorRetenido), documento: txt(x.numDocSustento) });
  }
  // Versión 2.0: <docsSustento><docSustento><retenciones><retencion>…
  for (const d of lista(raiz.docsSustento?.docSustento) as Record<string, any>[]) { // eslint-disable-line @typescript-eslint/no-explicit-any
    for (const x of lista(d.retenciones?.retencion) as Record<string, unknown>[]) {
      lineas.push({ impuesto: tipo(txt(x.codigo)), codigo: txt(x.codigoRetencion), base: num(x.baseImponible), porcentaje: num(x.porcentajeRetener), valor: num(x.valorRetenido), documento: txt(d.numDocSustento) });
    }
  }
  if (!lineas.length) throw new Error('La retención no tiene impuestos retenidos.');
  const [d, m, a] = txt(inf.fechaEmision).split('/');
  return {
    ruc: txt(it.ruc), razonSocial: txt(it.razonSocial).toUpperCase(),
    numero: `${txt(it.estab)}-${txt(it.ptoEmi)}-${txt(it.secuencial)}`, clave: txt(it.claveAcceso),
    fecha: a ? `${a}-${m.padStart(2, '0')}-${d.padStart(2, '0')}` : '',
    sujeto: txt(inf.identificacionSujetoRetenido),
    lineas, renta: r2(lineas.filter((l) => l.impuesto === 'renta').reduce((s, l) => s + l.valor, 0)),
    iva: r2(lineas.filter((l) => l.impuesto === 'iva').reduce((s, l) => s + l.valor, 0)),
    documentos: [...new Set(lineas.map((l) => l.documento.replace(/\D/g, '')).filter(Boolean))],
  };
}
