'use client';
import { useActionState, useState } from 'react';
import { guardarCompraManual, anularCompra, type EstadoForm } from './actions';
import { BuscadorProducto } from '@/components/comprobante/BuscadorProducto';
import { SelectorCliente } from '@/components/comprobante/SelectorCliente';
import { money } from '@/lib/formato';

type Bodega = { id: number; nombre: string };

type Linea = { id_producto: number; codigo: string; nombre: string; cantidad: number; costo: number; iva: number };

export function CompraManual({ bodegas, hoy }: { bodegas: Bodega[]; hoy: string }) {
  const [e, act, pend] = useActionState<EstadoForm, FormData>(guardarCompraManual, {});
  const [lineas, setLineas] = useState<Linea[]>([]);
  const sub = lineas.reduce((a, l) => a + l.cantidad * l.costo, 0);
  const iva = lineas.reduce((a, l) => a + Math.round(l.cantidad * l.costo * l.iva) / 100, 0);
  const upd = (i: number, cambio: Partial<Linea>) => setLineas(lineas.map((x, k) => (k === i ? { ...x, ...cambio } : x)));
  return (
    <form action={act}>
      {e.mensaje && <div className="alerta error">{e.mensaje}</div>}
      <input type="hidden" name="lineas" value={JSON.stringify(lineas.map((l) => ({ id_producto: l.id_producto, cantidad: l.cantidad, costo: l.costo })))} />
      <div className="card">
        <div className="form-grid">
          <div className="campo"><label>N.º factura proveedor *</label><input name="numero" placeholder="001-001-000000123" maxLength={20} /></div>
          <div className="campo"><label>Fecha *</label><input type="date" name="fecha" defaultValue={hoy} /></div>
          <div className="campo"><label>Bodega *</label><select name="id_bodega">{bodegas.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}</select></div>
          <div className="campo check"><input type="checkbox" id="por_pagar" name="por_pagar" /><label htmlFor="por_pagar">Queda por pagar al proveedor</label></div>
          <div className="campo"><label>Clave de acceso / autorización</label><input name="clave" maxLength={100} /></div>
          <SelectorCliente inicial={null} tipo={4} etiqueta="Proveedor" />
        </div>
      </div>
      <div className="card">
        <h2>Productos</h2>
        <div className="filtros"><div className="campo busqueda"><label>Agregar producto</label>
          <BuscadorProducto onElegir={(p) => setLineas([...lineas, { id_producto: p.id, codigo: p.codigo, nombre: p.nombre, cantidad: 1, costo: 0, iva: Number(p.iva_pct) }])} />
        </div></div>
        {lineas.length > 0 && (
          <>
          <table className="tabla tarjetas">
            <thead><tr><th>Código</th><th>Producto</th><th className="num">Cantidad</th><th className="num">Costo unit. (sin IVA)</th><th className="num">Subtotal</th><th></th></tr></thead>
            <tbody>{lineas.map((l, i) => (
              <tr key={i}>
                <td data-r="ocultar">{l.codigo}</td><td data-r="titulo">{l.nombre}<div className="muted" style={{ fontWeight: 400, fontSize: 12 }}>{l.codigo}</div></td>
                <td className="num" data-r="campo" data-p="Cantidad"><input type="number" inputMode="numeric" min={1} step={1} value={l.cantidad} style={{ width: 80 }} onChange={(ev) => upd(i, { cantidad: Math.max(1, parseInt(ev.target.value || '1', 10)) })} /></td>
                <td className="num" data-r="campo" data-p="Costo unit. (sin IVA)"><input type="number" inputMode="decimal" min={0} step="0.0001" value={l.costo} style={{ width: 110 }} onChange={(ev) => upd(i, { costo: Number(ev.target.value) || 0 })} /></td>
                <td className="num" data-r="monto">{money(l.cantidad * l.costo)}</td>
                <td data-r="acciones"><button type="button" className="btn chico peligro" onClick={() => setLineas(lineas.filter((_, k) => k !== i))}>Quitar</button></td>
              </tr>))}
            </tbody>
          </table>
          <table className="totales" style={{ width: '100%', marginTop: 12 }}><tbody>
            <tr><td>Subtotal</td><td className="derecha">{money(sub)}</td></tr>
            <tr><td>IVA</td><td className="derecha">{money(iva)}</td></tr>
            <tr className="total"><td>Total</td><td className="derecha">${money(sub + iva)}</td></tr>
          </tbody></table>
          </>
        )}
      </div>
      <button className="btn primario" disabled={pend || !lineas.length}>{pend ? 'Guardando…' : 'Guardar compra'}</button>
    </form>
  );
}

export function BotonAnular({ id }: { id: number }) {
  const [e, act, pend] = useActionState<EstadoForm, FormData>(anularCompra, {});
  return (
    <form action={act}>
      {e.mensaje && <div className={`alerta ${e.ok ? 'ok' : 'error'}`}>{e.mensaje}</div>}
      <input type="hidden" name="id" value={id} />
      <button className="btn peligro" disabled={pend} onClick={(ev) => { if (!confirm('¿Anular la compra y descontar su stock?')) ev.preventDefault(); }}>Anular compra</button>
    </form>
  );
}
