'use server';
import { revalidatePath } from 'next/cache';
import { requerirEmisor } from '@/lib/auth';
import { sql } from '@/lib/db';
import { FORMAS } from '@/lib/contabilidad';

export type Estado = { ok?: boolean; mensaje?: string };
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const dinero = (v: FormDataEntryValue | null) => Math.round(Number(String(v ?? '').replace(',', '.')) * 100) / 100;

export async function guardarGasto(_p: Estado, form: FormData): Promise<Estado> {
  const s = await requerirEmisor();
  const categoria = Number(form.get('id_categoria'));
  const detalle = String(form.get('detalle') ?? '').trim();
  const valor = dinero(form.get('valor'));
  const fecha = String(form.get('fecha') ?? '');
  const forma = String(form.get('forma') ?? '');
  const porPagar = forma === 'Por pagar';
  if (!detalle) return { mensaje: 'Escriba el detalle del gasto' };
  if (!(valor > 0)) return { mensaje: 'El valor debe ser mayor a cero' };
  if (!ISO.test(fecha)) return { mensaje: 'Fecha no válida' };
  if (!porPagar && !FORMAS.includes(forma)) return { mensaje: 'Forma de pago no válida' };
  const [c] = await sql`select 1 from categoria_gasto where id = ${categoria} and activa and (id_emisor is null or id_emisor = ${s.emisorId})`;
  if (!c) return { mensaje: 'Elija una categoría' };
  await sql`insert into gasto (id_emisor, fecha, id_categoria, detalle, valor, forma_pago, por_pagar, id_usuario)
    values (${s.emisorId}, ${fecha}::date, ${categoria}, ${detalle.slice(0, 200)}, ${valor}, ${porPagar ? 'Por pagar' : forma}, ${porPagar}, ${s.uid})`;
  revalidatePath('/contabilidad');
  return { ok: true, mensaje: 'Gasto guardado' };
}

export async function anularGasto(form: FormData) {
  const s = await requerirEmisor();
  await sql`update gasto set anulado = true where id = ${Number(form.get('id'))} and id_emisor = ${s.emisorId}`;
  revalidatePath('/contabilidad');
}

export async function crearCategoria(_p: Estado, form: FormData): Promise<Estado> {
  const s = await requerirEmisor();
  const nombre = String(form.get('nombre') ?? '').trim().replace(/\s+/g, ' ');
  if (nombre.length < 2) return { mensaje: 'Escriba el nombre de la categoría' };
  const [ya] = await sql<{ id: number; activa: boolean }[]>`
    select id, activa from categoria_gasto where (id_emisor is null or id_emisor = ${s.emisorId}) and lower(nombre) = lower(${nombre})`;
  if (ya?.activa) return { mensaje: 'Esa categoría ya existe' };
  if (ya) await sql`update categoria_gasto set activa = true where id = ${ya.id} and id_emisor = ${s.emisorId}`;
  else await sql`insert into categoria_gasto (id_emisor, nombre, orden) values (${s.emisorId}, ${nombre.slice(0, 60)}, 50)`;
  revalidatePath('/contabilidad');
  return { ok: true, mensaje: 'Categoría agregada' };
}

export async function quitarCategoria(form: FormData) {
  const s = await requerirEmisor();
  await sql`update categoria_gasto set activa = false where id = ${Number(form.get('id'))} and id_emisor = ${s.emisorId}`;
  revalidatePath('/contabilidad');
}

export async function registrarCobro(_p: Estado, form: FormData): Promise<Estado> {
  const s = await requerirEmisor();
  const factura = Number(form.get('id_factura'));
  const valor = dinero(form.get('valor'));
  const fecha = String(form.get('fecha') ?? '');
  const forma = String(form.get('forma') ?? '');
  if (!(valor > 0)) return { mensaje: 'El valor debe ser mayor a cero' };
  if (!ISO.test(fecha) || !FORMAS.includes(forma)) return { mensaje: 'Revise la fecha y la forma de cobro' };
  const [f] = await sql<{ saldo: number }[]>`
    select ((select coalesce(sum(valor), 0) from detalle_pago_factura where id_factura = f.id and coalesce(plazo, 0) > 0)
      - (select coalesce(sum(valor), 0) from cobro where id_factura = f.id))::float saldo
    from factura f where f.id = ${factura} and f.id_emisor = ${s.emisorId} and f.estado = 6`;
  if (!f) return { mensaje: 'Factura no válida' };
  if (valor > f.saldo + 0.004) return { mensaje: `El cobro supera el saldo ($${f.saldo.toFixed(2)})` };
  await sql`insert into cobro (id_emisor, id_factura, fecha, valor, forma, id_usuario) values (${s.emisorId}, ${factura}, ${fecha}::date, ${valor}, ${forma}, ${s.uid})`;
  revalidatePath('/contabilidad');
  return { ok: true, mensaje: 'Cobro registrado' };
}

export async function registrarPago(_p: Estado, form: FormData): Promise<Estado> {
  const s = await requerirEmisor();
  const tipo = String(form.get('tipo'));
  const id = Number(form.get('id'));
  const valor = dinero(form.get('valor'));
  const fecha = String(form.get('fecha') ?? '');
  const forma = String(form.get('forma') ?? '');
  if (!(valor > 0)) return { mensaje: 'El valor debe ser mayor a cero' };
  if (!ISO.test(fecha) || !FORMAS.includes(forma)) return { mensaje: 'Revise la fecha y la forma de pago' };
  const [x] = tipo === 'compra'
    ? await sql<{ saldo: number }[]>`select (total - coalesce((select sum(valor) from pago where id_compra = c.id), 0))::float saldo from compra c where id = ${id} and id_emisor = ${s.emisorId} and por_pagar`
    : await sql<{ saldo: number }[]>`select (valor - coalesce((select sum(valor) from pago where id_gasto = g.id), 0))::float saldo from gasto g where id = ${id} and id_emisor = ${s.emisorId} and por_pagar and not anulado`;
  if (!x) return { mensaje: 'Registro no válido' };
  if (valor > x.saldo + 0.004) return { mensaje: `El pago supera el saldo ($${x.saldo.toFixed(2)})` };
  await sql`insert into pago (id_emisor, id_compra, id_gasto, fecha, valor, forma, id_usuario)
    values (${s.emisorId}, ${tipo === 'compra' ? id : null}, ${tipo === 'compra' ? null : id}, ${fecha}::date, ${valor}, ${forma}, ${s.uid})`;
  revalidatePath('/contabilidad');
  return { ok: true, mensaje: 'Pago registrado' };
}
