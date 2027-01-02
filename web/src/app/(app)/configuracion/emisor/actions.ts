'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requerirSesion, requerirEmisor, ROL_ADMIN_SISTEMA } from '@/lib/auth';
import { guardarSesion } from '@/lib/session';
import { sql } from '@/lib/db';
import { entero, texto } from '@/lib/params';
import { leerCertificado } from '@/lib/sri/firma';
import { cifrar } from '@/lib/cifrado';
import { rucValido } from '@/lib/validaciones';

export type Estado = { ok?: boolean; mensaje?: string };

function datosForm(form: FormData) {
  return {
    ruc: texto(form.get('ruc')),
    razon_social: texto(form.get('razon_social')).toUpperCase(),
    nombre_comercial: texto(form.get('nombre_comercial')).toUpperCase(),
    direccion_matriz: texto(form.get('direccion_matriz')).toUpperCase(),
    obligado_conta: form.get('obligado_conta') === 'on',
    cintirbuyente_especial: form.get('cintirbuyente_especial') === 'on',
    numero_con_especial: texto(form.get('numero_con_especial')) || null,
    tipo_ambiente: entero(form.get('tipo_ambiente')) ?? 1,
    id_impuesto_iva_actual: entero(form.get('id_impuesto_iva_actual')) ?? 101,
    adicionales_comprobantes: texto(form.get('adicionales_comprobantes')) || null,
    control_inventario: form.get('control_inventario') === 'on',
    agente_retencion: form.get('agente_retencion') === 'on',
  };
}

function validar(d: ReturnType<typeof datosForm>): string | null {
  if (!rucValido(d.ruc)) return 'El RUC debe tener 13 dígitos';
  if (!d.razon_social) return 'Ingrese la razón social';
  if (d.razon_social.length > 40 || d.nombre_comercial.length > 40) return 'Razón social y nombre comercial: máximo 40 caracteres';
  if (!d.nombre_comercial) return 'Ingrese el nombre comercial';
  if (!d.direccion_matriz) return 'Ingrese la dirección matriz';
  if (d.cintirbuyente_especial && !d.numero_con_especial) return 'Ingrese el número de contribuyente especial';
  return null;
}

/** Actualiza los datos del emisor de la sesion */
export async function guardarEmisor(_p: Estado, form: FormData): Promise<Estado> {
  const s = await requerirEmisor();
  const d = datosForm(form);
  const err = validar(d);
  if (err) return { mensaje: err };
  const [otro] = await sql`select 1 from emisor where trim(ruc) = ${d.ruc} and id <> ${s.emisorId} limit 1`;
  if (otro) return { mensaje: `El RUC ${d.ruc} ya pertenece a otra empresa del sistema.` };
  await sql`update emisor set ${sql(d)}, fecha_modificacion = now() at time zone 'America/Guayaquil' where id = ${s.emisorId}`;
  revalidatePath('/', 'layout');
  return { ok: true, mensaje: 'Datos del emisor guardados' };
}

