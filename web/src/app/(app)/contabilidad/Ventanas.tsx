'use client';
import { useActionState, useEffect, useState } from 'react';
import { guardarGasto, crearCategoria, quitarCategoria, registrarCobro, registrarPago, type Estado } from './actions';

const FORMAS = ['Efectivo', 'Transferencia', 'Tarjeta', 'Cheque', 'Débito bancario', 'Otro'];
const hoy = () => new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);

function Ventana({ titulo, onCerrar, children }: { titulo: string; onCerrar: () => void; children: React.ReactNode }) {
  useEffect(() => { const f = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar(); window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, [onCerrar]);
  return (
    <div className="excel-fondo" onClick={onCerrar}>
      <section className="excel-ventana cb-ventana" role="dialog" aria-label={titulo} onClick={(e) => e.stopPropagation()}>
        <div className="excel-cab"><strong>{titulo}</strong><button type="button" className="btn" onClick={onCerrar} aria-label="Cerrar">✕</button></div>
        {children}
      </section>
    </div>
  );
}

function useCerrarAlGuardar(r: Estado, cerrar: () => void) {
  useEffect(() => { if (r.ok) { const t = setTimeout(cerrar, 600); return () => clearTimeout(t); } }, [r, cerrar]);
}

export function NuevoGasto({ categorias }: { categorias: { id: number; nombre: string; propia: boolean }[] }) {
  const [abierto, setAbierto] = useState(false);
  const [cat, setCat] = useState(categorias[0]?.id ?? 0);
  const [r, accion, pend] = useActionState<Estado, FormData>(guardarGasto, {});
  const [rc, accionCat, pendCat] = useActionState<Estado, FormData>(crearCategoria, {});
  const [editarCats, setEditarCats] = useState(false);
  const cerrar = () => setAbierto(false);
  useCerrarAlGuardar(r, cerrar);
  return (
    <>
      <button type="button" className="btn primario" onClick={() => setAbierto(true)}>+ Nuevo gasto</button>
      {abierto && (
        <Ventana titulo="Nuevo gasto" onCerrar={cerrar}>
          <form action={accion} className="cb-form">
            <div className="campo"><label>Categoría</label>
              <div className="cb-chips">
                {categorias.map((c) => (
                  <button type="button" key={c.id} className={`cb-chip${cat === c.id ? ' on' : ''}`} onClick={() => setCat(c.id)}>{c.nombre}</button>
                ))}
                <button type="button" className="cb-chip cb-chip-mas" onClick={() => setEditarCats(!editarCats)}>{editarCats ? 'Listo' : '＋ / editar'}</button>
              </div>
              <input type="hidden" name="id_categoria" value={cat} />
            </div>
            <div className="cb-grid">
              <div className="campo cb-ancho"><label>Detalle</label><input name="detalle" maxLength={200} required placeholder="Ej.: Arriendo local enero" /></div>
              <div className="campo"><label>Valor $</label><input name="valor" inputMode="decimal" required placeholder="0,00" /></div>
              <div className="campo"><label>Fecha</label><input type="date" name="fecha" defaultValue={hoy()} required /></div>
              <div className="campo cb-ancho"><label>Forma de pago</label>
                <select name="forma" defaultValue="Transferencia">{FORMAS.map((f) => <option key={f}>{f}</option>)}<option value="Por pagar">Por pagar (aún no lo pago)</option></select>
              </div>
            </div>
            <p className="muted chico" style={{ margin: 0 }}>Si el gasto tiene factura, regístrelo mejor en Compras (importando el XML): así queda también el IVA.</p>
            {r.mensaje && <div className={`alerta ${r.ok ? 'ok' : 'error'}`}>{r.mensaje}</div>}
            <div className="cb-pie"><button type="button" className="btn" onClick={cerrar}>Cancelar</button><button className="btn primario" disabled={pend || !cat}>{pend ? 'Guardando…' : 'Guardar gasto'}</button></div>
          </form>
          {editarCats && (
            <div className="cb-cats">
              <b className="chico">Sus categorías</b>
              {categorias.filter((c) => c.propia).map((c) => (
                <form key={c.id} action={quitarCategoria} className="cb-cat-fila"><span>{c.nombre}</span><input type="hidden" name="id" value={c.id} /><button className="btn chico">Quitar</button></form>
              ))}
              <form action={accionCat} className="cb-cat-fila"><input name="nombre" placeholder="Nueva categoría" maxLength={60} /><button className="btn chico" disabled={pendCat}>Agregar</button></form>
              {rc.mensaje && <div className={`alerta ${rc.ok ? 'ok' : 'error'}`}>{rc.mensaje}</div>}
              <p className="muted chico" style={{ margin: 0 }}>Las categorías básicas del sistema no se pueden quitar.</p>
            </div>
          )}
        </Ventana>
      )}
    </>
  );
}

export function RegistrarCobro({ id, texto, saldo }: { id: number; texto: string; saldo: number }) {
  const [abierto, setAbierto] = useState(false);
  const [r, accion, pend] = useActionState<Estado, FormData>(registrarCobro, {});
  const cerrar = () => setAbierto(false);
  useCerrarAlGuardar(r, cerrar);
  return (
    <>
      <button type="button" className="btn chico" onClick={() => setAbierto(true)}>Registrar cobro</button>
      {abierto && (
        <Ventana titulo="Registrar cobro" onCerrar={cerrar}>
          <p className="muted chico" style={{ margin: 0 }}>{texto} · saldo ${saldo.toFixed(2)}</p>
          <form action={accion} className="cb-form">
            <input type="hidden" name="id_factura" value={id} />
            <div className="cb-grid">
              <div className="campo"><label>Valor cobrado $</label><input name="valor" inputMode="decimal" defaultValue={saldo.toFixed(2)} required /></div>
              <div className="campo"><label>Fecha</label><input type="date" name="fecha" defaultValue={hoy()} required /></div>
              <div className="campo cb-ancho"><label>Forma de cobro</label><select name="forma" defaultValue="Transferencia">{FORMAS.map((f) => <option key={f}>{f}</option>)}</select></div>
            </div>
            <p className="muted chico" style={{ margin: 0 }}>Puede registrar abonos parciales: el saldo queda pendiente.</p>
            {r.mensaje && <div className={`alerta ${r.ok ? 'ok' : 'error'}`}>{r.mensaje}</div>}
            <div className="cb-pie"><button type="button" className="btn" onClick={cerrar}>Cancelar</button><button className="btn primario" disabled={pend}>{pend ? 'Guardando…' : 'Guardar cobro'}</button></div>
          </form>
        </Ventana>
      )}
    </>
  );
}

export function RegistrarPago({ tipo, id, texto, saldo }: { tipo: string; id: number; texto: string; saldo: number }) {
  const [abierto, setAbierto] = useState(false);
  const [r, accion, pend] = useActionState<Estado, FormData>(registrarPago, {});
  const cerrar = () => setAbierto(false);
  useCerrarAlGuardar(r, cerrar);
  return (
    <>
      <button type="button" className="btn chico" onClick={() => setAbierto(true)}>Registrar pago</button>
      {abierto && (
        <Ventana titulo="Registrar pago" onCerrar={cerrar}>
          <p className="muted chico" style={{ margin: 0 }}>{texto} · saldo ${saldo.toFixed(2)}</p>
          <form action={accion} className="cb-form">
            <input type="hidden" name="tipo" value={tipo} /><input type="hidden" name="id" value={id} />
            <div className="cb-grid">
              <div className="campo"><label>Valor pagado $</label><input name="valor" inputMode="decimal" defaultValue={saldo.toFixed(2)} required /></div>
              <div className="campo"><label>Fecha</label><input type="date" name="fecha" defaultValue={hoy()} required /></div>
              <div className="campo cb-ancho"><label>Forma de pago</label><select name="forma" defaultValue="Transferencia">{FORMAS.map((f) => <option key={f}>{f}</option>)}</select></div>
            </div>
            {r.mensaje && <div className={`alerta ${r.ok ? 'ok' : 'error'}`}>{r.mensaje}</div>}
            <div className="cb-pie"><button type="button" className="btn" onClick={cerrar}>Cancelar</button><button className="btn primario" disabled={pend}>{pend ? 'Guardando…' : 'Guardar pago'}</button></div>
          </form>
        </Ventana>
      )}
    </>
  );
}
