'use client';
import { useState } from 'react';

function BotonCopiar({ texto, etiqueta = 'Copiar', primario }: { texto: string; etiqueta?: string; primario?: boolean }) {
  const [ok, setOk] = useState(false);
  async function copiar() {
    try { await navigator.clipboard.writeText(texto); } catch {
      const t = document.createElement('textarea'); t.value = texto; document.body.appendChild(t); t.select();
      try { document.execCommand('copy'); } finally { t.remove(); }
    }
    setOk(true); setTimeout(() => setOk(false), 1500);
  }
  return <button type="button" className={`btn chico${primario ? ' primario' : ''}${ok ? ' copiado' : ''}`} onClick={copiar}>{ok ? '✓ Copiado' : etiqueta}</button>;
}

/**
 * Recuadro «Datos para anular en el SRI»: lo que pide la solicitud de anulación en SRI en línea,
 * cada dato con su botón Copiar. El correo es el que quedó en el XML autorizado.
 */
export function DatosAnular({ clave, identificacion, correo, correoDelContacto, consumidorFinal }: {
  clave: string; identificacion: string; correo: string | null; correoDelContacto: boolean; consumidorFinal: boolean;
}) {
  const filas: [string, string, boolean?][] = [['Clave de acceso', clave, true], ['Número de autorización', clave, true]];
  if (!consumidorFinal) filas.push(['Cédula / RUC del cliente', identificacion]);
  const todo = [
    `Clave de acceso: ${clave}`, `Número de autorización: ${clave}`,
    ...(consumidorFinal ? [] : [`Cédula / RUC: ${identificacion}`]), ...(correo ? [`Correo: ${correo}`] : []),
  ].join('\n');
  return (
    <div className="card datos-anular">
      <h2>🧾 Datos para anular en el SRI</h2>
      {filas.map(([k, v, mono]) => (
        <div className="da-fila" key={k}>
          <div><div className="da-et">{k}</div><div className={`da-v${mono ? ' mono' : ''}`}>{v}</div></div>
          <BotonCopiar texto={v} />
        </div>
      ))}
      {!consumidorFinal && (
        <div className="da-fila">
          <div>
            <div className="da-et">Correo del cliente{correo && correoDelContacto ? ' (del contacto: esta factura se autorizó sin correo)' : ''}</div>
            {correo ? <div className="da-v">{correo}</div> : <div className="da-v" style={{ color: 'var(--danger)' }}>Esta factura se autorizó sin correo</div>}
          </div>
          {correo && <BotonCopiar texto={correo} />}
        </div>
      )}
      {!consumidorFinal && !correo && (
        <div className="alerta aviso" style={{ marginTop: 8, marginBottom: 0 }}>
          Para anular, pídale el correo al cliente. Al editar el contacto, las próximas facturas ya lo llevarán.
        </div>
      )}
      <div style={{ marginTop: 10 }}><BotonCopiar texto={todo} etiqueta="Copiar todo" primario /></div>
      <div className="muted chico" style={{ marginTop: 8 }}>
        En SRI en línea: Facturación electrónica › Producción › Anulación › Solicitud de anulación. El cliente tiene 5 días hábiles para aceptarla.
      </div>
    </div>
  );
}
