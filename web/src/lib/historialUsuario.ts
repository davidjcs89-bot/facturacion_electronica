import 'server-only';
import { sql } from './db';

/** Historial de cambios de cada usuario (nombre de usuario, estado, rol, empresa, correo y clave) */
export type CambioUsuario = { campo: string; antes: string | null; despues: string | null };
export const ESTADOS_USUARIO: Record<number, string> = { 0: 'Sin confirmar', 1: 'Activo', 2: 'Inactivo', 3: 'Eliminado' };
export const ROLES_USUARIO: Record<number, string> = { 1: 'Admin sistema', 2: 'Admin empresa' };

export async function registrarCambios(idUsuario: number, cambios: CambioUsuario[], por: string, extra: { motivo?: string | null; avisado?: boolean } = {}) {
  if (!cambios.length) return;
  try {
    await sql`insert into usuario_historial ${sql(cambios.map((c) => ({
      id_usuario: idUsuario, campo: c.campo, antes: c.antes, despues: c.despues,
      motivo: extra.motivo ?? null, por: por.slice(0, 100), avisado: !!extra.avisado,
    })))}`;
  } catch (e) {
    console.error('historial usuario', (e as Error).message); // el historial no debe impedir guardar
  }
}

/** Nombre de la empresa para mostrar en el historial */
export async function nombreEmpresa(id: number | null): Promise<string | null> {
  if (!id) return null;
  const [e] = await sql<{ n: string }[]>`select coalesce(nullif(nombre_comercial, ''), razon_social) n from emisor where id = ${id}`;
  return e?.n ?? `Empresa ${id}`;
}

/**
 * ¿Se puede borrar por completo este usuario? Solo si no tiene ningún registro:
 * su empresa no tiene comprobantes (o no tiene empresa), no tiene datos adicionales de clientes y nunca ha ingresado.
 * Devuelve los motivos que lo impiden (vacío = se puede borrar).
 */
export async function motivosParaNoBorrar(id: number, uidActual: number): Promise<string[]> {
  const [u] = await sql<{ id_rol: number; id_emisor: number | null; ultimo_ingreso: Date | null; datos: boolean; comprobantes: boolean }[]>`
    select u.id_rol, u.id_emisor, u.ultimo_ingreso,
      exists (select 1 from datos_adicionales_cliente d where d.id_usuario = u.id) datos,
      (u.id_emisor is not null and (
        exists (select 1 from factura x where x.id_emisor = u.id_emisor) or exists (select 1 from nota_credito x where x.id_emisor = u.id_emisor) or
        exists (select 1 from nota_debito x where x.id_emisior = u.id_emisor) or exists (select 1 from retencion x where x.id_emisor = u.id_emisor) or
        exists (select 1 from guia_remision x where x.id_emisor = u.id_emisor) or exists (select 1 from liquidacion_compra x where x.id_emisor = u.id_emisor) or
        exists (select 1 from proforma x where x.id_emisor = u.id_emisor) or exists (select 1 from pedido x where x.id_emisor = u.id_emisor) or
        exists (select 1 from compra x where x.id_emisor = u.id_emisor))) comprobantes
    from usuario u where u.id = ${id}`;
  if (!u) return ['Usuario no encontrado'];
  const m: string[] = [];
  if (id === uidActual) m.push('Es su propio usuario');
  if (u.id_rol === 1) m.push('Es administrador del sistema');
  if (u.comprobantes) m.push('Su empresa tiene comprobantes, compras, pedidos o proformas');
  if (u.datos) m.push('Tiene datos adicionales de clientes');
  if (u.ultimo_ingreso) m.push('Ya ingresó al sistema');
  return m;
}

/**
 * ¿Se puede dar de baja («Eliminar usuario»)? Solo usuarios sin registros: si su empresa tiene comprobantes,
 * compras, pedidos o proformas, no se elimina (para quitarle el acceso se pone en estado Inactivo).
 */
export async function motivoParaNoEliminar(id: number, uidActual: number): Promise<string | null> {
  if (id === uidActual) return 'Es su propio usuario';
  const motivos = await motivosParaNoBorrar(id, uidActual);
  if (motivos.includes('Su empresa tiene comprobantes, compras, pedidos o proformas')) {
    return 'Su empresa tiene comprobantes y registros. Para quitarle el acceso, cambie su Estado a «Inactivo» y guarde (se puede volver a activar cuando quiera).';
  }
  return null;
}
