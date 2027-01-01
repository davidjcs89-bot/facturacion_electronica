import { NextResponse } from 'next/server';
import { sesionActual } from '@/lib/session';
import {
  rango, listaFacturas, listaNotasCredito, listaCompras, listaRetenciones, resumen, periodosResumen, ventasPorMes,
  csv, MESES, TOPE_FILAS, type Columna, type FilaFactura, type FilaNC, type FilaCompra, type FilaRetencion,
} from '@/lib/reportes';

export const dynamic = 'force-dynamic';

const COL_FAC: Columna<FilaFactura>[] = [
  ['fecha', 'Fecha emisión'], ['numero', 'Número'], ['clave', 'Clave de acceso'], ['fecha_aut', 'Fecha autorización'],
  ['identificacion', 'Identificación'], ['cliente', 'Cliente'], ['correo', 'Correo'], ['forma_pago', 'Forma de pago'],
  ['base_iva', 'Base IVA', true], ['base_cero', 'Base 0%', true], ['base_otros', 'No objeto / exento', true], ['iva', 'IVA', true], ['total', 'Total', true],
];
const COL_NC: Columna<FilaNC>[] = [
  ['fecha', 'Fecha emisión'], ['numero', 'Número'], ['clave', 'Clave de acceso'], ['identificacion', 'Identificación'], ['cliente', 'Cliente'],
  ['factura', 'Factura modificada'], ['motivo', 'Motivo'], ['base', 'Base', true], ['iva', 'IVA', true], ['total', 'Total', true],
];
const COL_COM: Columna<FilaCompra>[] = [
  ['fecha', 'Fecha'], ['numero', 'Número'], ['identificacion', 'RUC / Cédula'], ['proveedor', 'Proveedor'],
  ['base', 'Base sin impuestos', true], ['iva', 'IVA', true], ['total', 'Total', true],
];
const COL_RET: Columna<FilaRetencion>[] = [
  ['fecha', 'Fecha emisión'], ['numero', 'Número'], ['clave', 'Clave de acceso'], ['identificacion', 'RUC / Cédula'], ['proveedor', 'Proveedor'],
  ['documentos', 'Documento sustento'], ['base_renta', 'Base renta', true], ['renta', 'Renta retenida', true],
  ['base_iva', 'Base IVA', true], ['iva', 'IVA retenido', true], ['total', 'Total retenido', true],
];

export async function GET(req: Request) {
  const s = await sesionActual();
  if (!s?.emisorId) return NextResponse.json({ error: 'Sesión no válida' }, { status: 401 });
  const e = s.emisorId;
  const u = new URL(req.url);
  const p = Object.fromEntries(u.searchParams.entries()) as Record<string, string | undefined>;
  const { desde, hasta } = rango(p);
  const q = (p.q ?? '').trim();
  const sufijo = `${desde}-a-${hasta}`;
  switch (p.tipo) {
    case 'facturas':
      return csv(COL_FAC, (await listaFacturas(e, desde, hasta, q, Number(p.fp) || 0)).slice(0, TOPE_FILAS), `facturas-autorizadas-${sufijo}`);
    case 'notas-credito':
      return csv(COL_NC, (await listaNotasCredito(e, desde, hasta, q)).slice(0, TOPE_FILAS), `notas-credito-${sufijo}`);
    case 'compras':
      return csv(COL_COM, (await listaCompras(e, desde, hasta, q)).slice(0, TOPE_FILAS), `compras-${sufijo}`);
    case 'retenciones':
      return csv(COL_RET, (await listaRetenciones(e, desde, hasta, q)).slice(0, TOPE_FILAS), `retenciones-${sufijo}`);
    case 'resumen': {
      const per = periodosResumen(p.mes, p.comp === 'mes' ? 'mes' : 'anio');
      const [a, b] = await Promise.all([resumen(e, per.actual.desde, per.actual.hasta), resumen(e, per.anterior.desde, per.anterior.hasta)]);
      const filas: { concepto: string; a: number; b: number }[] = [
        ['Facturas (cantidad)', a.fac_n, b.fac_n], ['Clientes atendidos', a.clientes, b.clientes],
        ['Base gravada con IVA', a.base_iva, b.base_iva], ['Base 0%', a.base_cero, b.base_cero], ['No objeto / exento', a.base_otros, b.base_otros],
        ['IVA cobrado', a.iva, b.iva], ['Total facturado', a.fac_total, b.fac_total],
        ['Notas de crédito (cantidad)', a.nc_n, b.nc_n], ['Notas de crédito base', a.nc_base, b.nc_base], ['Notas de crédito IVA', a.nc_iva, b.nc_iva],
        ['Notas de crédito total', a.nc_total, b.nc_total], ['Ventas netas', a.fac_total - a.nc_total, b.fac_total - b.nc_total],
        ['Compras (cantidad)', a.com_n, b.com_n], ['Compras base', a.com_base, b.com_base], ['Compras IVA', a.com_iva, b.com_iva], ['Compras total', a.com_total, b.com_total],
        ['Retenciones (cantidad)', a.ret_n, b.ret_n], ['Retención renta', a.ret_renta, b.ret_renta], ['Retención IVA', a.ret_iva, b.ret_iva],
      ].map(([concepto, x, y]) => ({ concepto: String(concepto), a: Number(x), b: Number(y) }));
      return csv([['concepto', 'Concepto'], ['a', `${per.actual.titulo} (${per.actual.desde} a ${per.actual.hasta})`, true], ['b', `${per.anterior.titulo} (${per.anterior.desde} a ${per.anterior.hasta})`, true]],
        filas, `resumen-${per.mes}`);
    }
    case 'anual': {
      const anio = Number(p.anio) || new Date().getFullYear();
      const contra = Number(p.contra) || anio - 1;
      const { actual, contra: prev } = await ventasPorMes(e, anio, contra);
      const filas = MESES.map((m, i) => ({ mes: m, a: actual[i].neto, na: actual[i].n, b: prev[i].neto, nb: prev[i].n }));
      return csv([['mes', 'Mes'], ['a', `Ventas netas ${anio}`, true], ['na', `Facturas ${anio}`], ['b', `Ventas netas ${contra}`, true], ['nb', `Facturas ${contra}`]],
        filas, `comparativo-${anio}-vs-${contra}`);
    }
    default:
      return NextResponse.json({ error: 'Reporte no válido' }, { status: 400 });
  }
}
