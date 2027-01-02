'use client';
import { useActionState, useState } from 'react';
import { CARGOS, ETIQUETAS_TEL, ETIQUETAS_CORREO, PREFERIDOS, type ContactoEmpresa } from '@/lib/contactoEmpresa';
import { enlacesPdf, celular, web, MAX_ENLACES, type EnlacesRide } from '@/lib/enlacesRide';
import { guardarEmisor, crearEmisor, subirFirma, subirLogo, quitarLogo, guardarEnlaces, guardarContacto, type Estado } from './actions';
import { CampoClave } from '@/components/CampoClave';

function Msg({ e }: { e: Estado }) {
  return e.mensaje ? <div className={`alerta ${e.ok ? 'ok' : 'error'}`}>{e.mensaje}</div> : null;
}

type Emisor = Record<string, unknown> | null;

export function FormEmisor({ emisor, ivas, nuevo }: { emisor: Emisor; ivas: { id: number; descripcion: string }[]; nuevo?: boolean }) {
  const [e, accion, pend] = useActionState<Estado, FormData>(nuevo ? crearEmisor : guardarEmisor, {});
  const v = (k: string) => (emisor?.[k] as string | number | null | undefined) ?? '';
  const b = (k: string) => Boolean(emisor?.[k]);
  return (
    <form action={accion} className="card">
      <Msg e={e} />
      <div className="form-grid">
        <div className="campo"><label>RUC *</label><input name="ruc" defaultValue={v('ruc')} maxLength={13} required /></div>
        <div className="campo"><label>Razón social *</label><input name="razon_social" defaultValue={v('razon_social')} maxLength={40} required /></div>
        <div className="campo"><label>Nombre comercial *</label><input name="nombre_comercial" defaultValue={v('nombre_comercial')} maxLength={40} required /></div>
        <div className="campo ancho"><label>Dirección matriz *</label><input name="direccion_matriz" defaultValue={v('direccion_matriz')} maxLength={100} required /></div>
        <div className="campo"><label>Ambiente SRI</label>
          <select name="tipo_ambiente" defaultValue={v('tipo_ambiente') || 1}><option value={1}>Pruebas</option><option value={2}>Producción</option></select>
        </div>
        <div className="campo"><label>IVA vigente</label>
          <select name="id_impuesto_iva_actual" defaultValue={v('id_impuesto_iva_actual') || 101}>{ivas.map((i) => <option key={i.id} value={i.id}>{i.descripcion}</option>)}</select>
        </div>
        <div className="campo"><label>N.º contribuyente especial</label><input name="numero_con_especial" defaultValue={v('numero_con_especial')} maxLength={13} /></div>
        <div className="campo check"><input type="checkbox" id="oc" name="obligado_conta" defaultChecked={b('obligado_conta')} /><label htmlFor="oc">Obligado a llevar contabilidad</label></div>
        <div className="campo check"><input type="checkbox" id="ce" name="cintirbuyente_especial" defaultChecked={b('cintirbuyente_especial')} /><label htmlFor="ce">Contribuyente especial</label></div>
        <div className="campo check"><input type="checkbox" id="ar" name="agente_retencion" defaultChecked={b('agente_retencion')} /><label htmlFor="ar">Agente de retención (la app sugiere retenciones en las compras)</label></div>
        <div className="campo check"><input type="checkbox" id="ci" name="control_inventario" defaultChecked={b('control_inventario')} /><label htmlFor="ci">Control de inventario</label></div>
        <div className="campo ancho"><label>Texto adicional en comprobantes</label><textarea name="adicionales_comprobantes" defaultValue={v('adicionales_comprobantes') as string} rows={2} /></div>
      </div>
      <div className="acciones" style={{ marginTop: 14 }}><button className="btn primario" disabled={pend}>{pend ? 'Guardando…' : nuevo ? 'Crear emisor' : 'Guardar'}</button></div>
    </form>
  );
}

export function FormFirma({ reemplazar }: { reemplazar: boolean }) {
  const [e, accion, pend] = useActionState<Estado, FormData>(subirFirma, {});
  return (
    <form action={accion}>
      <Msg e={e} />
      <div className="form-grid">
        <div className="campo"><label>Archivo .p12 / .pfx</label><input type="file" name="archivo" accept=".p12,.pfx" required /></div>
        <div className="campo"><label>Clave de la firma</label><CampoClave name="clave" autoComplete="new-password" required /></div>
      </div>
      <p className="muted" style={{ fontSize: '0.85rem' }}>La clave se guarda cifrada y solo se usa para firmar sus comprobantes.</p>
      <button className="btn primario" disabled={pend}>{pend ? 'Verificando…' : reemplazar ? 'Reemplazar firma' : 'Cargar firma'}</button>
    </form>
  );
}

