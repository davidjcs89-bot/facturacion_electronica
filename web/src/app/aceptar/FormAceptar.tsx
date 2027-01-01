'use client';
import { useActionState, useEffect, useState } from 'react';
import { aceptarDocumentos } from './actions';
import { TextoLegalCliente } from './TextoLegalCliente';

type Doc = { id: number; nombre: string; corto: string; version: number; vigente_desde: string; resumen: string | null; texto: string; actualizado: boolean };

/** Aceptación simple: una casilla por documento y «Leer» abre el texto en una ventana (no es obligatorio abrirlo) */
export function FormAceptar({ docs }: { docs: Doc[] }) {
  const [e, accion, pend] = useActionState(aceptarDocumentos, {});
  const [marcados, setMarcados] = useState<Record<number, boolean>>({});
  const [leyendo, setLeyendo] = useState<Doc | null>(null);
  useEffect(() => {
    const k = (ev: KeyboardEvent) => { if (ev.key === 'Escape') setLeyendo(null); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, []);
  const todos = docs.every((d) => marcados[d.id]);
  const resumenes = docs.filter((d) => d.actualizado && d.resumen);
  return (
    <form action={accion}>
      {e.mensaje && <div className="alerta error">{e.mensaje}</div>}
      {resumenes.map((d) => <div key={d.id} className="cambio-legal"><b>Qué cambió en {d.corto}:</b> {d.resumen}</div>)}
      <div className="lista-aceptar">
        {docs.map((d) => (
          <div key={d.id} className="item-aceptar">
            <input type="checkbox" id={`doc-${d.id}`} name="doc" value={d.id} checked={!!marcados[d.id]}
              onChange={(ev) => setMarcados((x) => ({ ...x, [d.id]: ev.target.checked }))} />
            <label htmlFor={`doc-${d.id}`}>Acepto {d.corto.startsWith('Términos') ? 'los' : 'la'} <b>{d.corto}</b></label>
            <button type="button" className="enlace-leer" onClick={() => setLeyendo(d)}>Leer</button>
          </div>
        ))}
      </div>
      <button className="btn primario boton-aceptar" disabled={!todos || pend}>{pend ? 'Guardando…' : 'Aceptar y continuar'}</button>
      {leyendo && (
        <div className="excel-fondo" onClick={() => setLeyendo(null)}>
          <section className="ventana-legal" role="dialog" aria-label={leyendo.nombre} onClick={(ev) => ev.stopPropagation()}>
            <div className="vl-cab"><b>{leyendo.nombre}</b><button type="button" className="vl-x" onClick={() => setLeyendo(null)} aria-label="Cerrar">✕</button></div>
            <div className="vl-cuerpo"><p className="muted chico">Versión {leyendo.version} · vigente desde {leyendo.vigente_desde}</p><TextoLegalCliente texto={leyendo.texto} /></div>
            <div className="vl-pie"><button type="button" className="btn" onClick={() => setLeyendo(null)}>Cerrar</button></div>
          </section>
        </div>
      )}
    </form>
  );
}
