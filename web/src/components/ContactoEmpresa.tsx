/** Contacto de la empresa (sin hooks: sirve en pantallas del servidor y dentro de ventanas del navegador) */
import { numeroWhatsapp, type ContactoEmpresa } from '@/lib/contactoEmpresa';
import { fecha } from '@/lib/formato';

/** Contacto de la empresa con botones directos de WhatsApp, llamada y correo */
export function ContactoCard({ c, titulo = '📇 Contacto', sinMarco }: { c: ContactoEmpresa | null; titulo?: string; sinMarco?: boolean }) {
  if (!c) return <div className={sinMarco ? '' : 'card'}><h2>{titulo}</h2><p className="muted" style={{ margin: 0 }}>La empresa aún no ha llenado sus datos de contacto (se le muestra un aviso en Inicio).</p></div>;
  const wa = (n: string) => numeroWhatsapp(n);
  const fmt = (n: string) => n.replace(/^(\d{3})(\d{3})(\d+)$/, '$1 $2 $3');
  return (
    <div className={sinMarco ? '' : 'card'}>
      <h2 style={{ marginBottom: 2 }}>{titulo}</h2>
      <div className="muted" style={{ fontSize: 12, marginBottom: 10 }}>Llenado por la empresa{c.actualizado ? ` · actualizado ${fecha(new Date(c.actualizado))}` : ''}</div>
      <dl className="datos">
        <dt>Persona</dt><dd><b>{c.nombre}</b> · {c.cargo}</dd>
        {(c.preferido || c.horario) && <><dt>Prefiere</dt><dd>{[c.preferido, c.horario].filter(Boolean).join(' · ')}</dd></>}
      </dl>
      <div style={{ marginTop: 8 }}>
        {c.telefonos.map((t, i) => (
          <div className="contacto-fila" key={'t' + i}>
            <span>{t.etiqueta === 'Celular' ? '📱' : '☎️'} {t.etiqueta} · <b>{fmt(t.numero)}</b></span>
            <span className="cf-botones">
              {t.whatsapp && wa(t.numero) && <a className="btn chico boton-wa" href={`https://wa.me/${wa(t.numero)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
              <a className="btn chico" href={`tel:${t.numero}`}>Llamar</a>
            </span>
          </div>
        ))}
        {c.correos.map((x, i) => (
          <div className="contacto-fila" key={'c' + i}>
            <span>✉️ {x.etiqueta} · <b>{x.correo}</b></span>
            <span className="cf-botones"><a className="btn chico" href={`mailto:${x.correo}`}>Escribir correo</a></span>
          </div>
        ))}
        {c.contador && (
          <div className="contacto-fila">
            <span>🧮 Contador · <b>{c.contador.nombre || '—'}</b>{c.contador.celular ? ` · ${fmt(c.contador.celular)}` : ''}{c.contador.correo ? ` · ${c.contador.correo}` : ''}</span>
            <span className="cf-botones">
              {c.contador.celular && wa(c.contador.celular) && <a className="btn chico boton-wa" href={`https://wa.me/${wa(c.contador.celular)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
              {c.contador.correo && <a className="btn chico" href={`mailto:${c.contador.correo}`}>Correo</a>}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
