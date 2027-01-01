import { requerirEmisor } from '@/lib/auth';
import { sql } from '@/lib/db';
import { bodegas } from '@/lib/catalogos';
import { Cabecera, Alerta } from '@/components/ui';
import { ImportarCompras } from './ImportarCompras';

export default async function Importar() {
  const s = await requerirEmisor();
  const [bods, ivas] = await Promise.all([
    bodegas(s.emisorId),
    sql<{ id: number; descripcion: string; porcentaje: number }[]>`
      select id, descripcion, porcentaje::float porcentaje from porcentaje_impuesto_producto
      where id_impuesto in (1, 4) order by (id in (2, 3)), porcentaje desc, id`,
  ]);
  const activas = bods.filter((b) => b.activa).map((b) => ({ id: b.id, nombre: b.nombre }));
  return (
    <>
      <Cabecera titulo="Importar compras desde XML" sub="Registra la compra y el proveedor, enlaza cada artículo con los suyos y suma el stock" />
      {activas.length ? <ImportarCompras bodegas={activas} ivas={ivas} /> : <Alerta tipo="aviso">Primero cree una bodega activa.</Alerta>}
    </>
  );
}
