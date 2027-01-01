'use client';
import { useActionState } from 'react';
import { ajustarNegativos, asignarBodega, unirDuplicados, type Resultado } from './actions';

function Msg({ r }: { r: Resultado }) {
  return r.mensaje ? <div className={`alerta ${r.ok ? 'ok' : 'error'}`} style={{ marginTop: 8 }}>{r.mensaje}</div> : null;
}

export function AjustarNegativos({ id, texto }: { id?: number; texto: string }) {
  const [r, accion, pend] = useActionState<Resultado, FormData>(ajustarNegativos, {});
  return (
    <form action={accion} onSubmit={(e) => { if (!confirm(id ? '¿Poner este stock en 0?' : '¿Poner en 0 todos los stocks negativos?')) e.preventDefault(); }} style={{ display: 'inline' }}>
      {id && <input type="hidden" name="id" value={id} />}
      <button className={`btn${id ? ' chico' : ''}`} disabled={pend}>{pend ? 'Ajustando…' : texto}</button>
      {!id && <Msg r={r} />}
    </form>
  );
}

export function AsignarBodega({ bodegas }: { bodegas: { id: number; nombre: string }[] }) {
  const [r, accion, pend] = useActionState<Resultado, FormData>(asignarBodega, {});
  return (
    <form action={accion} className="inv-form">
      <select name="id_bodega" defaultValue={bodegas[0]?.id}>{bodegas.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}</select>
      <button className="btn primario" disabled={pend || !bodegas.length}>{pend ? 'Asignando…' : 'Registrar en esta bodega con stock 0'}</button>
      <Msg r={r} />
    </form>
  );
}

export function UnirDuplicados() {
  const [r, accion, pend] = useActionState<Resultado, FormData>(unirDuplicados, {});
  return (
    <form action={accion}>
      <button className="btn primario" disabled={pend}>{pend ? 'Uniendo…' : 'Unir sumando el stock'}</button>
      <Msg r={r} />
    </form>
  );
}
