import 'server-only';
import { sql } from '../db';
import { manejador } from './registro';
import { generarClaveAcceso } from '../sri/clave';
import { leerCertificado, firmarComprobante } from '../sri/firma';
import { enviarComprobante, consultarAutorizacion, textoMensajes, type Ambiente } from '../sri/ws';
import { generarRide } from '../sri/ride';
import { descifrar } from '../cifrado';
import { enviarCorreoEmisor, registrarLog } from '../correo';
import { xmlAutorizado } from './xmlGuardado';
import { ESTADO, TIPO_DOC } from '../constantes';
import { money } from '../formato';

/** Agrega al RIDE la configuracion de impresion del emisor (linea de firma y mensaje al pie) */
export async function conImpresion(tipoDoc: number, id: number, modelo: import('../sri/ride').ModeloRide) {
  const m = manejador(tipoDoc);
  const [cfg] = await sql<{ firma: boolean; mensajes: string | null }[]>`
    select i.firma, i.mensajes from impresion_comprobantes i
    join ${sql(m.tabla)} x on x.${sql(m.colEmisor)} = i.id_emisor
    where x.id = ${id} and i.id_comprobante = ${tipoDoc}`;
  // Redes y página web de la empresa al pie (solo facturas)
  let enlaces: import('../sri/ride').ModeloRide['enlaces'] = null;
  if (tipoDoc === 1) {
    const { enlacesPdf } = await import('../enlacesRide');
    const [e] = await sql<{ enlaces_ride: import('../enlacesRide').EnlacesRide | null }[]>`
      select em.enlaces_ride from emisor em join factura x on x.id_emisor = em.id where x.id = ${id}`;
    const links = enlacesPdf(e?.enlaces_ride);
    const frase = e?.enlaces_ride?.frase?.trim() || null;
    if (links.length || frase) enlaces = { frase, links };
  }
  if (!cfg) return { ...modelo, enlaces };
  const pie = (cfg.mensajes ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/\r/g, '')
    .replace(/\n{2,}/g, '\n')
    .trim();
  return { ...modelo, enlaces, lineaFirma: cfg.firma, pie: pie && pie !== '.' ? pie : null };
}

export type ResultadoEmision = {
  ok: boolean;
  estado: number;
  mensaje: string;
  /** El envio fallo por un problema del SRI (caido, error interno, sin respuesta), no del comprobante */
  fallaSri?: boolean;
};

/** Puntos exclusivos de esta app para el emisor (id -> ambiente '1' pruebas / '2' produccion) */
async function puntosApp(emisorId: number) {
  const filas = await sql<{ id_punto: number; ambiente: string }[]>`
    select a.id_punto, a.ambiente from punto_emision_app a join puntos_emisior p on p.id = a.id_punto where p.id_emisor = ${emisorId}`;
  return new Map(filas.map((f) => [f.id_punto, f.ambiente as Ambiente]));
}

async function ambienteEmisor(emisorId: number): Promise<Ambiente> {
  const [e] = await sql<{ codigo_ambiente: string }[]>`
    select a.codigo_ambiente from emisor e join tipo_ambientes a on a.id = e.tipo_ambiente where e.id = ${emisorId}`;
  return (e?.codigo_ambiente === '2' ? '2' : '1') as Ambiente;
}

/** Ambiente en que se emite un comprobante de ese punto: el del punto si es exclusivo de la app, si no el del emisor */
export async function ambienteDelPunto(emisorId: number, idPunto: number): Promise<Ambiente> {
  return (await puntosApp(emisorId)).get(idPunto) ?? (await ambienteEmisor(emisorId));
}

const MOTIVO_BLOQUEO =
  'La emisión en PRODUCCIÓN está desactivada en esta app mientras el sistema anterior siga emitiendo (comparten la numeración). Se activa al hacer el cambio definitivo.';

