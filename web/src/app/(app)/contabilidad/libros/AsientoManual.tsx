'use client';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { crearAsientoManual } from './actions';

type Cuenta = { codigo: string; nombre: string };
type L = { codigo: string; debe: string; haber: string };
const n = (v: string) => Math.round((Number(String(v).replace(',', '.')) || 0) * 100) / 100;
const $ = (v: number) => v.toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function AsientoManual({ cuentas, hoy, apertura = false }: { cuentas: Cuenta[]; hoy: string; apertura?: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const [clase, setClase] = useState(apertura ? 'Apertura' : 'Ajuste');
  const [fecha, setFecha] = useState(hoy);
  const [concepto, setConcepto] = useState(apertura ? 'Saldos iniciales' : '');
  const [lineas, setLineas] = useState<L[]>([{ codigo: '', debe: '', haber: '' }, { codigo: '', debe: '', haber: '' }]);
  const [msg, setMsg] = useState<{ ok?: boolean; mensaje?: string }>({});
  const [pend, start] = useTransition();
  const router = useRouter();
  const validas = useMemo(() => new Set(cuentas.map((c) => c.codigo)), [cuentas]);
  const d = lineas.reduce((a, l) => a + n(l.debe), 0), h = lineas.reduce((a, l) => a + n(l.haber), 0);
  const cuadra = Math.abs(d - h) < 0.005 && d > 0;
  const malas = lineas.filter((l) => l.codigo && !validas.has(l.codigo.split(' ')[0])).length;
  const cambiar = (i: number, k: keyof L, v: string) => setLineas((x) => x.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  useEffect(() => { if (!abierto) return; const f = (e: KeyboardEvent) => e.key === 'Escape' && setAbierto(false); window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, [abierto]);
  const guardar = () => start(async () => {
    const r = await crearAsientoManual({ fecha, clase, concepto, lineas: lineas.map((l) => ({ codigo: l.codigo.split(' ')[0], debe: n(l.debe), haber: n(l.haber) })) });
    setMsg(r);
    if (r.ok) { setLineas([{ codigo: '', debe: '', haber: '' }, { codigo: '', debe: '', haber: '' }]); setConcepto(''); router.refresh(); setTimeout(() => { setAbierto(false); setMsg({}); }, 700); }
  });
  return (
    <>
      <button type="button" className={`btn${apertura ? '' : ' primario'}`} onClick={() => setAbierto(true)}>{apertura ? 'Ingresar asiento de apertura' : '+ Asiento manual'}</button>
      {abierto && (
        <div className="excel-fondo" onClick={() => setAbierto(false)}>
          <section className="excel-ventana cb-ventana cb-asiento" role="dialog" aria-label="Asiento manual" onClick={(e) => e.stopPropagation()}>
            <div className="excel-cab"><strong>Asiento manual</strong><button type="button" className="btn" onClick={() => setAbierto(false)} aria-label="Cerrar">✕</button></div>
            <div className="cb-form">
              <div className="cb-grid">
                <div className="campo"><label>Fecha</label><input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></div>
                <div className="campo"><label>Tipo</label><select value={clase} onChange={(e) => setClase(e.target.value)}>{['Ajuste', 'Apertura', 'Depreciación', 'Provisión', 'Cierre'].map((c) => <option key={c}>{c}</option>)}</select></div>
                <div className="campo cb-ancho"><label>Concepto *</label><input value={concepto} onChange={(e) => setConcepto(e.target.value)} maxLength={300} placeholder="Ej.: depreciación equipo de computación diciembre" /></div>
              </div>
              <datalist id="cb-cuentas">{cuentas.map((c) => <option key={c.codigo} value={`${c.codigo} ${c.nombre}`} />)}</datalist>
              <div className="cb-lin cb-lin-cab muted chico"><span>Cuenta (escriba código o nombre)</span><span>Debe</span><span>Haber</span><span /></div>
              {lineas.map((l, i) => (
                <div key={i} className="cb-lin">
                  <input list="cb-cuentas" value={l.codigo} onChange={(e) => cambiar(i, 'codigo', e.target.value)} placeholder="Cuenta" className={l.codigo && !validas.has(l.codigo.split(' ')[0]) ? 'cb-mala' : ''} />
                  <input inputMode="decimal" value={l.debe} onChange={(e) => cambiar(i, 'debe', e.target.value)} placeholder="0,00" />
                  <input inputMode="decimal" value={l.haber} onChange={(e) => cambiar(i, 'haber', e.target.value)} placeholder="0,00" />
                  <button type="button" className="btn chico" aria-label="Quitar línea" onClick={() => setLineas((x) => x.length > 2 ? x.filter((_, j) => j !== i) : x)}>✕</button>
                </div>
              ))}
              <button type="button" className="btn chico" style={{ alignSelf: 'flex-start' }} onClick={() => setLineas((x) => [...x, { codigo: '', debe: '', haber: '' }])}>+ Línea</button>
              <div className={`cb-cuadre ${cuadra && !malas ? 'ok' : 'mal'}`}><span>Debe {$(d)} · Haber {$(h)}</span><b>{malas ? 'Hay cuentas que no existen' : cuadra ? '✔ Cuadra' : `Diferencia ${$(Math.abs(d - h))}`}</b></div>
              {msg.mensaje && <div className={`alerta ${msg.ok ? 'ok' : 'error'}`}>{msg.mensaje}</div>}
              <div className="cb-pie"><button type="button" className="btn" onClick={() => setAbierto(false)}>Cancelar</button>
                <button type="button" className="btn primario" disabled={!cuadra || !!malas || pend} onClick={guardar}>{pend ? 'Guardando…' : 'Guardar asiento'}</button></div>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
