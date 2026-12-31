'use client';
import { useActionState, useState } from 'react';
import { aceptarDocumentos } from './actions';
import { TextoLegalCliente } from './TextoLegalCliente';

type Doc = { id: number; nombre: string; version: number; vigente_desde: string; resumen: string | null; texto: string; actualizado: boolean };

/** Cada casilla se activa al bajar hasta el final de su texto */
export function FormAceptar({ docs }: { docs: Doc[] }) {
  const [e, accion, pend] = useActionState(aceptarDocumentos, {});
  const [leidos, setLeidos] = useState<Record<number, boolean>>({});
  const [marcados, setMarcados] = useState<Record<number, boolean>>({});
  const todos = docs.every((d) => marcados[d.id]);
  return (
    <form action={accion}>
      {e.mensaje && <div className="alerta error">{e.mensaje}</div>}
      {docs.map((d) => (
        <div key={d.id} className="aceptar-doc">
          <h2>{d.nombre} <span className="muted chico">· versión {d.version} · vigente desde {d.vigente_desde}</span></h2>
          {d.actualizado && d.resumen && <div className="cambios-legal"><b>Qué cambió:</b><br />{d.resumen}</div>}
          <div className="doc-legal" onScroll={(ev) => {
            const t = ev.currentTarget;
            if (t.scrollTop + t.clientHeight >= t.scrollHeight - 8) setLeidos((x) => ({ ...x, [d.id]: true }));
          }} ref={(el) => { if (el && el.scrollHeight <= el.clientHeight + 8 && !leidos[d.id]) setLeidos((x) => ({ ...x, [d.id]: true })); }}>
            <TextoLegalCliente texto={d.texto} />
          </div>
          <label className="chk-legal">
            <input type="checkbox" name="doc" value={d.id} disabled={!leidos[d.id]} checked={!!marcados[d.id]}
              onChange={(ev) => setMarcados((x) => ({ ...x, [d.id]: ev.target.checked }))} />
            <span>He leído y acepto {d.actualizado ? 'la nueva versión de ' : ''}{d.nombre === 'Términos y condiciones de servicio' ? 'los ' : 'la '}{d.nombre}
              {!leidos[d.id] && <span className="muted chico"> (se activa al bajar hasta el final)</span>}</span>
          </label>
        </div>
      ))}
      <button className="btn primario" style={{ width: '100%', minHeight: 46 }} disabled={!todos || pend}>{pend ? 'Guardando…' : 'Aceptar y continuar'}</button>
    </form>
  );
}
