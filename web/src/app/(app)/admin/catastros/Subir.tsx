'use client';
import { useActionState, useState, startTransition } from 'react';
import { cargarCatastro, type Lectura } from './actions';

export function SubirCatastro({ tipo, titulo }: { tipo: string; titulo: string }) {
  const [r, accion, pend] = useActionState<Lectura, FormData>(cargarCatastro, {});
  const [archivo, setArchivo] = useState('');
  const vista = r.total && !r.ok;
  return (
    <form className="cb-form" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => accion(fd)); }}>
      <input type="hidden" name="tipo" value={tipo} />
      {vista && <input type="hidden" name="confirmar" value="1" />}
      <label className="cb-drop">
        <input type="file" name="archivo" accept=".xlsx,.csv,.txt" onChange={(e) => setArchivo(e.target.files?.[0]?.name ?? '')} />
        {archivo ? <>📄 {archivo}</> : <>Toque para elegir el Excel de {titulo.toLowerCase()} del SRI</>}
      </label>
      {r.total != null && (
        <div className={`alerta ${r.ok ? 'ok' : 'info'}`}>
          <b>{r.total} RUC leídos</b> · {r.nuevos} nuevos · {r.salen} salen de la lista
          {r.ejemplo?.length ? <div className="chico muted">Ej.: {r.ejemplo.join(' · ')}</div> : null}
        </div>
      )}
      {r.mensaje && !r.total && <div className="alerta error">{r.mensaje}</div>}
      {!r.ok && <button className="btn primario" disabled={pend || !archivo}>{pend ? 'Leyendo…' : vista ? 'Confirmar carga' : 'Revisar archivo'}</button>}
    </form>
  );
}
