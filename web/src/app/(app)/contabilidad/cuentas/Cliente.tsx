'use client';
import { useActionState } from 'react';
import { reprocesarAsientos, type Estado } from '../libros/actions';

export function SelectAuto({ valor, opciones }: { valor: string; opciones: { codigo: string; nombre: string }[] }) {
  return (
    <select name="codigo" defaultValue={valor} onChange={(e) => e.currentTarget.form?.requestSubmit()}>
      {!opciones.some((o) => o.codigo === valor) && <option value={valor}>{valor}</option>}
      {opciones.map((o) => <option key={o.codigo} value={o.codigo}>{o.codigo} {o.nombre}</option>)}
    </select>
  );
}

export function Reprocesar({ desde, hasta }: { desde: string; hasta: string }) {
  const [r, accion, pend] = useActionState<Estado, FormData>(reprocesarAsientos, {});
  return (
    <form action={accion} className="cb-reproceso" onSubmit={(e) => { if (!confirm('Se borrarán y volverán a generar los asientos automáticos del periodo con los costos y cuentas actuales. Los asientos manuales no se tocan. ¿Continuar?')) e.preventDefault(); }}>
      <b>Reprocesar asientos automáticos</b>
      <div className="cb-grid">
        <div className="campo"><label>Desde</label><input type="date" name="desde" defaultValue={desde} /></div>
        <div className="campo"><label>Hasta</label><input type="date" name="hasta" defaultValue={hasta} /></div>
      </div>
      {r.mensaje && <div className={`alerta ${r.ok ? 'ok' : 'error'}`}>{r.mensaje}</div>}
      <button className="btn" disabled={pend}>{pend ? 'Reprocesando…' : 'Reprocesar'}</button>
    </form>
  );
}