/**
 * Si se puede emitir.
 * - Con puntos exclusivos de la app (punto_emision_app): se emite solo en ellos, cada uno en su ambiente
 *   (p. ej. 001-010 PRODUCCIÓN y 001-099 PRUEBAS). Los puntos del sistema anterior no se usan aquí.
 * - Sin puntos exclusivos: PRUEBAS siempre; PRODUCCIÓN solo con EMISION_HABILITADA=true.
 * `clave` (si el comprobante ya la tiene) manda: un reenvío va al ambiente con que se generó.
 */
export async function emisionPermitida(
  emisorId: number,
  idPunto?: number,
  clave?: string | null,
): Promise<{ permitido: boolean; motivo?: string; ambiente: Ambiente }> {
  const propios = await puntosApp(emisorId);
  const habilitada = process.env.EMISION_HABILITADA === 'true';
  if (clave && clave.length === 49) {
    const ambiente = clave.charAt(23) as Ambiente;
    const ok = ambiente === '1' || habilitada || (idPunto != null && propios.has(idPunto));
    return ok ? { permitido: true, ambiente } : { permitido: false, ambiente, motivo: MOTIVO_BLOQUEO };
  }
  if (propios.size) {
    if (idPunto == null) return { permitido: true, ambiente: [...propios.values()][0] };
    const amb = propios.get(idPunto);
    if (amb) return { permitido: true, ambiente: amb };
    const series = await sql<{ serie: string }[]>`
      select p.numero_establecimiento || '-' || p.numero_emision serie from puntos_emisior p
      where p.id = any(${[...propios.keys()]}) order by 1`;
    return {
      permitido: false,
      ambiente: await ambienteEmisor(emisorId),
      motivo: `Este punto de emisión es del sistema anterior. En esta app use ${series.map((x) => x.serie).join(' o ')} (Datos de la factura → Punto de emisión).`,
    };
  }
  const ambiente = await ambienteEmisor(emisorId);
  if (ambiente === '1' || habilitada) return { permitido: true, ambiente };
  return { permitido: false, ambiente, motivo: MOTIVO_BLOQUEO };
}

/** Asigna numero (secuencial del punto de emision) y clave de acceso si aun no los tiene. */
export async function asignarNumeracion(tipoDoc: number, id: number, emisorId: number) {
  const m = manejador(tipoDoc);
  await sql.begin(async (tx) => {
    const [doc] = await tx<{ numero: string | null; clave: string | null; punto: number; fecha: Date }[]>`
      select ${tx(m.colNumero)} numero, ${tx(m.colClave)} clave, ${tx(m.colPunto)} punto, ${tx(m.colFecha)} fecha
      from ${tx(m.tabla)} where id = ${id} and ${tx(m.colEmisor)} = ${emisorId} for update`;
    if (!doc) throw new Error('Comprobante no encontrado');
    if (doc.numero && doc.clave && doc.clave.length === 49) return;
    let numero = doc.numero;
    if (!numero) {
      const [sec] = await tx<{ id: number; secuencial: number; estab: string; pto: string }[]>`
        select s.id, s.secuencial, p.numero_establecimiento estab, p.numero_emision pto
        from secuencias s join puntos_emisior p on p.id = s.id_punto_emision
        where s.id_punto_emision = ${doc.punto} and s.id_documentos = ${tipoDoc}
        for update of s`;
      if (!sec) throw new Error('El punto de emisión no tiene secuencial configurado para este tipo de comprobante');
      numero = `${sec.estab.padStart(3, '0')}-${sec.pto.padStart(3, '0')}-${String(sec.secuencial).padStart(9, '0')}`;
      await tx`update secuencias set secuencial = secuencial + 1 where id = ${sec.id}`;
    }
    const [e] = await tx<{ ruc: string }[]>`select e.ruc from emisor e where e.id = ${emisorId}`;
    const ambiente = await ambienteDelPunto(emisorId, doc.punto);
    const clave = generarClaveAcceso({ fecha: doc.fecha, codDoc: m.codDoc, ruc: e.ruc, ambiente, numero });
    await tx`
      update ${tx(m.tabla)} set ${tx(m.colNumero)} = ${numero}, ${tx(m.colClave)} = ${clave},
        estado = ${ESTADO.FINALIZADO}, fecha_modificacion = now() at time zone 'America/Guayaquil'
      where id = ${id}`;
  });
}

