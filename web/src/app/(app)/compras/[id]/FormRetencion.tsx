'use client';
import { useActionState } from 'react';
import { prepararRetencion, type Estado } from '../retencion';

type Op = { id: number; codigo: string; porcentaje: number; descripcion: string };

export function FormRetencion({ idCompra, renta, iva, rentaSugerida, ivaSugerida }: { idCompra: number; renta: Op[]; iva: Op[]; rentaSugerida: number | null; ivaSugerida: number | null }) {
  const [r, accion, pend] = useActionState<Estado, FormData>(prepararRetencion, {});
  return (
    <form action={accion} className="cb-form">
      <input type="hidden" name="id_compra" value={idCompra} />
      <div className="cb-grid">
        <div className="campo"><label>Retención de renta</label>
          <select name="renta" defaultValue={rentaSugerida ?? ''}>
            <option value="">No retener renta</option>
            {renta.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.porcentaje} % · {o.descripcion.slice(0, 70)}{o.id === rentaSugerida ? ' (recomendado)' : ''}</option>)}
          </select></div>
        <div className="campo"><label>Retención de IVA</label>
          <select name="iva" defaultValue={ivaSugerida ?? ''}>
            <option value="">No retener IVA</option>
            {iva.map((o) => <option key={o.id} value={o.id}>{o.descripcion}{o.id === ivaSugerida ? ' (recomendado)' : ''}</option>)}
          </select></div>
      </div>
      {r.mensaje && <div className="alerta error">{r.mensaje}</div>}
      <div><button className="btn primario" disabled={pend}>{pend ? 'Preparando…' : 'Preparar retención'}</button></div>
    </form>
  );
}