export function FormLogo({ tieneLogo }: { tieneLogo: boolean }) {
  const [e, accion, pend] = useActionState<Estado, FormData>(subirLogo, {});
  return (
    <>
      <form action={accion}>
        <Msg e={e} />
        <div className="campo"><label>Imagen PNG o JPG (máx. 400 KB)</label><input type="file" name="logo" accept="image/png,image/jpeg" required /></div>
        <div className="acciones" style={{ marginTop: 10 }}><button className="btn" disabled={pend}>{pend ? 'Subiendo…' : 'Subir logo'}</button></div>
      </form>
      {tieneLogo && <form action={quitarLogo} style={{ marginTop: 8 }}><button className="btn peligro chico">Quitar logo</button></form>}
    </>
  );
}

/** Redes y página web al pie del PDF de las facturas, con vista previa mientras se escribe */
export function FormEnlaces({ inicial }: { inicial: EnlacesRide | null }) {
  const [e, accion, pend] = useActionState<Estado, FormData>(guardarEnlaces, {});
  const [d, setD] = useState<EnlacesRide>(inicial ?? {});
  const cambiar = (k: keyof EnlacesRide) => (ev: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: ev.target.value });
  const links = enlacesPdf(d);
  const cuantos = [d.instagram, d.tiktok, d.facebook, d.whatsapp, d.web].filter((x) => x?.trim()).length;
  const errWa = d.whatsapp?.trim() && !/^9\d{8}$/.test(celular(d.whatsapp)) ? 'Escriba el celular de 9 dígitos, ej. 998495777' : '';
  const w = web(d.web);
  const errWeb = w && !/^[\w-]+(\.[\w-]+)+(\/.*)?$/.test(w) ? 'Escriba una dirección válida, ej. divadcloset.com' : '';
  const campo = (k: keyof EnlacesRide, etq: string, pre: string, ph: string, extra?: React.InputHTMLAttributes<HTMLInputElement>, err?: string) => (
    <div className="campo">
      <label>{etq}</label>
      <div className="entrada-prefijo"><span>{pre}</span><input name={k} value={d[k] ?? ''} onChange={cambiar(k)} placeholder={ph} autoComplete="off" {...extra} /></div>
      {err && <div className="error-campo">{err}</div>}
    </div>
  );
  return (
    <form action={accion} className="card">
      <h2>🔗 Redes y página web en el PDF</h2>
      <p className="muted" style={{ marginTop: 0 }}>Aparecen al pie del PDF de las facturas y se abren al tocarlos. Máximo {MAX_ENLACES}. Deje vacío lo que no use.</p>
      <Msg e={e} />
      <div className="grid c2" style={{ gap: 16 }}>
        <div>
          {campo('instagram', 'Instagram', 'instagram.com/', 'usuario')}
          {campo('tiktok', 'TikTok', 'tiktok.com/@', 'usuario')}
          {campo('facebook', 'Facebook', 'facebook.com/', 'página')}
          {campo('whatsapp', 'WhatsApp', '+593', '998495777', { inputMode: 'numeric' }, errWa)}
          {campo('web', 'Página web', 'https://', 'suempresa.com', { inputMode: 'url' }, errWeb)}
          <div className="campo">
            <label style={{ display: 'flex', justifyContent: 'space-between' }}>Frase (opcional) <span className="muted">{(d.frase ?? '').length}/60</span></label>
            <input name="frase" value={d.frase ?? ''} onChange={cambiar('frase')} maxLength={60} placeholder="¡Gracias por su compra!" />
          </div>
          {cuantos > MAX_ENLACES && <div className="error-campo">Máximo {MAX_ENLACES} enlaces: en el PDF salen solo los {MAX_ENLACES} primeros.</div>}
        </div>
        <div>
          <div className="campo"><label>Vista previa del pie del PDF</label></div>
          <div className="pie-enlaces">
            {d.frase?.trim() && <div className="pe-frase">{d.frase.trim()}</div>}
            <div className="pe-lista">
              {links.map((l) => <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer"><span className="muted">{l.etiqueta}:</span> {l.texto}</a>)}
              {!links.length && !d.frase?.trim() && <span className="muted">Sin enlaces: el PDF no muestra esta franja.</span>}
            </div>
          </div>
          <p className="muted" style={{ fontSize: 12 }}>Cada enlace muestra su destino real (la cuenta o la página), para que el cliente confíe y los filtros de correo no lo marquen como sospechoso. Solo va en el PDF: el XML que va al SRI no cambia.</p>
        </div>
      </div>
      <div className="acciones" style={{ marginTop: 12, justifyContent: 'flex-end' }}>
        <button className="btn primario boton-guardar-enlaces" disabled={pend || !!errWa || !!errWeb}>{pend ? 'Guardando…' : 'Guardar'}</button>
      </div>
    </form>
  );
}

/** Datos de contacto de la empresa: persona, teléfonos (con WhatsApp), correos, contador y preferencias */
export function FormContacto({ inicial }: { inicial: ContactoEmpresa | null }) {
  const [e, accion, pend] = useActionState<Estado, FormData>(guardarContacto, {});
  const [c, setC] = useState<ContactoEmpresa>(inicial ?? {
    nombre: '', cargo: CARGOS[0], telefonos: [{ etiqueta: 'Celular', numero: '', whatsapp: true }],
    correos: [{ etiqueta: 'Principal', correo: '' }], contador: null, preferido: 'WhatsApp', horario: '',
  });
  const set = (cambios: Partial<ContactoEmpresa>) => setC({ ...c, ...cambios });
  const tel = (i: number, cambios: Partial<ContactoEmpresa['telefonos'][number]>) =>
    set({ telefonos: c.telefonos.map((t, j) => (j === i ? { ...t, ...cambios } : t)) });
  const cor = (i: number, cambios: Partial<ContactoEmpresa['correos'][number]>) =>
    set({ correos: c.correos.map((t, j) => (j === i ? { ...t, ...cambios } : t)) });
  const ct = c.contador ?? {};
  return (
    <form action={accion} className="card form-contacto" id="contacto">
      <h2>📇 Datos de contacto</h2>
      <p className="muted" style={{ marginTop: 0 }}>Para que el administrador del sistema pueda comunicarse con su empresa (avisos, actualizaciones, soporte). Solo los ve usted y el administrador del sistema.</p>
      <Msg e={e} />
      <input type="hidden" name="datos" value={JSON.stringify(c)} />
      <h3>Persona de contacto <span className="req">*</span></h3>
      <div className="form-grid">
        <div className="campo"><label>Nombre *</label><input value={c.nombre} onChange={(ev) => set({ nombre: ev.target.value })} maxLength={80} required /></div>
        <div className="campo"><label>Cargo</label><select value={c.cargo} onChange={(ev) => set({ cargo: ev.target.value })}>{CARGOS.map((x) => <option key={x}>{x}</option>)}</select></div>
      </div>
      <h3>Teléfonos <span className="req">*</span></h3>
      {c.telefonos.map((t, i) => (
        <div className="contacto-linea" key={i}>
          <select value={t.etiqueta} onChange={(ev) => tel(i, { etiqueta: ev.target.value })}>{ETIQUETAS_TEL.map((x) => <option key={x}>{x}</option>)}</select>
          <input className="cl-valor" value={t.numero} onChange={(ev) => tel(i, { numero: ev.target.value })} placeholder="0991234567" inputMode="numeric" maxLength={15} />
          <label className="cl-wa"><input type="checkbox" checked={t.whatsapp} onChange={(ev) => tel(i, { whatsapp: ev.target.checked })} /> Tiene WhatsApp</label>
          <button type="button" className="btn chico peligro" onClick={() => set({ telefonos: c.telefonos.filter((_, j) => j !== i) })}>Quitar</button>
        </div>
      ))}
      {c.telefonos.length < 6 && <button type="button" className="btn chico boton-agregar" onClick={() => set({ telefonos: [...c.telefonos, { etiqueta: 'Celular', numero: '', whatsapp: true }] })}>+ Agregar teléfono</button>}
      <h3>Correos</h3>
      {c.correos.map((x, i) => (
        <div className="contacto-linea" key={i}>
          <select value={x.etiqueta} onChange={(ev) => cor(i, { etiqueta: ev.target.value })}>{ETIQUETAS_CORREO.map((y) => <option key={y}>{y}</option>)}</select>
          <input className="cl-valor" value={x.correo} onChange={(ev) => cor(i, { correo: ev.target.value })} placeholder="correo@empresa.com" inputMode="email" maxLength={120} />
          <span />
          <button type="button" className="btn chico peligro" onClick={() => set({ correos: c.correos.filter((_, j) => j !== i) })}>Quitar</button>
        </div>
      ))}
      {c.correos.length < 6 && <button type="button" className="btn chico boton-agregar" onClick={() => set({ correos: [...c.correos, { etiqueta: 'Principal', correo: '' }] })}>+ Agregar correo</button>}
      <h3>Contador (opcional)</h3>
      <div className="form-grid">
        <div className="campo"><label>Nombre</label><input value={ct.nombre ?? ''} onChange={(ev) => set({ contador: { ...ct, nombre: ev.target.value } })} maxLength={80} /></div>
        <div className="campo"><label>Celular</label><input value={ct.celular ?? ''} onChange={(ev) => set({ contador: { ...ct, celular: ev.target.value } })} inputMode="numeric" maxLength={15} /></div>
        <div className="campo"><label>Correo</label><input value={ct.correo ?? ''} onChange={(ev) => set({ contador: { ...ct, correo: ev.target.value } })} inputMode="email" maxLength={120} /></div>
      </div>
      <h3>Preferencias</h3>
      <div className="form-grid">
        <div className="campo"><label>Medio preferido</label><select value={c.preferido} onChange={(ev) => set({ preferido: ev.target.value })}>{PREFERIDOS.map((x) => <option key={x}>{x}</option>)}</select></div>
        <div className="campo"><label>Horario de atención</label><input value={c.horario ?? ''} onChange={(ev) => set({ horario: ev.target.value })} placeholder="Lunes a viernes, 9:00 a 18:00" maxLength={80} /></div>
      </div>
      <div className="acciones" style={{ marginTop: 12, justifyContent: 'flex-end' }}>
        <button className="btn primario boton-guardar-enlaces" disabled={pend}>{pend ? 'Guardando…' : 'Guardar'}</button>
      </div>
    </form>
  );
}
