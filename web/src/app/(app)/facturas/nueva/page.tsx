import { requerirEmisor } from '@/lib/auth';
import { sql } from '@/lib/db';
import { puntosEmision, textoPunto } from '@/lib/catalogos';
import { hoyEcuadorISO } from '@/lib/formato';
import { Cabecera, Alerta } from '@/components/ui';
import { FormNuevaFactura } from './FormNuevaFactura';

export default async function NuevaFactura({ searchParams }: { searchParams: Promise<{ cliente?: string }> }) {
  const s = await requerirEmisor();
  const idCliente = Number((await searchParams).cliente) || 0;
  const [puntos, [cliente]] = await Promise.all([
    puntosEmision(s.emisorId),
    idCliente
      ? sql<{ id: number; nombre: string; identificacion: string }[]>`
          select id, nombre_cliente nombre, identificacion from clientes
          where id = ${idCliente} and (id_emisor = ${s.emisorId} or identificacion = '9999999999999')`
      : Promise.resolve([] as { id: number; nombre: string; identificacion: string }[]),
  ]);
  return (
    <>
      <Cabecera titulo="Nueva factura" sub="Paso 1 de 2: elija el cliente. En el siguiente paso agregará productos y la forma de pago." />
      {puntos.length === 0 ? (
        <Alerta tipo="aviso">Primero configure un punto de emisión en Configuración → Puntos de emisión.</Alerta>
      ) : (
        <FormNuevaFactura puntos={puntos.map((p) => ({ id: p.id, texto: textoPunto(p) }))} hoy={hoyEcuadorISO()} cliente={cliente ?? null} />
      )}
    </>
  );
}
