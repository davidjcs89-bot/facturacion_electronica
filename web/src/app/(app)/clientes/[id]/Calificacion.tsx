import { sql } from '@/lib/db';
import { calificacion } from '@/lib/calificacion';
import { guardarCalificacion } from '../calificacion';

export async function CalificacionSri({ e, idCliente, ruc }: { e: number; idCliente: number; ruc: string }) {
  const k = await calificacion(e, ruc);
  const [man] = await sql<{ gran_contribuyente: boolean | null; contribuyente_especial: boolean | null; agente_retencion: boolean | null; rimpe: boolean | null }[]>`
    select gran_contribuyente, contribuyente_especial, agente_retencion, rimpe from contacto_calificacion where id_emisor = ${e} and ruc = ${ruc}`;
  const filas: [string, 'gc' | 'ce' | 'ar' | 'rimpe', string, boolean | null | undefined][] = [
    ['Gran contribuyente', 'gc', 'cb-b-gc', man?.gran_contribuyente], ['Contribuyente especial', 'ce', 'cb-b-ce', man?.contribuyente_especial],
    ['Agente de retención', 'ar', 'cb-b-ar', man?.agente_retencion], ['RIMPE', 'rimpe', 'cb-b-ri', man?.rimpe],
  ];
  const val = (b: boolean | null | undefined) => (b == null ? '' : b ? 'si' : 'no');
  return (
    <form action={guardarCalificacion} className="card cb-calif">
      <input type="hidden" name="ruc" value={ruc} /><input type="hidden" name="id_cliente" value={idCliente} />
      <h2>Calificación tributaria (para retenciones)</h2>
      {filas.map(([t, c, cl, m]) => (
        <div key={c} className="cb-fila">
          <span>{k[c].si ? <span className={`cb-badge ${cl}`}>{t}</span> : <span className="muted">{t}: no</span>}
            {k[c].fuente && <span className="muted chico"> · {k[c].fuente}</span>}</span>
          <select name={c} defaultValue={val(m)} aria-label={t}>
            <option value="">Según SRI</option><option value="si">Sí (a mano)</option><option value="no">No (a mano)</option>
          </select>
        </div>
      ))}
      <p className="muted chico">Viene de los catastros del SRI y de los XML de compras. Si algo está mal, corríjalo aquí: queda guardado quién y cuándo, solo para su empresa.</p>
      <button className="btn">Guardar calificación</button>
    </form>
  );
}