async function cargarFirma(emisorId: number) {
  const [f] = await sql<{ archivo: Uint8Array; clave_cifrada: string; valido_hasta: Date | null }[]>`
    select archivo, clave_cifrada, valido_hasta from firma_emisor where id_emisor = ${emisorId}`;
  if (!f) throw new Error('El emisor no tiene firma electrónica cargada (Configuración → Emisor y firma)');
  if (f.valido_hasta && f.valido_hasta < new Date()) throw new Error('La firma electrónica del emisor está vencida');
  return leerCertificado(f.archivo, descifrar(f.clave_cifrada));
}

async function guardarDocumento(tipoDoc: number, id: number, campos: Record<string, unknown>) {
  const [doc] = await sql<{ id: number }[]>`
    select id from documentos_electronicos where id_tipo_comprobante = ${tipoDoc} and id_comprobante = ${id}
    order by id desc limit 1`;
  if (doc) {
    await sql`update documentos_electronicos set ${sql(campos)}, fecha_modificacion = now() at time zone 'America/Guayaquil' where id = ${doc.id}`;
    return doc.id;
  }
  const [n] = await sql<{ id: number }[]>`
    insert into documentos_electronicos ${sql({ id_comprobante: id, id_tipo_comprobante: tipoDoc, valido: false, ...campos })}
    returning id`;
  return n.id;
}

