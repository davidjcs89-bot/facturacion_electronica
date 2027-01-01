import 'server-only';
import { sql } from './db';
import { registrarLog } from './correo';

/**
 * Limpieza de datos sin uso (decidido 01/01/2027):
 * - Emisor: creado hace más de 3 meses, ningún usuario suyo entró en 3 meses, SIN comprobantes AUTORIZADOS
 *   y sin pagos de suscripción. Se borra definitivamente con todo lo suyo (función borrar_emisor_sin_uso,
 *   que vuelve a comprobar la condición y se niega si hay algo autorizado). Nunca el emisor 1 (sistema).
 * - Usuario sin empresa (no administrador) creado hace más de 3 meses que no entró en 3 meses.
 */
export type CandidatoEmisor = { id: number; ruc: string | null; nombre: string; estado: number; creado: string; ultimo: string | null; documentos: number; usuarios: number };

export async function emisoresSinUso(): Promise<CandidatoEmisor[]> {
  return sql<CandidatoEmisor[]>`
    select e.id, nullif(trim(e.ruc), '') ruc, coalesce(nullif(trim(e.razon_social), ''), nullif(trim(e.nombre_comercial), ''), '(sin nombre)') nombre, e.estado,
      to_char(e.fecha_creacion, 'DD/MM/YYYY') creado,
      to_char((select max(u.ultimo_ingreso) from usuario u where u.id_emisor = e.id), 'DD/MM/YYYY') ultimo,
      ((select count(*) from factura where id_emisor = e.id) + (select count(*) from nota_credito where id_emisor = e.id)
        + (select count(*) from retencion where id_emisor = e.id) + (select count(*) from compra where id_emisor = e.id)
        + (select count(*) from proforma where id_emisor = e.id) + (select count(*) from pedido where id_emisor = e.id))::int documentos,
      (select count(*) from usuario u where u.id_emisor = e.id)::int usuarios
    from emisor e
    where e.id <> 1
      and coalesce(e.fecha_creacion, '2000-01-01') < now() - interval '3 months'
      and not exists (select 1 from usuario u where u.id_emisor = e.id and u.ultimo_ingreso >= now() - interval '3 months')
      and not exists (select 1 from factura where id_emisor = e.id and estado = 6)
      and not exists (select 1 from nota_credito where id_emisor = e.id and estado = 6)
      and not exists (select 1 from nota_debito where id_emisior = e.id and estado = 6)
      and not exists (select 1 from retencion where id_emisor = e.id and estado = 6)
      and not exists (select 1 from guia_remision where id_emisor = e.id and estado = 6)
      and not exists (select 1 from liquidacion_compra where id_emisor = e.id and estado = 6)
      and not exists (select 1 from pago_suscripcion where id_emisor = e.id)
    order by e.id`;
}

export type CandidatoUsuario = { id: number; usuario: string; nombre: string; creado: string | null; ultimo: string | null };

export async function usuariosSinUso(): Promise<CandidatoUsuario[]> {
  return sql<CandidatoUsuario[]>`
    select u.id, u.nombre_usuario usuario, trim(coalesce(u.nombre, '') || ' ' || coalesce(u.apellido, '')) nombre,
      to_char(u.fecha_creacion, 'DD/MM/YYYY') creado, to_char(u.ultimo_ingreso, 'DD/MM/YYYY') ultimo
    from usuario u
    where u.id_emisor is null and u.id_rol <> 1
      and coalesce(u.fecha_creacion, '2000-01-01') < now() - interval '3 months'
      and (u.ultimo_ingreso is null or u.ultimo_ingreso < now() - interval '3 months')
    order by u.id`;
}

/** Borra definitivamente lo que cumple la condición. Cada emisor en su propia transacción: si uno falla, sigue con los demás. */
export async function ejecutarLimpieza(por: string) {
  const emisores = await emisoresSinUso();
  let borrados = 0;
  const errores: string[] = [];
  for (const e of emisores) {
    try {
      // Se recuerda el RUC: si se vuelve a registrar, entra sin días de prueba gratis
      if (e.ruc && /^\d{13}$/.test(e.ruc)) {
        await sql`insert into ruc_borrado (ruc, razon_social) values (${e.ruc}, ${e.nombre}) on conflict do nothing`.catch(() => undefined);
      }
      await sql`select borrar_emisor_sin_uso(${e.id})`;
      borrados++;
    } catch (err) {
      errores.push(`${e.id}: ${(err as Error).message}`);
    }
  }
  const usuarios = await usuariosSinUso();
  let usuBorrados = 0;
  for (const u of usuarios) {
    try {
      await sql.begin(async (tx) => {
        await tx`delete from aceptacion_legal where id_usuario = ${u.id}`;
        await tx`delete from codigos_seguridad where id_usuario = ${u.id}`;
        await tx`delete from usuario_historial where id_usuario = ${u.id}`;
        await tx`update datos_adicionales_cliente set id_usuario = null where id_usuario = ${u.id}`;
        await tx`delete from usuario where id = ${u.id} and id_emisor is null and id_rol <> 1`;
      });
      usuBorrados++;
    } catch (err) {
      errores.push(`usuario ${u.id}: ${(err as Error).message}`);
    }
  }
  await registrarLog(`Limpieza (${por}): ${borrados} emisores sin uso borrados [${emisores.map((e) => `${e.id} ${e.ruc ?? 'sin RUC'} ${e.nombre}`).join('; ')}], ${usuBorrados} usuarios sin empresa borrados${errores.length ? `. Errores: ${errores.join(' | ')}` : ''}`);
  return { borrados, usuBorrados, errores };
}
