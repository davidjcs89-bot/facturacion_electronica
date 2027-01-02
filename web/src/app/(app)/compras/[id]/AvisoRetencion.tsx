import Link from 'next/link';
import { sql } from '@/lib/db';
import { calificacion, recomendar } from '@/lib/calificacion';
import { decidirSinRetencion } from '../retencion';
import { FormRetencion } from './FormRetencion';

const BADGES: [keyof Awaited<ReturnType<typeof calificacion>>, string, string][] = [
  ['gc', 'Gran contribuyente', 'cb-b-gc'], ['ce', 'Contribuyente especial', 'cb-b-ce'], ['ar', 'Agente de retención', 'cb-b-ar'], ['rimpe', 'RIMPE', 'cb-b-ri'],
];

/** Aviso de retención en una compra: solo si la empresa es agente de retención (o contribuyente especial) */
export async function AvisoRetencion({ e, idCompra, idCliente, numeroCompra, ruc, fecha, decision, idRetencion }: { e: number; idCompra: number; idCliente: number; numeroCompra: string; ruc: string; fecha: Date; decision: string | null; idRetencion: number | null }) {
  const rec = await recomendar(e, ruc);
  if (!rec.aplica) return null;
  const numero = numeroCompra.replace(/\D/g, '');
  const [hecha] = await sql<{ id: number; numero: string; estado: number }[]>`
    select r.id, coalesce(nullif(r.numero, ''), 'borrador #' || r.id) numero, r.estado from retencion r join clientes c on c.id = r.id_cliente
    where r.id_emisor = ${e} and r.estado <> 8 and c.identificacion = ${ruc}
      and exists (select 1 from detalle_retencion d where d.id_retencion = r.id and d.numero_documento_ret = ${numero})
    order by (r.id = ${idRetencion ?? 0}) desc, r.id desc limit 1`;
  const k = await calificacion(e, ruc);
  const limite = new Date(fecha); limite.setDate(limite.getDate() + 5);
  const plazo = limite.toLocaleDateString('es-EC', { timeZone: 'UTC' });
  const marcas = BADGES.filter(([c]) => (k[c] as { si: boolean }).si);
  return (
    <div className={`card cb-retbox${hecha || decision === 'no_retener' ? ' listo' : ''}`}>
      <b>{hecha ? '✔ Esta compra ya tiene retención' : decision === 'no_retener' ? '✔ Se decidió no hacer retención' : '⚠ Retención en esta compra'}</b>
      <div className="cb-badges">
        {marcas.length ? marcas.map(([c, t, cl]) => <span key={c} className={`cb-badge ${cl}`}>{t} <span className="muted">{(k[c] as { fuente: string | null }).fuente}</span></span>)
          : <span className="muted chico">Proveedor sin calificación especial registrada (ni en catastros del SRI ni en el XML).</span>}
        <Link href={`/clientes/${idCliente}`} className="chico">Corregir calificación</Link>
      </div>
      {hecha ? (
        <p className="chico" style={{ margin: 0 }}><Link href={hecha.estado === 6 ? `/retenciones/${hecha.id}` : `/retenciones/${hecha.id}/editar`}>Retención {hecha.numero}</Link>{hecha.estado !== 6 && ' (todavía no autorizada: revísela y emítala)'}.</p>
      ) : decision === 'no_retener' ? (
        <form action={decidirSinRetencion}><input type="hidden" name="id_compra" value={idCompra} /><input type="hidden" name="deshacer" value="1" /><button className="btn chico">Volver a revisar</button></form>
      ) : (
        <>
          <ul className="cb-rec chico">
            <li><b>Renta:</b> {rec.renta.texto}</li>
            <li><b>IVA:</b> {rec.iva.texto}</li>
          </ul>
          <FormRetencion idCompra={idCompra} renta={rec.rentaOpciones} iva={rec.ivaOpciones} rentaSugerida={rec.renta.id} ivaSugerida={rec.iva.id} />
          <form action={decidirSinRetencion} style={{ marginTop: 6 }}><input type="hidden" name="id_compra" value={idCompra} /><button className="btn chico">No hacer retención</button></form>
          <p className="muted chico" style={{ margin: '6px 0 0' }}>Recomendación según la tabla de retenciones del sistema; usted decide. Plazo para entregar la retención: 5 días desde la factura (hasta el {plazo}).</p>
        </>
      )}
    </div>
  );
}