async function cambiarEstado(tipoDoc: number, id: number, estado: number, fechaAut?: string) {
  const m = manejador(tipoDoc);
  if (fechaAut) {
    await sql`update ${sql(m.tabla)} set estado = ${estado}, fecha_autorizacion = ${fechaAut.slice(0, 19).replace('T', ' ')}::timestamp,
      fecha_modificacion = now() at time zone 'America/Guayaquil' where id = ${id}`;
  } else {
    await sql`update ${sql(m.tabla)} set estado = ${estado}, fecha_modificacion = now() at time zone 'America/Guayaquil' where id = ${id}`;
  }
  // La empresa que ya autoriza comprobantes está activa: si seguía «Sin confirmar» (0), pasa a «Activo» (1)
  if (estado === ESTADO.AUTORIZADO) {
    await sql`update emisor set estado = 1 where estado = 0 and id = (select ${sql(m.colEmisor)} from ${sql(m.tabla)} where id = ${id})`.catch(() => undefined);
  }
  // Nota de crédito de devolución: al autorizarse, los artículos vuelven a la bodega (si falla, no afecta la autorización)
  if (estado === ESTADO.AUTORIZADO && tipoDoc === TIPO_DOC.NOTA_CREDITO) {
    const { devolverStockNotaCredito } = await import('@/lib/inventario/devolucion');
    await devolverStockNotaCredito(id).catch((e) => console.error('devolver stock NC', id, e));
  }
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Emision completa: numeracion -> XML -> firma -> envio al SRI -> autorizacion -> RIDE -> correo.
 * Si el SRI deja el comprobante "en proceso", queda en estado RECIBIDO para consultarlo despues.
 */
export async function emitir(
  tipoDoc: number,
  id: number,
  emisorId: number,
  opciones: { esperarAutorizacion?: boolean } = {},
): Promise<ResultadoEmision> {
  const esperarAutorizacion = opciones.esperarAutorizacion ?? true;
  const m = manejador(tipoDoc);
  const [previo] = await sql<{ punto: number; clave: string | null; antiguo: boolean }[]>`
    select ${sql(m.colPunto)} punto, ${sql(m.colClave)} clave,
      ${sql(m.colFecha)}::date < (now() at time zone 'America/Guayaquil')::date antiguo
    from ${sql(m.tabla)} where id = ${id} and ${sql(m.colEmisor)} = ${emisorId}`;
  if (!previo) return { ok: false, estado: 0, mensaje: 'Comprobante no encontrado' };
  // REGLA: nunca se envía al SRI un comprobante con fecha anterior a hoy (si se autoriza con fecha antigua genera multa)
  if (previo.antiguo) {
    return { ok: false, estado: 0, mensaje: 'Este comprobante tiene fecha anterior a hoy y no se envía al SRI: si se autoriza con fecha antigua genera multa. Si es un borrador, cambie la fecha de emisión a hoy; si ya tiene número, revíselo en Más › Revisión.' };
  }
  // Suscripción vencida (días de gracia): no se envían comprobantes nuevos; los ya enviados sí se consultan
  if (!previo.clave) {
    const { estadoSuscripcion, fechaCorta } = await import('../suscripcion');
    const sus = await estadoSuscripcion(emisorId);
    if (sus?.vencida) return { ok: false, estado: 0, mensaje: `No puede emitir: su suscripción venció el ${fechaCorta(sus.hasta)}. Renuévela en Configuración › Mi suscripción.` };
  }
  const perm = await emisionPermitida(emisorId, previo.punto, previo.clave);
  if (!perm.permitido) return { ok: false, estado: 0, mensaje: perm.motivo! };

  // La firma se valida antes de consumir un secuencial
  let cert: Awaited<ReturnType<typeof cargarFirma>>;
  try {
    cert = await cargarFirma(emisorId);
  } catch (e) {
    return { ok: false, estado: 0, mensaje: (e as Error).message };
  }
  try {
    await asignarNumeracion(tipoDoc, id, emisorId);
  } catch (e) {
    return { ok: false, estado: 0, mensaje: (e as Error).message };
  }

  const [doc] = await sql<{ clave: string; estado: number }[]>`
    select ${sql(m.colClave)} clave, estado from ${sql(m.tabla)} where id = ${id}`;
  if (doc.estado === ESTADO.AUTORIZADO) return { ok: true, estado: ESTADO.AUTORIZADO, mensaje: 'El comprobante ya está autorizado' };
  if (doc.estado === ESTADO.ANULADO) return { ok: false, estado: ESTADO.ANULADO, mensaje: 'El comprobante está anulado' };

  let xmlFirmado: string;
  try {
    const xml = await m.construirXml(id);
    xmlFirmado = firmarComprobante(xml, cert);
    await guardarDocumento(tipoDoc, id, { xml_generado: xml, xml_firmado: xmlFirmado, mensajes: null });
  } catch (e) {
    const msg = (e as Error).message;
    await guardarDocumento(tipoDoc, id, { xml_generado: '<error/>', mensajes: msg }).catch(() => undefined);
    return { ok: false, estado: ESTADO.FINALIZADO, mensaje: msg };
  }

  // Envio
  try {
    // El ambiente de envio es siempre el de la clave de acceso (el del punto de emision)
    const r = await enviarComprobante((doc.clave.charAt(23) === '2' ? '2' : '1') as Ambiente, xmlFirmado);
    // 43 (ya registrada) y 70 (en procesamiento) no son rechazos: el SRI ya lo tiene, se consulta la autorizacion
    if (r.estado !== 'RECIBIDA' && !r.yaRegistrada && !r.enProceso) {
      const msg = textoMensajes(r.mensajes) || `El SRI devolvió el comprobante (${r.estado})`;
      await guardarDocumento(tipoDoc, id, { mensajes: msg });
      await cambiarEstado(tipoDoc, id, ESTADO.NO_RECIBIDO);
      return { ok: false, estado: ESTADO.NO_RECIBIDO, mensaje: msg };
    }
    await cambiarEstado(tipoDoc, id, ESTADO.RECIBIDO);
    if (r.enProceso) await guardarDocumento(tipoDoc, id, { mensajes: 'El SRI aún está procesando un envío anterior de este comprobante; se consultará la autorización.' });
  } catch (e) {
    // El SRI no lo recibio (caido o error interno). Queda Finalizado y en la cola: se reenvia con la misma clave y numero.
    const msg = `No se pudo enviar al SRI: ${(e as Error).message}`;
    await guardarDocumento(tipoDoc, id, { mensajes: msg });
    await encolar(tipoDoc, id);
    return {
      ok: false,
      estado: ESTADO.FINALIZADO,
      fallaSri: true,
      mensaje: msg + '. Quedó en la cola de pendientes y se reenviará con la misma clave y número.',
    };
  }

  if (!esperarAutorizacion) {
    await encolar(tipoDoc, id);
    return { ok: true, estado: ESTADO.RECIBIDO, mensaje: 'Reenviado y recibido por el SRI; se consultará la autorización.' };
  }

  // Autorizacion (el SRI suele tardar unos segundos)
  for (let intento = 0; intento < 4; intento++) {
    await espera(intento === 0 ? 2500 : 3000);
    const r = await consultarAutorizacionYGuardar(tipoDoc, id, emisorId);
    if (r.estado !== ESTADO.RECIBIDO) return r;
  }
  await encolar(tipoDoc, id);
  return { ok: true, estado: ESTADO.RECIBIDO, mensaje: 'Recibido por el SRI; la autorización aún está en proceso. Consulte en unos minutos.' };
}

async function encolar(tipoDoc: number, id: number) {
  const [d] = await sql<{ id: number }[]>`
    select id from documentos_electronicos where id_tipo_comprobante = ${tipoDoc} and id_comprobante = ${id} order by id desc limit 1`;
  if (!d) return;
  await sql`
    insert into cola_envio_comprobantes (id_comprobante, id_tipo_comprobante, id_documento_electronico)
    select ${id}, ${tipoDoc}, ${d.id}
    where not exists (select 1 from cola_envio_comprobantes where id_comprobante = ${id} and id_tipo_comprobante = ${tipoDoc})`;
}

async function desencolar(tipoDoc: number, id: number) {
  await sql`delete from cola_envio_comprobantes where id_comprobante = ${id} and id_tipo_comprobante = ${tipoDoc}`;
}

/** Consulta la autorizacion en el SRI y actualiza estado, XML autorizado y RIDE. */
export async function consultarAutorizacionYGuardar(tipoDoc: number, id: number, emisorId: number, opciones?: { sinCorreo?: boolean }): Promise<ResultadoEmision> {
  const m = manejador(tipoDoc);
  const [doc] = await sql<{ clave: string; estado: number }[]>`
    select ${sql(m.colClave)} clave, estado from ${sql(m.tabla)} where id = ${id} and ${sql(m.colEmisor)} = ${emisorId}`;
  if (!doc?.clave || doc.clave.length !== 49) return { ok: false, estado: doc?.estado ?? 0, mensaje: 'El comprobante no tiene clave de acceso' };
  const ambiente = doc.clave.charAt(23) as Ambiente;
  const r = await consultarAutorizacion(ambiente, doc.clave);
  if (r.estado === 'AUTORIZADO') {
    // El RIDE ya no se guarda (decidido el 20/11/2026): se genera al momento con los datos y la autorizacion
    // El XML autorizado se guarda comprimido (gzip) y se descarta el firmado: el autorizado ya lo contiene
    const { comprimirXml } = await import('./xmlGuardado');
    await guardarDocumento(tipoDoc, id, r.xmlAutorizacion
      ? { xml_retornado: null, xml_retornado_gz: comprimirXml(r.xmlAutorizacion), xml_firmado: null, valido: true, mensajes: null }
      : { xml_retornado: null, valido: true, mensajes: null });
    await cambiarEstado(tipoDoc, id, ESTADO.AUTORIZADO, r.fechaAutorizacion);
    await desencolar(tipoDoc, id);
    // En la revisión a granel (comprobantes antiguos) no se envía correo al cliente
    if (opciones?.sinCorreo) return { ok: true, estado: ESTADO.AUTORIZADO, mensaje: 'Autorizado por el SRI.' };
    const correo = await enviarAlReceptor(tipoDoc, id).catch((e) => (e as Error).message);
    return {
      ok: true,
      estado: ESTADO.AUTORIZADO,
      // Si el cliente no tiene correo (p. ej. Consumidor final) no es un error: simplemente no se envía.
      mensaje: `Autorizado por el SRI.${correo === SIN_CORREO ? '' : correo ? ` (No se pudo enviar el correo: ${correo})` : ' Se envió el correo al cliente.'}`,
    };
  }
  if (r.estado === 'NO AUTORIZADO') {
    const msg = textoMensajes(r.mensajes) || 'No autorizado por el SRI';
    await guardarDocumento(tipoDoc, id, { mensajes: msg });
    await cambiarEstado(tipoDoc, id, ESTADO.NO_AUTORIZADO);
    await desencolar(tipoDoc, id);
    return { ok: false, estado: ESTADO.NO_AUTORIZADO, mensaje: msg };
  }
  if (r.estado === 'SIN RESPUESTA' && doc.estado !== ESTADO.RECIBIDO) {
    return { ok: false, estado: doc.estado, mensaje: 'El SRI no tiene registrado este comprobante. Envíelo nuevamente.' };
  }
  return { ok: true, estado: ESTADO.RECIBIDO, mensaje: 'La autorización está en proceso en el SRI.' };
}

const SIN_CORREO = 'El receptor no tiene correo registrado';

/** Envia RIDE y XML autorizado al correo del receptor */
export async function enviarAlReceptor(tipoDoc: number, id: number, destinoManual?: string): Promise<string | null> {
  const m = manejador(tipoDoc);
  const datos = await m.datosCorreo(id);
  const destino = destinoManual || datos.correo;
  if (!destino) return SIN_CORREO;
  // Comprobantes traídos del sistema anterior no tienen PDF guardado: se regenera desde los datos.
  const [x0] = await sql<{ xml_retornado: string | null; xml_retornado_gz: Uint8Array | null }[]>`
    select xml_retornado::text, xml_retornado_gz from documentos_electronicos
    where id_tipo_comprobante = ${tipoDoc} and id_comprobante = ${id} and (xml_retornado is not null or xml_retornado_gz is not null)
    order by id desc limit 1`;
  const x = x0 ? { xml_retornado: xmlAutorizado(x0.xml_retornado, x0.xml_retornado_gz) } : undefined;
  const [est] = await sql<{ estado: number }[]>`select estado from ${sql(m.tabla)} where id = ${id}`;
  if (!x?.xml_retornado || est?.estado !== ESTADO.AUTORIZADO) return 'El comprobante no está autorizado';
  const d = { xml_retornado: x.xml_retornado, ride: await obtenerRide(tipoDoc, id) };
  const [e] = await sql<{ id: number; nombre_comercial: string; razon_social: string; clave: string }[]>`
    select e.id, e.nombre_comercial, e.razon_social, x.${sql(m.colClave)} clave
    from ${sql(m.tabla)} x join emisor e on e.id = x.${sql(m.colEmisor)} where x.id = ${id}`;
  const asunto = `${e.nombre_comercial} ${m.nombre} #${datos.numero}`;
  const html =
    `<p>Te saluda ${e.nombre_comercial}.</p><p>Estimado(a) ${datos.receptor}</p>` +
    `<p>Ha recibido un documento electrónico (${m.nombre} ${datos.numero}) a través de este medio.</p>` +
    `<p>Adjunto encontrará el RIDE en PDF y el archivo XML autorizado por el SRI.</p>` +
    (datos.total != null ? `<p>Valor total: $${money(datos.total)}</p>` : '') +
    `<p>Atentamente,</p><p>${e.razon_social}</p>`;
  const err = await enviarCorreoEmisor(e.id, destino, asunto, html, [
    { nombre: `${e.clave}.pdf`, contenido: d.ride, tipo: 'application/pdf' },
    ...(d.xml_retornado ? [{ nombre: `${e.clave}.xml`, contenido: d.xml_retornado, tipo: 'application/xml' }] : []),
  ]);
  if (err) await registrarLog(`Correo ${m.nombre} ${id}: ${err}`);
  try {
    await sql`insert into envio_correo (id_emisor, id_tipo_comprobante, id_comprobante, destino, ok, error)
      values (${e.id}, ${tipoDoc}, ${id}, ${destino}, ${!err}, ${err ? err.slice(0, 500) : null})`;
  } catch { /* registro opcional */ }
  return err;
}

/**
 * Procesa un comprobante de la cola de pendientes:
 *  - Finalizado (el SRI nunca lo recibio, p. ej. por un error interno del SRI): se reenvia con la misma clave y numero.
 *  - Recibido: se consulta la autorizacion.
 * Si `omitirReenvio` es true (el SRI fallo con otro comprobante en esta misma pasada) no se reenvia, para no
 * esperar el tiempo de respuesta del SRI por cada uno.
 */
export async function procesarPendiente(
  tipoDoc: number,
  id: number,
  emisorId: number,
  omitirReenvio = false,
): Promise<ResultadoEmision> {
  const m = manejador(tipoDoc);
  const [doc] = await sql<{ estado: number }[]>`
    select estado from ${sql(m.tabla)} where id = ${id} and ${sql(m.colEmisor)} = ${emisorId}`;
  if (!doc) return { ok: false, estado: 0, mensaje: 'Comprobante no encontrado' };
  if (doc.estado === ESTADO.AUTORIZADO || doc.estado === ESTADO.ANULADO) {
    await desencolar(tipoDoc, id);
    return { ok: true, estado: doc.estado, mensaje: 'Ya no está pendiente' };
  }
  if (doc.estado === ESTADO.FINALIZADO) {
    if (omitirReenvio) return { ok: false, estado: doc.estado, fallaSri: true, mensaje: 'No se reenvió: el SRI sigue sin responder bien; queda en la cola.' };
    return emitir(tipoDoc, id, emisorId, { esperarAutorizacion: false });
  }
  return consultarAutorizacionYGuardar(tipoDoc, id, emisorId);
}

/** Procesa la cola de comprobantes pendientes (reenvio de no recibidos y consulta de autorizacion) */
export async function procesarCola(limite = 25) {
  const pendientes = await sql<{ id_comprobante: number; id_tipo_comprobante: number }[]>`
    select id_comprobante, id_tipo_comprobante from cola_envio_comprobantes order by id_documento_electronico limit ${limite}`;
  const resultados: string[] = [];
  let sriFallando = false;
  for (const p of pendientes) {
    try {
      const m = manejador(p.id_tipo_comprobante);
      const [x] = await sql<{ emisor: number }[]>`select ${sql(m.colEmisor)} emisor from ${sql(m.tabla)} where id = ${p.id_comprobante}`;
      if (!x) {
        await desencolar(p.id_tipo_comprobante, p.id_comprobante);
        continue;
      }
      const r = await procesarPendiente(p.id_tipo_comprobante, p.id_comprobante, x.emisor, sriFallando);
      if (r.fallaSri) sriFallando = true;
      resultados.push(`${m.nombre} ${p.id_comprobante}: ${r.mensaje}`);
    } catch (e) {
      resultados.push(`${p.id_tipo_comprobante}/${p.id_comprobante}: ${(e as Error).message}`);
    }
  }
  return resultados;
}

/**
 * RIDE en PDF, generado al momento. Si el comprobante esta autorizado lleva el numero y la fecha de autorizacion.
 * (Los RIDE guardados de antes se siguen usando mientras existan.)
 */
export async function obtenerRide(tipoDoc: number, id: number): Promise<Uint8Array> {
  const [d] = await sql<{ ride: Uint8Array | null }[]>`
    select ride from documentos_electronicos where id_tipo_comprobante = ${tipoDoc} and id_comprobante = ${id} and ride is not null
    order by id desc limit 1`;
  if (d?.ride) return d.ride;
  const m = manejador(tipoDoc);
  const [c] = await sql<{ estado: number; fecha_autorizacion: Date | null; clave: string | null }[]>`
    select estado, fecha_autorizacion, ${sql(m.colClave)} clave from ${sql(m.tabla)} where id = ${id}`;
  const aut = c && c.estado === ESTADO.AUTORIZADO && c.clave
    ? { numeroAutorizacion: c.clave, fechaAutorizacion: c.fecha_autorizacion ? new Date(c.fecha_autorizacion).toISOString().slice(0, 19) : null }
    : {};
  return generarRide(await conImpresion(tipoDoc, id, await m.modeloRide(id, aut)));
}
