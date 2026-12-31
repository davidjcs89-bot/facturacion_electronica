import 'server-only';
import { sql } from './db';

/**
 * Modo demostración: empresa sin firma electrónica. Los topes los aplica la base de datos (triggers, ver
 * supabase/0030_modo_demostracion.sql) para que ningún camino los salte; aquí está lo que se muestra y
 * los topes que no son de una tabla (Excel, correos).
 */
export const TOPES_DEMO = { contactos: 50, articulos: 50, facturas: 20, proformas: 10, pedidos: 10 } as const;
export const MAX_FILAS_EXCEL_DEMO = 20;

export async function enModoDemo(emisorId: number | null | undefined): Promise<boolean> {
  if (!emisorId) return false;
  const [f] = await sql`select 1 from firma_emisor where id_emisor = ${emisorId}`;
  return !f;
}

export async function usoDemo(emisorId: number) {
  const [u] = await sql<{ contactos: number; articulos: number; facturas: number; proformas: number; pedidos: number }[]>`
    select (select count(*) from clientes where id_emisor = ${emisorId})::int contactos,
      (select count(*) from producto where id_emisor = ${emisorId})::int articulos,
      (select count(*) from factura where id_emisor = ${emisorId})::int facturas,
      (select count(*) from proforma where id_emisor = ${emisorId})::int proformas,
      (select count(*) from pedido where id_emisor = ${emisorId})::int pedidos`;
  return u;
}

export const MENSAJE_CORREO_DEMO = 'Modo demostración: el envío de correos se activa al cargar su firma electrónica (Configuración › Emisor y firma).';
