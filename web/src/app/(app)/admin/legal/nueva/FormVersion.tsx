'use client';
import { useActionState, useState } from 'react';
import { guardarVersion, borrarBorrador } from '../actions';
import { Msg, type EstadoForm } from '../../_comun/Msg';
import { TextoLegal } from '@/components/legal/TextoLegal';

export function FormVersion({ tipo, id, resumen, texto, vigente, primera }: { tipo: string; id?: number; resumen: string; texto: string; vigente: string; primera: boolean }) {
  const [e, accion, pend] = useActionState<EstadoForm, FormData>(guardarVersion, {});
  const [t, setT] = useState(texto);
  const [previa, setPrevia] = useState(false);
  return (
    <>
      <form action={accion} className="card">
        <Msg e={e} />
        <input type="hidden" name="tipo" value={tipo} />
        {id && <input type="hidden" name="id" value={id} />}
        {!primera && <div className="campo"><label>Resumen de los cambios (lo verán los usuarios arriba)</label>
          <textarea name="resumen" rows={3} defaultValue={resumen} placeholder="• Se agregó la cláusula 7 sobre días de gracia." /></div>}
        <div className="campo"><label>Texto completo <span className="muted">(títulos con «# », listas con «- »)</span></label>
          <textarea name="texto" rows={16} value={t} onChange={(ev) => setT(ev.target.value)} /></div>
        <div className="campo" style={{ maxWidth: 220 }}><label>Vigente desde</label><input type="date" name="vigente_desde" defaultValue={vigente} /></div>
        <div className="alerta aviso">Al publicar, <b>todos los usuarios</b> deberán aceptar esta versión la próxima vez que ingresen. Lo publicado ya no se puede editar (queda como respaldo legal); para corregir, publique otra versión.</div>
        <div className="acciones" style={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <button type="button" className="btn" onClick={() => setPrevia(!previa)}>{previa ? 'Ocultar vista previa' : 'Vista previa'}</button>
          <button name="accion" value="borrador" className="btn" disabled={pend}>Guardar borrador</button>
          <button name="accion" value="publicar" className="btn primario" disabled={pend}>{pend ? 'Guardando…' : 'Publicar versión'}</button>
        </div>
      </form>
      {previa && <div className="card"><h2>Vista previa</h2><div className="doc-legal" style={{ height: 'auto', maxHeight: 500 }}><TextoLegal texto={t} /></div></div>}
      {id && <form action={borrarBorrador}><input type="hidden" name="id" value={id} /><button className="btn peligro">Borrar borrador</button></form>}
    </>
  );
}
