'use client';
import { useActionState, useEffect, useState, startTransition } from 'react';
import { useRouter } from 'next/navigation';
import { registrarRecibida, type Estado } from './actions';

type Factura = { id: number; texto: string };

export function RegistrarRecibida({ idFactura, facturas, texto = 'Registrar retención recibida', primario = true }: { idFactura?: number; facturas?: Factura[]; texto?: string; primario?: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const [modo, setModo] = useState<'clave' | 'xml' | 'manual'>('clave');
  const [r, accion, pend] = useActionState<Estado, FormData>(registrarRecibida, {});
  const router = useRouter();
  useEffect(() => { if (r.ok) { router.refresh(); const t = setTimeout(() => setAbierto(false), 1500); return () => clearTimeout(t); } }, [r]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!abierto) return; const f = (e: KeyboardEvent) => e.key === 'Escape' && setAbierto(false); window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, [abierto]);
  return (
    <>
      <button type="button" className={`btn${primario ? ' primario' : ''}`} onClick={() => setAbierto(true)}>{texto}</button>
      {abierto && (
        <div className="excel-fondo" onClick={() => setAbierto(false)}>
          <section className="excel-ventana cb-ventana" role="dialog" aria-label="Registrar retención recibida" onClick={(e) => e.stopPropagation()}>
            <div className="excel-cab"><strong>Registrar retención recibida</strong><button type="button" className="btn" onClick={() => setAbierto(false)} aria-label="Cerrar">✕</button></div>
            <form className="cb-form" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => accion(fd)); }}>
              <input type="hidden" name="modo" value={modo} />
              {idFactura && <input type="hidden" name="id_factura" value={idFactura} />}
              <div className="cb-chips">
                {([['clave', 'Clave de acceso'], ['xml', 'Subir XML'], ['manual', 'A mano']] as const).map(([k, t]) => (
                  <button key={k} type="button" className={`cb-chip${modo === k ? ' on' : ''}`} onClick={() => setModo(k)}>{t}</button>))}
              </div>
              {modo === 'clave' && <div className="campo"><label>Clave de acceso (49 dígitos)</label><input name="clave" inputMode="numeric" autoFocus placeholder="La que viene en el correo o el PDF de la retención" /></div>}
              {modo === 'xml' && <div className="campo"><label>Archivo XML de la retención</label><input type="file" name="xml" accept=".xml,text/xml" /></div>}
              {modo !== 'manual' && <p className="muted chico" style={{ margin: 0 }}>Se comprueba que sea a nombre de su empresa{idFactura ? ' y de esta factura' : ' y se busca su factura'}.</p>}
              {modo === 'manual' && (
                <div className="cb-grid">
                  {!idFactura && <div className="campo cb-ancho"><label>Factura *</label><select name="id_factura" defaultValue=""><option value="" disabled>Elija la factura</option>{(facturas ?? []).map((f) => <option key={f.id} value={f.id}>{f.texto}</option>)}</select></div>}
                  <div className="campo"><label>N.º de la retención *</label><input name="numero" placeholder="001-001-000000001" /></div>
                  <div className="campo"><label>Fecha *</label><input type="date" name="fecha" /></div>
                  <div className="campo"><label>Renta: código</label><input name="codigo_renta" placeholder="312" /></div>
                  <div className="campo"><label>Renta: valor retenido</label><input name="renta" inputMode="decimal" placeholder="0,00" /></div>
                  <div className="campo"><label>IVA: porcentaje</label><select name="pct_iva" defaultValue="30">{[10, 20, 30, 50, 70, 100].map((p) => <option key={p} value={p}>{p} %</option>)}</select></div>
                  <div className="campo"><label>IVA: valor retenido</label><input name="iva" inputMode="decimal" placeholder="0,00" /></div>
                </div>
              )}
              {r.mensaje && <div className={`alerta ${r.ok ? 'ok' : 'error'}`}>{r.mensaje}{r.leida && <div className="chico">Retención {r.leida.numero}{r.leida.agente ? ` de ${r.leida.agente}` : ''} · renta ${r.leida.renta.toFixed(2)} · IVA ${r.leida.iva.toFixed(2)}</div>}</div>}
              <div className="cb-pie"><button type="button" className="btn" onClick={() => setAbierto(false)}>Cancelar</button><button className="btn primario" disabled={pend || r.ok}>{pend ? (modo === 'clave' ? 'Consultando al SRI…' : 'Guardando…') : 'Guardar'}</button></div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