/** Crea el emisor para un usuario que aun no tiene (primer ingreso) */
export async function crearEmisor(_p: Estado, form: FormData): Promise<Estado> {
  const s = await requerirSesion();
  if (s.emisorId) return { mensaje: 'Ya tiene un emisor configurado' };
  const d = datosForm(form);
  const err = validar(d);
  if (err) return { mensaje: err };
  // RUC ya registrado: no se crea un emisor repetido (ni un nuevo periodo de prueba); se avisa al administrador
  const [ya] = await sql<{ id: number; razon_social: string }[]>`select id, razon_social from emisor where trim(ruc) = ${d.ruc} limit 1`;
  if (ya) {
    await avisarRucRepetido(s.uid, d.ruc, ya.id, ya.razon_social).catch(() => undefined);
    return { mensaje: `El RUC ${d.ruc} ya está registrado en el sistema. Escríbanos por WhatsApp al +593 99 385 8433 y le damos acceso a esa empresa. Ya le avisamos al administrador.` };
  }
  // RUC de una empresa borrada por falta de uso: se registra de nuevo, pero sin días de prueba gratis
  const [borrado] = await sql`select 1 from ruc_borrado where ruc = ${d.ruc}`;
  const [e] = await sql<{ id: number }[]>`
    insert into emisor ${sql({ ...d, contrasena: '', estado: 1 })} returning id`;
  if (borrado) {
    await sql`insert into emisor_habilitacion (id_emisor, fecha_desde, fecha_hasta)
      values (${e.id}, now() at time zone 'America/Guayaquil', ((now() at time zone 'America/Guayaquil')::date - 1)::timestamp + interval '23 hours 59 minutes')`;
    await guardarSesion({ ...s, emisorId: e.id });
    redirect('/configuracion/suscripcion');
  }
  // Período de prueba configurable (Administración › Configuración del sistema)
  const { configSuscripcion } = await import('@/lib/suscripcion');
  const cfg = await configSuscripcion();
  const [hab] = await sql<{ hasta: string }[]>`insert into emisor_habilitacion (id_emisor, fecha_desde, fecha_hasta)
    values (${e.id}, now() at time zone 'America/Guayaquil',
      ((now() at time zone 'America/Guayaquil')::date + ${cfg.dias_prueba}::int)::timestamp + interval '23 hours 59 minutes')
    returning to_char(fecha_hasta, 'DD/MM/YYYY') hasta`;
  // Correo de bienvenida con el período de prueba (si falla no impide continuar)
  try {
    const [u] = await sql<{ correo: string | null; nombre: string | null }[]>`select lower(correo) correo, nombre from usuario where id = ${s.uid}`;
    if (u?.correo) {
      const { enviarCorreo } = await import('@/lib/correo');
      const planes = cfg.planes.map((p) => `${p.nombre} $${p.precio.toFixed(2)}`).join(' · ');
      await enviarCorreo(u.correo, 'Bienvenido: su período de prueba gratis - Facturación Electrónica',
        `<p>Hola${u.nombre ? ' ' + u.nombre.replace(/[<>&]/g, '') : ''},</p><p>Su empresa quedó registrada. Tiene <strong>${cfg.dias_prueba} días de prueba gratis</strong>, hasta el <strong>${hab.hasta}</strong>.</p>` +
        `<p>Antes de que termine le avisaremos para renovar. Planes: ${planes}${cfg.iva_incluido ? ' (IVA incluido)' : ' + IVA'}.</p>`);
    }
  } catch { /* sin correo no se detiene el registro */ }
  if (s.rol !== ROL_ADMIN_SISTEMA) await sql`update usuario set id_emisor = ${e.id} where id = ${s.uid}`;
  await guardarSesion({ ...s, emisorId: e.id });
  redirect('/configuracion/puntos-emision?bienvenida=1');
}

const MAX_FIRMA = 200 * 1024;
const MAX_LOGO = 400 * 1024;

export async function subirFirma(_p: Estado, form: FormData): Promise<Estado> {
  const s = await requerirEmisor();
  const archivo = form.get('archivo');
  const clave = String(form.get('clave') ?? '');
  if (!(archivo instanceof File) || archivo.size === 0) return { mensaje: 'Elija el archivo de firma (.p12 o .pfx)' };
  if (archivo.size > MAX_FIRMA) return { mensaje: 'El archivo es demasiado grande para ser una firma electrónica' };
  if (!clave) return { mensaje: 'Ingrese la clave de la firma' };
  const bytes = Buffer.from(await archivo.arrayBuffer());
  let cert;
  try {
    cert = leerCertificado(bytes, clave);
  } catch (e) {
    return { mensaje: (e as Error).message };
  }
  if (cert.validoHasta < new Date()) return { mensaje: `La firma venció el ${cert.validoHasta.toLocaleDateString('es-EC')}` };
  await sql`
    insert into firma_emisor (id_emisor, archivo, nombre_archivo, clave_cifrada, titular, valido_desde, valido_hasta)
    values (${s.emisorId}, ${bytes}, ${archivo.name}, ${cifrar(clave)}, ${cert.titular}, ${cert.validoDesde}, ${cert.validoHasta})
    on conflict (id_emisor) do update set archivo = excluded.archivo, nombre_archivo = excluded.nombre_archivo,
      clave_cifrada = excluded.clave_cifrada, titular = excluded.titular, valido_desde = excluded.valido_desde,
      valido_hasta = excluded.valido_hasta, fecha_carga = now() at time zone 'America/Guayaquil'`;
  revalidatePath('/configuracion/emisor');
  return { ok: true, mensaje: `Firma de ${cert.titular} cargada (válida hasta ${cert.validoHasta.toLocaleDateString('es-EC')})` };
}

export async function subirLogo(_p: Estado, form: FormData): Promise<Estado> {
  const s = await requerirEmisor();
  const archivo = form.get('logo');
  if (!(archivo instanceof File) || archivo.size === 0) return { mensaje: 'Elija una imagen PNG o JPG' };
  if (archivo.size > MAX_LOGO) return { mensaje: 'El logo no debe superar 400 KB' };
  const bytes = Buffer.from(await archivo.arrayBuffer());
  const esPng = bytes.subarray(0, 4).toString('hex') === '89504e47';
  const esJpg = bytes.subarray(0, 2).toString('hex') === 'ffd8';
  if (!esPng && !esJpg) return { mensaje: 'Formato no soportado: use PNG o JPG' };
  await sql`
    insert into logo_emisor (id_emisor, contenido, tipo_mime) values (${s.emisorId}, ${bytes}, ${esPng ? 'image/png' : 'image/jpeg'})
    on conflict (id_emisor) do update set contenido = excluded.contenido, tipo_mime = excluded.tipo_mime,
      fecha_carga = now() at time zone 'America/Guayaquil'`;
  revalidatePath('/configuracion/emisor');
  return { ok: true, mensaje: 'Logo actualizado' };
}

