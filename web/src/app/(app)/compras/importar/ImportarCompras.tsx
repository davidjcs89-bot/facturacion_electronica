'use client';
import { useActionState, useEffect, useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { leerXmls, guardarCompra, type Lectura, type Archivo, type LineaCompra } from './acciones';
import { ivaDeLinea } from '../_comun/iva';
import { BuscadorProducto } from '@/components/comprobante/BuscadorProducto';
import { money } from '@/lib/formato';

type Bodega = { id: number; nombre: string };
type Iva = { id: number; descripcion: string; porcentaje: number };
type LineaUI = LineaCompra & { cantidadXml: number; prodTexto: string; pvManual: boolean; buscar?: boolean; por?: 'recordado' | 'codigo' };

const ESTADOS: Record<Archivo['estado'] | 'guardada', [string, string]> = {
  lista: ['Lista', 'b-nuevo'], importada: ['Ya importada', 'b-ejemplo'], ajena: ['No es suya', 'b-error'], error: ['Error', 'b-error'], guardada: ['Guardada', 'b-existe'],
};
const MARGENES = [['40', 'Costo + 40 %'], ['30', 'Costo + 30 %'], ['50', 'Costo + 50 %'], ['100', 'Costo + 100 %'], ['0', 'Igual al costo']];

export function ImportarCompras({ bodegas, ivas }: { bodegas: Bodega[]; ivas: Iva[] }) {
  const [lectura, leer, leyendo] = useActionState<Lectura, FormData>(leerXmls, {});
  const [guardadas, setGuardadas] = useState<Record<number, number>>({});
  const [sel, setSel] = useState<number | null>(null);
  const archivos = lectura.archivos ?? [];

  // Al leer: abrir la primera lista
  useEffect(() => {
    setGuardadas({});
    const i = (lectura.archivos ?? []).findIndex((a) => a.estado === 'lista');
    setSel(i >= 0 ? i : null);
  }, [lectura]);

  function siguiente(desde: number, id: number) {
    const g = { ...guardadas, [desde]: id };
    setGuardadas(g);
    const i = archivos.findIndex((a, k) => a.estado === 'lista' && g[k] == null);
    setSel(i >= 0 ? i : null);
  }

  return (
    <>
      <form action={leer} className="card">
        <h2>1. Archivos XML de las facturas del proveedor</h2>
        <div className="excel-drop">
          <b>Elija uno o varios XML autorizados, o un .zip con varios</b>
          <span className="muted chico">Descargados del SRI o recibidos por correo · máximo 50 por vez</span>
          <label className="btn primario" style={{ cursor: 'pointer' }}>
            {leyendo ? 'Leyendo…' : 'Elegir archivos'}
            <input type="file" name="archivos" multiple accept=".xml,.zip,text/xml,application/zip" hidden
              onChange={(e) => { if (e.target.files?.length) e.target.form?.requestSubmit(); }} />
          </label>
        </div>
        {lectura.mensaje && <div className="alerta error" style={{ marginTop: 8 }}>{lectura.mensaje}</div>}
        {archivos.length > 0 && (
          <div className="xml-lista">
            {archivos.map((a, i) => {
              const est = guardadas[i] != null ? 'guardada' : a.estado;
              return (
                <button type="button" key={i} className={`xml-item${sel === i ? ' sel' : ''}`} disabled={a.estado !== 'lista' || guardadas[i] != null} onClick={() => setSel(i)}>
                  <span className="xml-nombre">📄 {a.nombre}
                    <small>{a.factura ? `${a.factura.razonSocial} · ${a.factura.numero} · ${a.factura.detalles.length} artículos · $${money(a.factura.total)}` : ''}</small>
                    {a.mensaje && <small className={a.estado === 'ajena' || a.estado === 'error' ? 'rojo' : ''}>{a.mensaje}</small>}
                    {guardadas[i] != null && <small><Link href={`/compras/${guardadas[i]}`}>Ver compra N.º {guardadas[i]}</Link></small>}
                  </span>
                  <span className={`imp-badge ${ESTADOS[est][1]}`}>{ESTADOS[est][0]}</span>
                </button>
              );
            })}
          </div>
        )}
      </form>
      {sel != null && archivos[sel]?.factura && (
        <EditorCompra key={sel} archivo={archivos[sel]} bodegas={bodegas} ivas={ivas} onGuardada={(id) => siguiente(sel, id)} />
      )}
      {archivos.length > 0 && sel == null && Object.keys(guardadas).length > 0 && (
        <div className="alerta ok">Listo: {Object.keys(guardadas).length} {Object.keys(guardadas).length === 1 ? 'compra guardada' : 'compras guardadas'}. <Link href="/compras">Ver compras</Link></div>
      )}
    </>
  );
}

function EditorCompra({ archivo, bodegas, ivas, onGuardada }: { archivo: Archivo; bodegas: Bodega[]; ivas: Iva[]; onGuardada: (id: number) => void }) {
  const f = archivo.factura!;
  const [numero, setNumero] = useState(f.numero);
  const [fecha, setFecha] = useState(f.fechaEmision);
  const [proveedor, setProveedor] = useState(f.razonSocial);
  const [bodega, setBodega] = useState(bodegas[0]?.id ?? 0);
  const [margen, setMargen] = useState('40');
  const [actualizar, setActualizar] = useState(false);
  const [porPagar, setPorPagar] = useState(false);
  const [error, setError] = useState('');
  const [guardando, empezar] = useTransition();
  const pct = (id: number) => ivas.find((i) => i.id === id)?.porcentaje ?? 0;
  const conMargen = (costo: number, m: string) => Math.round(costo * (1 + Number(m) / 100) * 100) / 100;

  const [lineas, setLineas] = useState<LineaUI[]>(() => f.detalles.map((d, k) => {
    const en = archivo.enlaces?.[k] ?? null;
    const costo = d.precioUnitario;
    return {
      codigoProveedor: d.codigo, descripcion: d.descripcion, cantidad: d.cantidad, cantidadXml: d.cantidad, costo, descuento: d.descuento,
      ivaId: ivaDeLinea(d.impuestos) ?? en?.ivaId ?? 101,
      idProducto: en?.idProducto ?? null, prodTexto: en ? `${en.codigo} · ${en.nombre}` : '', por: en?.por,
      codigoNuevo: d.codigo.slice(0, 25), precioVenta: en ? en.precio : conMargen(costo, '40'), pvManual: !!en,
    };
  }));
  const upd = (i: number, c: Partial<LineaUI>) => setLineas((ls) => ls.map((l, k) => (k === i ? { ...l, ...c } : l)));
  useEffect(() => { setLineas((ls) => ls.map((l) => (l.pvManual ? l : { ...l, precioVenta: conMargen(l.costo, margen) }))); }, [margen]);

  const tot = useMemo(() => {
    let sub = 0, iva = 0;
    for (const l of lineas) { const b = Math.round((l.cantidad * l.costo - l.descuento) * 100) / 100; sub += b; iva += Math.round(b * pct(l.ivaId)) / 100; }
    return { sub, iva, total: Math.round((sub + iva) * 100) / 100 };
  }, [lineas]); // eslint-disable-line react-hooks/exhaustive-deps
  const difiere = Math.abs(tot.total - f.total) > 0.02;
  const decimales = lineas.filter((l) => !Number.isInteger(l.cantidad)).length;
  const nuevos = lineas.filter((l) => !l.idProducto).length;

  function guardar() {
    setError('');
    empezar(async () => {
      const r = await guardarCompra({
        claveAcceso: f.claveAcceso, numero, fecha, ruc: f.ruc, razonSocial: proveedor, dirMatriz: f.dirMatriz, bodega, actualizarExistentes: actualizar, porPagar, sri: { especial: f.contribuyenteEspecial ?? "", agente: f.agenteRetencion ?? "", rimpe: f.contribuyenteRimpe ?? "" },
        lineas: lineas.map(({ codigoProveedor, descripcion, cantidad, costo, descuento, ivaId, idProducto, codigoNuevo, precioVenta }) =>
          ({ codigoProveedor, descripcion, cantidad, costo, descuento, ivaId, idProducto, codigoNuevo, precioVenta })),
      });
      if (r.ok && r.id) onGuardada(r.id); else setError(r.mensaje);
    });
  }

  return (
    <div className="card">
      <h2>2. Revisar y corregir · {archivo.nombre}</h2>
      <div className="form-grid">
        <div className="campo ancho"><label>Proveedor (RUC {f.ruc})</label><input value={proveedor} onChange={(e) => setProveedor(e.target.value)} maxLength={200} /></div>
        <div className="campo"><label>N.º de factura</label><input value={numero} onChange={(e) => setNumero(e.target.value)} maxLength={20} /></div>
        <div className="campo"><label>Fecha</label><input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></div>
        <div className="campo"><label>Bodega de ingreso</label><select value={bodega} onChange={(e) => setBodega(Number(e.target.value))}>{bodegas.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}</select></div>
        <div className="campo"><label>Precio de venta de los nuevos</label><select value={margen} onChange={(e) => setMargen(e.target.value)}>{MARGENES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></div>
        <div className="campo ancho check"><input type="checkbox" id="act" checked={actualizar} onChange={(e) => setActualizar(e.target.checked)} />
          <label htmlFor="act">Cambiar también el precio de venta de los artículos que ya tengo (el costo se actualiza siempre)</label></div>
        <div className="campo ancho check"><input type="checkbox" id="pp" checked={porPagar} onChange={(e) => setPorPagar(e.target.checked)} />
          <label htmlFor="pp">Queda por pagar al proveedor (aparece en Contabilidad › Por pagar)</label></div>
      </div>

      <div className="xml-lineas">
        {lineas.map((l, i) => {
          const base = l.cantidad * l.costo - l.descuento;
          return (
            <div key={i} className="xml-linea">
              <div className="xml-l-cab">
                <span className="muted chico">{i + 1}. Código del proveedor <b>{l.codigoProveedor}</b></span>
                <button type="button" className="btn chico peligro" onClick={() => setLineas(lineas.filter((_, k) => k !== i))} disabled={lineas.length === 1}>Quitar</button>
              </div>
              <div className="xml-l-campos">
                <div className="campo xml-desc"><label>Descripción</label><input value={l.descripcion} onChange={(e) => upd(i, { descripcion: e.target.value })} maxLength={300} /></div>
                <div className="campo"><label>Cantidad</label><input type="number" inputMode="numeric" min={1} step={1} value={l.cantidad}
                  className={Number.isInteger(l.cantidad) ? '' : 'xml-mal'} onChange={(e) => upd(i, { cantidad: Number(e.target.value) })} /></div>
                <div className="campo"><label>Precio de compra (sin IVA)</label><input type="number" inputMode="decimal" min={0} step="0.0001" value={l.costo}
                  onChange={(e) => { const costo = Number(e.target.value) || 0; upd(i, { costo, ...(l.pvManual ? {} : { precioVenta: conMargen(costo, margen) }) }); }} /></div>
                <div className="campo"><label>Descuento $</label><input type="number" inputMode="decimal" min={0} step="0.01" value={l.descuento} onChange={(e) => upd(i, { descuento: Number(e.target.value) || 0 })} /></div>
                <div className="campo"><label>IVA</label><select value={l.ivaId} onChange={(e) => upd(i, { ivaId: Number(e.target.value) })}>{ivas.map((v) => <option key={v.id} value={v.id}>{v.descripcion}</option>)}</select></div>
                <div className="campo"><label>Subtotal</label><div className="xml-sub">${money(base)}</div></div>
              </div>
              {!Number.isInteger(l.cantidad) && (
                <div className="alerta aviso chico">El XML trae {String(l.cantidadXml).replace('.', ',')}: el sistema maneja cantidades enteras. Escriba la cantidad en unidades enteras (por ejemplo, centímetros en vez de metros) y ajuste el precio de compra.</div>
              )}
              <div className="xml-l-prod">
                {l.idProducto ? (
                  <span><span className="imp-badge b-existe">{l.por === 'recordado' ? 'Enlazado (recordado)' : 'Enlazado'}</span> <b>{l.prodTexto}</b></span>
                ) : (
                  <span className="xml-nuevo"><span className="imp-badge b-nuevo">Nuevo</span> Código
                    <input value={l.codigoNuevo} maxLength={25} onChange={(e) => upd(i, { codigoNuevo: e.target.value })} /></span>
                )}
                <span className="xml-acc">
                  {l.buscar ? (
                    <span className="xml-buscar"><BuscadorProducto placeholder="Buscar mi artículo…" onElegir={(p) => upd(i, { idProducto: p.id, prodTexto: `${p.codigo} · ${p.nombre}`, precioVenta: Number(p.precio), pvManual: true, buscar: false, por: undefined })} />
                      <button type="button" className="btn chico" onClick={() => upd(i, { buscar: false })}>Cancelar</button></span>
                  ) : (
                    <>
                      <button type="button" className="btn chico" onClick={() => upd(i, { buscar: true })}>{l.idProducto ? 'Cambiar' : 'Enlazar con uno mío'}</button>
                      {l.idProducto && <button type="button" className="btn chico" onClick={() => upd(i, { idProducto: null, prodTexto: '', pvManual: false, precioVenta: conMargen(l.costo, margen) })}>Crear como nuevo</button>}
                    </>
                  )}
                </span>
                <div className="campo xml-pv"><label>Precio de venta (sin IVA){l.idProducto && !actualizar ? ' · no se cambia' : ''}</label>
                  <input type="number" inputMode="decimal" min={0} step="0.0001" value={l.precioVenta} disabled={!!l.idProducto && !actualizar}
                    onChange={(e) => upd(i, { precioVenta: Number(e.target.value) || 0, pvManual: true })} /></div>
              </div>
            </div>
          );
        })}
      </div>

      <table className="totales" style={{ width: '100%', marginTop: 12 }}><tbody>
        <tr><td>Subtotal</td><td className="derecha">{money(tot.sub)}</td></tr>
        <tr><td>IVA</td><td className="derecha">{money(tot.iva)}</td></tr>
        <tr className="total"><td>Total</td><td className="derecha">${money(tot.total)}</td></tr>
      </tbody></table>
      {difiere && <div className="alerta aviso">El total con sus cambios (${money(tot.total)}) es distinto al de la factura del proveedor (${money(f.total)}).</div>}
      {error && <div className="alerta error">{error}</div>}
      <div className="xml-pie">
        <span className="muted chico">{lineas.length} artículos · {nuevos} nuevos · {lineas.length - nuevos} enlazados</span>
        <button type="button" className="btn primario" disabled={guardando || decimales > 0 || !bodega} onClick={guardar}>
          {guardando ? 'Guardando…' : decimales ? `Corrija ${decimales} ${decimales === 1 ? 'cantidad' : 'cantidades'} con decimales` : 'Guardar compra e ingresar al inventario'}
        </button>
      </div>
    </div>
  );
}
