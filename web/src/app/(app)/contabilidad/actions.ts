'use server';
import { revalidatePath } from 'next/cache';
import { requerirEmisor } from '@/lib/auth';
import { sql } from '@/lib/db';
import { FORMAS, CONT } from '@/lib/contabilidad';

export type Estado = { ok?: boolean; mensaje?: string };
const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** Solo las empresas con la contabilidad activada por el administrador */
async function requerirContabilidad() {
  const s = await requerirEmisor();
  const [e] = await sql<{ cont_estado: number }[]>`select cont_estado from emisor where id = ${s.emisorId}`;
  if (e?.cont_estado !== CONT.ACTIVA) throw new Error('La contabilidad no está activada para esta empresa');
  return s;
}
const dinero = (v: FormDataEntryValue | null) => Math.round(Number(String(v ?? '').replace(',', '.')) * 100) / 100;

export async function guardarGasto(_p: Estado, form: FormData): Promise<Estado> {
  const s = await requerirContabilidad();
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
  const s = await requerirContabilidad();
  await sql`update gasto set anulado = true where id = ${Number(form.get('id'))} and id_emisor = ${s.emisorId}`;
  revalidatePath('/contabilidad');
}

export async function crearCategoria(_p: Estado, form: FormData): Promise<Estado> {
  const s = await requerirContabilidad();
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
  const s = await requerirContabilidad();
  await sql`update categoria_gasto set activa = false where id = ${Number(form.get('id'))} and id_emisor = ${s.emisorId}`;
  revalidatePath('/contabilidad');
}

export async function registrarCobro(_p: Estado, form: FormData): Promise<Estado> {
  const s = await requerirContabilidad();
  const factura = Number(form.get('id_factura'));
  const valor = dinero(form.get('valor'));
  const fecha = String(form.get('fecha') ?? '');
  const forma = String(form.get('forma') ?? '');
  if (!(valor > 0)) return { mensaje: 'El valor debe ser mayor a cero' };
  if (!ISO.test(fecha) || !FORMAS.includes(forma)) return { mensaje: 'Revise la fecha y la forma de cobro' };
  const [f] = await sql<{ saldo: number }[]>`
    select ((select coalesce(sum(valor), 0) from detalle_pago_factura where id_factura = f.id and coalesce(plazo, 0) > 0)
      - (select coalesce(sum(valor), 0) from cobro where id_factura = f.id)
      - (select coalesce(sum(renta + iva), 0) from retencion_recibida r where r.id_factura = f.id and not r.anulada))::float saldo
    from factura f where f.id = ${factura} and f.id_emisor = ${s.emisorId} and f.estado = 6`;
  if (!f) return { mensaje: 'Factura no válida' };
  if (valor > f.saldo + 0.004) return { mensaje: `El cobro supera el saldo ($${f.saldo.toFixed(2)})` };
  await sql`insert into cobro (id_emisor, id_factura, fecha, valor, forma, id_usuario) values (${s.emisorId}, ${factura}, ${fecha}::date, ${valor}, ${forma}, ${s.uid})`;
  revalidatePath('/contabilidad');
  return { ok: true, mensaje: 'Cobro registrado' };
}