export async function quitarLogo() {
  const s = await requerirEmisor();
  await sql`delete from logo_emisor where id_emisor = ${s.emisorId}`;
  revalidatePath('/configuracion/emisor');
}

/** Guarda las redes y la página web que salen al pie del PDF de las facturas */
export async function guardarEnlaces(_p: Estado, form: FormData): Promise<Estado> {
  const s = await requerirEmisor();
  const { validarEnlaces, enlacesPdf, MAX_ENLACES } = await import('@/lib/enlacesRide');
  const r = validarEnlaces({
    instagram: texto(form.get('instagram')), tiktok: texto(form.get('tiktok')), facebook: texto(form.get('facebook')),
    whatsapp: texto(form.get('whatsapp')), web: texto(form.get('web')), frase: texto(form.get('frase')),
  });
  if (r.error || !r.datos) return { mensaje: r.error };
  const vacio = !Object.values(r.datos).some(Boolean);
  await sql`update emisor set enlaces_ride = ${vacio ? null : sql.json(r.datos)} where id = ${s.emisorId}`;
  revalidatePath('/configuracion/emisor');
  const n = Object.entries(r.datos).filter(([k, v]) => k !== 'frase' && v).length;
  const extra = n > MAX_ENLACES ? ` En el PDF salen solo los ${MAX_ENLACES} primeros (${enlacesPdf(r.datos).map((l) => l.etiqueta).join(', ')}).` : '';
  return { ok: true, mensaje: `Guardado. Las facturas mostrarán estos enlaces al pie del PDF.${extra}` };
}

/** Guarda los datos de contacto de la empresa (llegan como JSON del formulario) */
export async function guardarContacto(_p: Estado, form: FormData): Promise<Estado> {
  const s = await requerirEmisor();
  const { validarContacto } = await import('@/lib/contactoEmpresa');
  let datos: unknown;
  try { datos = JSON.parse(String(form.get('datos') ?? '{}')); } catch { return { mensaje: 'Datos no válidos' }; }
  const r = validarContacto(datos as import('@/lib/contactoEmpresa').ContactoEmpresa);
  if (r.error || !r.datos) return { mensaje: r.error };
  await sql`update emisor set contacto = ${sql.json(r.datos)} where id = ${s.emisorId}`;
  revalidatePath('/configuracion/emisor');
  revalidatePath('/');
  return { ok: true, mensaje: 'Datos de contacto guardados' };
}

/** Correo al administrador: alguien intentó registrar un RUC que ya existe */
async function avisarRucRepetido(uid: number, ruc: string, idEmisor: number, razon: string) {
  const [u] = await sql<{ nombre_usuario: string; nombre: string | null; apellido: string | null; correo: string | null; telefono: string | null }[]>`
    select nombre_usuario, nombre, apellido, correo, null::text telefono from usuario where id = ${uid}`;
  const admins = await sql<{ correo: string }[]>`select distinct lower(correo) correo from usuario where id_rol = 1 and estado = 1 and coalesce(correo, '') <> ''`;
  const { enviarCorreo, registrarLog } = await import('@/lib/correo');
  const quien = `${u?.nombre_usuario ?? uid}${u?.nombre ? ` (${[u.nombre, u.apellido].filter(Boolean).join(' ')})` : ''}${u?.correo ? ` · ${u.correo}` : ''}`;
  await registrarLog(`RUC repetido: el usuario ${quien} intentó registrar el RUC ${ruc}, que ya es del emisor ${idEmisor} ${razon}`);
  const esc = (t: string) => t.replace(/[<>&]/g, '');
  for (const a of admins) {
    await enviarCorreo(a.correo, `RUC ya registrado: ${ruc}`,
      `<p>El usuario <strong>${esc(quien)}</strong> intentó registrar el RUC <strong>${esc(ruc)}</strong>, que ya es de la empresa <strong>${esc(razon)}</strong> (emisor ${idEmisor}).</p>` +
      `<p>Si corresponde, vincúlelo a esa empresa desde Administración › Usuarios.</p>`).catch(() => undefined);
  }
}
