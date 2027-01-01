'use client';
import { useActionState } from 'react';
import { limpiarAhora } from './actions';

export function BotonLimpiar({ total }: { total: number }) {
  const [r, accion, pend] = useActionState(limpiarAhora, {} as { ok?: boolean; mensaje?: string });
  return (
    <form action={accion} className="card limpieza-form">
      <b>Borrar ahora ({total})</b>
      <p className="muted chico" style={{ margin: 0 }}>Se borra definitivamente cada emisor de la lista con todo lo suyo (borradores, contactos, artículos, usuarios, firma y logo). No se puede deshacer. Queda registrado en el log.</p>
      <div className="limpieza-fila">
        <input name="confirmar" placeholder="Escriba BORRAR" autoComplete="off" />
        <button className="btn peligro-lleno" disabled={pend || !total}>{pend ? 'Borrando…' : 'Borrar definitivamente'}</button>
      </div>
      {r.mensaje && <div className={`alerta ${r.ok ? 'ok' : 'error'}`}>{r.mensaje}</div>}
    </form>
  );
}