export async function registrarPago(_p: Estado, form: FormData): Promise<Estado> {
  const s = await requerirContabilidad();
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

/* ===== Solicitud de activación (la empresa) ===== */
export async function solicitarContabilidad(_p: Estado, form: FormData): Promise<Estado> {
  const s = await requerirEmisor();
  const comentario = String(form.get('comentario') ?? '').trim().slice(0, 300) || null;
  const [e] = await sql<{ cont_estado: number; ruc: string; razon_social: string }[]>`select cont_estado, ruc, razon_social from emisor where id = ${s.emisorId}`;
  if (e.cont_estado === CONT.ACTIVA) return { ok: true, mensaje: 'La contabilidad ya está activa' };
  await sql`update emisor set cont_estado = ${CONT.SOLICITADA}, cont_comentario = ${comentario}, cont_motivo = null, cont_fecha = now() where id = ${s.emisorId}`;
  const { enviarCorreo, registrarLog } = await import('@/lib/correo');
  await registrarLog(`Contabilidad: el emisor ${s.emisorId} ${e.razon_social} solicitó la activación`).catch(() => undefined);
  const admins = await sql<{ correo: string }[]>`select distinct lower(correo) correo from usuario where id_rol = 1 and estado = 1 and coalesce(correo, '') <> ''`;
  const esc = (t: string) => t.replace(/[<>&]/g, '');
  for (const a of admins) {
    await enviarCorreo(a.correo, `Solicitud de contabilidad: ${e.razon_social}`,
      `<p>La empresa <strong>${esc(e.razon_social)}</strong> (RUC ${esc(e.ruc)}) solicitó activar la contabilidad.</p>` +
      (comentario ? `<p>Comentario: ${esc(comentario)}</p>` : '') + `<p>Apruébela o recházela en Administración › Contabilidad por empresa.</p>`).catch(() => undefined);
  }
  revalidatePath('/', 'layout');
  return { ok: true, mensaje: 'Solicitud enviada' };
}

export async function cancelarSolicitud() {
  const s = await requerirEmisor();
  await sql`update emisor set cont_estado = ${CONT.SIN}, cont_fecha = now() where id = ${s.emisorId} and cont_estado = ${CONT.SOLICITADA}`;
  revalidatePath('/', 'layout');
}

/* ===== Plan de cuentas ===== */
export async function crearSubcuenta(_p: Estado, form: FormData): Promise<Estado> {
  const s = await requerirContabilidad();
  const padre = String(form.get('padre') ?? '');
  const nombre = String(form.get('nombre') ?? '').trim().replace(/\s+/g, ' ').toUpperCase().slice(0, 200);
  if (nombre.length < 2) return { mensaje: 'Escriba el nombre de la subcuenta' };
  const [p] = await sql`select 1 from plan_cuenta where codigo = ${padre} and (id_emisor is null or id_emisor = ${s.emisorId})`;
  if (!p) return { mensaje: 'La cuenta principal no existe' };
  const hijos = await sql<{ codigo: string }[]>`select codigo from plan_cuenta where (id_emisor is null or id_emisor = ${s.emisorId})
    and codigo like ${padre + '__'}`;
  const usados = new Set(hijos.map((h) => h.codigo));
  let n = 1; while (usados.has(padre + String(n).padStart(2, '0'))) n++;
  if (n > 99) return { mensaje: 'Ya no hay códigos libres debajo de esta cuenta' };
  const codigo = padre + String(n).padStart(2, '0');
  await sql`insert into plan_cuenta (id_emisor, codigo, nombre, signo)
    select ${s.emisorId}, ${codigo}, ${nombre}, signo from plan_cuenta where codigo = ${padre} and (id_emisor is null or id_emisor = ${s.emisorId}) limit 1`;
  revalidatePath('/contabilidad');
  return { ok: true, mensaje: `Subcuenta ${codigo} creada` };
}

export async function quitarSubcuenta(form: FormData) {
  const s = await requerirContabilidad();
  const codigo = String(form.get('codigo') ?? '');
  const [h] = await sql`select 1 from plan_cuenta where id_emisor = ${s.emisorId} and codigo like ${codigo + '_%'}`;
  const [u] = await sql`select 1 from categoria_cuenta where id_emisor = ${s.emisorId} and codigo = ${codigo}`;
  if (h || u) return;
  await sql`delete from plan_cuenta where id_emisor = ${s.emisorId} and codigo = ${codigo}`;
  revalidatePath('/contabilidad');
}

export async function asignarCuenta(form: FormData) {
  const s = await requerirContabilidad();
  const cat = Number(form.get('id_categoria')), codigo = String(form.get('codigo') ?? '');
  const [c] = await sql`select 1 from categoria_gasto where id = ${cat} and (id_emisor is null or id_emisor = ${s.emisorId})`;
  const [p] = await sql`select 1 from plan_cuenta where codigo = ${codigo} and (id_emisor is null or id_emisor = ${s.emisorId})`;
  if (!c || !p) return;
  await sql`insert into categoria_cuenta (id_emisor, id_categoria, codigo) values (${s.emisorId}, ${cat}, ${codigo})
    on conflict (id_emisor, id_categoria) do update set codigo = excluded.codigo`;
  revalidatePath('/contabilidad');
}
