import Link from 'next/link';
import { Cabecera } from '@/components/ui';
import { hoyEcuadorISO } from '@/lib/formato';
import { planCuentas } from '@/lib/contabilidad';
import { CUENTAS_AUTO, cuentasAuto, articulosSinCosto, alertasCosto, desdeContable } from '@/lib/asientos';
import { NavLibros, conContabilidad } from '../libros/comun';
import { guardarCuentaAuto } from '../libros/actions';
import { AsientoManual } from '../libros/AsientoManual';
import { Reprocesar, SelectAuto } from './Cliente';

export const dynamic = 'force-dynamic';

export default async function Cuentas() {
  const { e, bloqueo } = await conContabilidad();
  if (bloqueo) return bloqueo;
  const [plan, c, sinCosto, alertas, desde] = await Promise.all([planCuentas(e), cuentasAuto(e), articulosSinCosto(e), alertasCosto(e), desdeContable(e)]);
  const hoy = hoyEcuadorISO();
  const detalle = plan.filter((x) => x.codigo.length >= 5);
  return (
    <>
      <Cabecera titulo="Cuentas de los asientos automáticos" sub="Qué cuenta usa cada tipo de movimiento. Vienen configuradas con el plan de la Superintendencia; el contador puede cambiarlas." />
      <NavLibros activo="/contabilidad/cuentas" />
      <div className="card cb-mapa">
        {CUENTAS_AUTO.map((x) => (
          <form key={x.clave} action={guardarCuentaAuto} className="cb-fila">
            <input type="hidden" name="clave" value={x.clave} />
            <span>{x.texto}{c[x.clave] !== x.codigo && <span className="cb-propia">cambiada</span>}</span>
            <SelectAuto valor={c[x.clave]} opciones={detalle.map((p) => ({ codigo: p.codigo, nombre: p.nombre }))} />
          </form>
        ))}
        <p className="muted chico" style={{ marginBottom: 0 }}>Los gastos usan la cuenta de su categoría (se cambia en Plan de cuentas). Los cambios valen para los asientos nuevos; para aplicarlos a los anteriores use «Reprocesar».</p>
      </div>
      <div className="card">
        <h2>Costo de ventas</h2>
        <p style={{ marginTop: 0 }}>Se calcula <b>al vender, con el costo de cada artículo</b>: cada factura carga costo de ventas y baja el inventario. Si corrige costos, reprocese el periodo.</p>
        {(alertas.sinCosto > 0 || alertas.negativos > 0) && (
          <div className="alerta aviso" id="sin-costo">
            {alertas.sinCosto > 0 && <><b>{alertas.sinCosto} artículos vendidos sin costo</b> (su costo de ventas quedó en cero). </>}
            {alertas.negativos > 0 && <><b>{alertas.negativos} artículos con existencia negativa</b>: <Link href="/inventario-revision">revisar el inventario</Link>.</>}
          </div>
        )}
        {sinCosto.length > 0 && (
          <div className="tabla-wrap"><table className="tabla tarjetas">
            <thead><tr><th>Código</th><th>Artículo</th><th className="num">Unidades vendidas</th><th /></tr></thead>
            <tbody>{sinCosto.map((a) => (
              <tr key={a.id}><td data-r="sub">{a.codigo}</td><td data-r="titulo">{a.nombre}</td><td className="num" data-r="extra" data-p="Vendidas: ">{a.vendidos}</td>
                <td data-r="acciones"><Link className="btn chico" href={`/productos/${a.id}`}>Poner costo</Link></td></tr>))}
            </tbody></table></div>
        )}
        <Reprocesar desde={desde ?? hoy.slice(0, 5) + '01-01'} hasta={hoy} />
      </div>
      <div className="card">
        <h2>Asiento de apertura</h2>
        <p className="muted chico" style={{ marginTop: 0 }}>Saldos con los que empieza la contabilidad (bancos, clientes, proveedores, inventario, capital…) al día anterior del {desde?.split('-').reverse().join('/') ?? 'inicio'}. Se registra como un asiento manual del tipo «Apertura».</p>
        <AsientoManual cuentas={plan} hoy={desde ?? hoy} apertura />
      </div>
    </>
  );
}
