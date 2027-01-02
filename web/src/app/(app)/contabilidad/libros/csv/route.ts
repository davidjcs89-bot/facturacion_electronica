import { NextResponse } from 'next/server';
import { sesionActual } from '@/lib/session';
import { estadoContabilidad, CONT } from '@/lib/contabilidad';
import { balance, mayor, estados } from '@/lib/libros';
import { csv } from '@/lib/reportes';

export const dynamic = 'force-dynamic';
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: Request) {
  const s = await sesionActual();
  if (!s?.emisorId) return NextResponse.json({ error: 'Sesión no válida' }, { status: 401 });
  const e = s.emisorId;
  if ((await estadoContabilidad(e)).estado !== CONT.ACTIVA) return NextResponse.json({ error: 'Contabilidad no activada' }, { status: 403 });
  const q = new URL(req.url).searchParams;
  const desde = ISO.test(q.get('desde') ?? '') ? q.get('desde')! : '2000-01-01';
  const hasta = ISO.test(q.get('hasta') ?? '') ? q.get('hasta')! : new Date().toISOString().slice(0, 10);
  const l = q.get('l');
  if (l === 'balance') {
    return csv([['codigo', 'Código'], ['nombre', 'Cuenta'], ['debe', 'Debe', true], ['haber', 'Haber', true], ['deudor', 'Saldo deudor', true], ['acreedor', 'Saldo acreedor', true]],
      await balance(e, desde, hasta), `balance-comprobacion-${desde}-${hasta}`);
  }
  if (l === 'mayor') {
    const c = String(q.get('c') ?? '').replace(/\D/g, '');
    const m = await mayor(e, c, desde, hasta);
    return csv([['fecha', 'Fecha'], ['numero', 'Asiento'], ['concepto', 'Detalle'], ['codigo', 'Cuenta'], ['debe', 'Debe', true], ['haber', 'Haber', true], ['saldo', 'Saldo', true]],
      [{ fecha: desde, numero: '', concepto: 'Saldo inicial', codigo: c, debe: null, haber: null, saldo: m.inicial }, ...m.movs], `mayor-${c}-${desde}-${hasta}`);
  }
  if (l === 'sf' || l === 'ri') {
    const r = await estados(e, hasta);
    const filas = (l === 'sf' ? r.sf : r.ri).map((f) => ({ codigo: f.codigo, nombre: f.nombre, valor: f.valor }));
    if (l === 'sf') filas.push({ codigo: r.resAnio >= 0 ? '30701' : '30702', nombre: 'RESULTADO DEL PERIODO', valor: r.resAnio });
    else filas.push({ codigo: '600', nombre: 'GANANCIA (PÉRDIDA) ANTES DE 15% A TRABAJADORES E IMPUESTO A LA RENTA', valor: Math.round((r.ingresos - r.gastos) * 100) / 100 });
    return csv([['codigo', 'Código SCVS'], ['nombre', 'Cuenta'], ['valor', 'Valor', true]], filas, `${l === 'sf' ? 'situacion-financiera' : 'resultados'}-${hasta}`);
  }
  return NextResponse.json({ error: 'Libro no válido' }, { status: 400 });
}
