'use server';
import { revalidatePath } from 'next/cache';
import readXlsxFile from 'read-excel-file/node';
import { requerirEmisor } from '@/lib/auth';
import { sql } from '@/lib/db';
import { enModoDemo, MAX_FILAS_EXCEL_DEMO } from '@/lib/demo';
import { cedulaValida, rucValido, emailValido, provinciaDeIdentificacion } from '@/lib/validaciones';
import { direccionDeUbicacion } from '@/lib/ubicacion';
import { TIPO_IDENTIFICACION, TIPO_CLIENTE, IDENTIFICACION_CONSUMIDOR_FINAL } from '@/lib/constantes';
import { hoyEcuadorISO } from '@/lib/formato';

/**
 * Importación de artículos y contactos desde Excel.
 * Paso 1 (leer*): lee el archivo, valida cada fila y dice qué se crea, qué se actualiza y qué tiene error. No guarda nada.
 * Paso 2 (importar*): recibe las filas leídas, las vuelve a validar en el servidor y guarda en una sola transacción,
 * con inserciones por lotes (un archivo de 2.000 filas son pocas consultas).
 */

export type Crudo = Record<string, string>;
export type FilaVista = { fila: number; crudo: Crudo; estado: 'nuevo' | 'existe' | 'error' | 'ejemplo'; detalle: string };
export type Lectura = { filas?: FilaVista[]; mensaje?: string; tope?: number };
export type Resultado = { ok?: boolean; mensaje: string };

const MAX_FILAS = 2000;
const NO_APLICA_ICE = 99;
const NO_APLICA_IRBPNR = 100;

const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').replace(/\*/g, '').trim();
const celda = (v: unknown) => {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Math.round(v * 1e6) / 1e6);
  return String(v).trim();
};
const num = (v: string) => (v === '' ? NaN : Number(v.replace(/\$/g, '').replace(/\s/g, '').replace(',', '.')));

async function leerArchivo(form: FormData, columnas: Record<string, RegExp>, obligatorias: string[]) {
  const archivo = form.get('archivo');
  if (!(archivo instanceof File) || !archivo.size) return { error: 'Elija el archivo de Excel' };
  if (archivo.size > 5_000_000) return { error: 'El archivo es muy grande (máximo 5 MB)' };
  if (!/\.xlsx$/i.test(archivo.name)) return { error: 'El archivo debe ser Excel .xlsx (en Excel: Guardar como › Libro de Excel)' };
  let datos: unknown[][];
  try {
    const hojas = await readXlsxFile(Buffer.from(await archivo.arrayBuffer()));
    datos = (hojas[0]?.data ?? []) as unknown[][];
  } catch {
    return { error: 'No se pudo leer el archivo. Ábralo en Excel y guárdelo otra vez como .xlsx' };
  }
  const claves = Object.keys(columnas);
  const iCab = datos.slice(0, 20).findIndex((r) => r.some((c) => columnas[obligatorias[0]].test(norm(c))));
  if (iCab < 0) return { error: 'No se encontró la fila de títulos. Use la plantilla y no cambie los títulos de la fila 1.' };
  const cab = datos[iCab].map(norm);
  const pos: Record<string, number> = {};
  for (const k of claves) pos[k] = cab.findIndex((c) => columnas[k].test(c));
  const faltan = obligatorias.filter((k) => pos[k] < 0);
  if (faltan.length) return { error: `Faltan columnas en el Excel: ${faltan.join(', ')}. Descargue la plantilla para ver los títulos.` };
  const filas: { fila: number; crudo: Crudo }[] = [];
  datos.slice(iCab + 1).forEach((r, i) => {
    const crudo: Crudo = {};
    for (const k of claves) crudo[k] = pos[k] >= 0 ? celda(r[pos[k]]) : '';
    if (Object.values(crudo).every((v) => !v)) return;
    filas.push({ fila: iCab + i + 2, crudo });
  });
  return { filas };
}

/* ======================= ARTÍCULOS ======================= */

const COL_ART: Record<string, RegExp> = {
  codigo: /^codigo( principal)?$/, nombre: /^(nombre|descripcion)$/, tipo: /^tipo$/, precio: /^precio/, iva: /^iva/,
  costo: /^costo/, auxiliar: /^codigo auxiliar$/, stock: /^stock/,
};
const EJEMPLOS_ART = new Set(['BL-E040-M|BLUSA E040 BLANCA M', 'ENV|ENVÍO A DOMICILIO', 'LIB-01|LIBRO DE CUENTOS']);

type Articulo = { codigo: string; nombre: string; tipo: number; precio: number; iva: number | null; costo: number | null; auxiliar: string | null; stock: number };

function ivaDe(v: string): number | null | undefined {
  const x = norm(v).replace('%', '').trim();
  if (!x) return null; // vacío: el IVA actual de la empresa
  if (/^no objeto/.test(x)) return 4;
  if (/^exento/.test(x)) return 5;
  const n = Number(x.replace(',', '.'));
  const p = n > 0 && n < 1 ? Math.round(n * 100) : n; // Excel guarda 15% como 0,15
  return ({ 15: 101, 5: 102, 8: 103, 0: 1 } as Record<number, number>)[p];
}

function validarArticulo(c: Crudo): { a?: Articulo; error?: string } {
  const e: string[] = [];
  const codigo = c.codigo.trim();
  const nombre = c.nombre.trim().toUpperCase();
  if (!codigo) e.push('falta el código');
  else if (codigo.length > 25) e.push('código de más de 25 caracteres');
  if (!nombre) e.push('falta el nombre');
  else if (nombre.length > 300) e.push('nombre de más de 300 caracteres');
  const tipoTxt = norm(c.tipo);
  const tipo = !tipoTxt || /^art/.test(tipoTxt) ? 1 : /^serv/.test(tipoTxt) ? 2 : 0;
  if (!tipo) e.push('tipo debe ser Artículo o Servicio');
  const precio = num(c.precio);
  if (!Number.isFinite(precio)) e.push(c.precio ? 'el precio no es un número' : 'falta el precio');
  else if (precio < 0.01) e.push('el precio debe ser mayor a cero');
  const iva = ivaDe(c.iva);
  if (iva === undefined) e.push('IVA no válido (15%, 5%, 8%, 0%, No objeto o Exento)');
  const costo = c.costo ? num(c.costo) : null;
  if (costo != null && (!Number.isFinite(costo) || costo < 0)) e.push('el costo no es válido');
  const auxiliar = c.auxiliar.trim() || null;
  if (auxiliar && auxiliar.length > 25) e.push('código auxiliar de más de 25 caracteres');
  const stock = c.stock ? num(c.stock) : 0;
  if (!Number.isInteger(stock) || stock < 0) e.push('el stock inicial debe ser un número entero');
  if (e.length) return { error: e.join(' · ') };
  return { a: { codigo, nombre, tipo, precio: Math.round(precio * 10000) / 10000, iva: iva ?? null, costo, auxiliar, stock: tipo === 2 ? 0 : stock } };
}

async function revisarArticulos(emisorId: number, filas: { fila: number; crudo: Crudo }[]): Promise<FilaVista[]> {
  const validas = filas.map((f) => ({ ...f, v: validarArticulo(f.crudo) }));
  const codigos = [...new Set(validas.filter((f) => f.v.a).map((f) => f.v.a!.codigo.toUpperCase()))];
  const existentes = codigos.length
    ? await sql<{ codigo: string; nombre: string; precio: number }[]>`
        select distinct on (upper(codigo)) upper(codigo) codigo, nombre, precio::float precio from producto
        where id_emisor = ${emisorId} and upper(codigo) in ${sql(codigos)} order by upper(codigo), id`
    : [];
  const mapa = new Map(existentes.map((p) => [p.codigo, p]));
  const vistos = new Map<string, number>();
  const dinero = (n: number) => `$${n.toFixed(2).replace('.', ',')}`;
  return validas.map(({ fila, crudo, v }) => {
    if (EJEMPLOS_ART.has(`${crudo.codigo.trim()}|${crudo.nombre.trim().toUpperCase()}`)) return { fila, crudo, estado: 'ejemplo', detalle: 'Fila de ejemplo de la plantilla: no se importa' } as FilaVista;
    if (v.error) return { fila, crudo, estado: 'error', detalle: v.error } as FilaVista;
    const a = v.a!;
    const k = a.codigo.toUpperCase();
    if (vistos.has(k)) return { fila, crudo, estado: 'error', detalle: `Código repetido (también en la fila ${vistos.get(k)})` };
    vistos.set(k, fila);
    const ex = mapa.get(k);
    if (!ex) return { fila, crudo, estado: 'nuevo', detalle: a.stock ? `Nuevo · stock inicial ${a.stock}` : 'Nuevo' };
    const cambios: string[] = [];
    if (Math.abs(ex.precio - a.precio) > 0.00005) cambios.push(`precio ${dinero(ex.precio)} → ${dinero(a.precio)}`);
    if (ex.nombre !== a.nombre) cambios.push('nombre');
    return { fila, crudo, estado: 'existe', detalle: `Ya existe${cambios.length ? ` · ${cambios.join(' · ')}` : ' · sin cambios de precio ni nombre'}${a.stock ? ' · el stock inicial no se aplica a los que ya existen' : ''}` };
  });
}

export async function leerArticulos(_p: Lectura, form: FormData): Promise<Lectura> {
  const s = await requerirEmisor();
  const r = await leerArchivo(form, COL_ART, ['codigo', 'nombre', 'precio']);
  if ('error' in r) return { mensaje: r.error };
  const tope = (await enModoDemo(s.emisorId)) ? MAX_FILAS_EXCEL_DEMO : MAX_FILAS;
  if (!r.filas.length) return { mensaje: 'El archivo no tiene filas con datos' };
  return { filas: await revisarArticulos(s.emisorId, r.filas.slice(0, tope)), tope: r.filas.length > tope ? tope : undefined };
}

export async function importarArticulos(filas: { fila: number; crudo: Crudo }[], opciones: { existentes: 'actualizar' | 'saltar'; bodega: number | null }): Promise<Resultado> {
  try {
    const s = await requerirEmisor();
    const e = s.emisorId;
    const tope = (await enModoDemo(e)) ? MAX_FILAS_EXCEL_DEMO : MAX_FILAS;
    const vista = await revisarArticulos(e, filas.slice(0, tope));
    const buenas = vista.filter((f) => f.estado === 'nuevo' || f.estado === 'existe').map((f) => ({ ...f, a: validarArticulo(f.crudo).a! }));
    if (!buenas.length) return { mensaje: 'No hay filas válidas para importar' };
    const [emi] = await sql<{ id_impuesto_iva_actual: number | null }[]>`select id_impuesto_iva_actual from emisor where id = ${e}`;
    const ivaDefecto = emi?.id_impuesto_iva_actual ?? 101;
    const conStock = buenas.some((f) => f.estado === 'nuevo' && f.a.stock > 0);
    let bodega = opciones.bodega;
    if (bodega) {
      const [b] = await sql`select 1 from bodegas where id = ${bodega} and id_emisor = ${e}`;
      if (!b) return { mensaje: 'Bodega no válida' };
    } else if (conStock) return { mensaje: 'Elija la bodega donde entra el stock inicial' };
    if (!bodega) bodega = null;

    let creados = 0, actualizados = 0;
    await sql.begin(async (tx) => {
      const nuevos = buenas.filter((f) => f.estado === 'nuevo').map((f) => f.a);
      const ids = new Map<string, number>();
      for (let i = 0; i < nuevos.length; i += 500) {
        const lote = nuevos.slice(i, i + 500).map((a) => ({
          codigo: a.codigo, codigo_auxiliar: a.auxiliar, tipo_producto: a.tipo, nombre: a.nombre, precio: a.precio,
          codigo_iva: a.iva ?? ivaDefecto, codigo_ice: NO_APLICA_ICE, codigo_irbpnr: NO_APLICA_IRBPNR, id_emisor: e,
          costo_producto: a.costo ?? 0, cantidad_producto: 0,
        }));
        const r = await tx<{ id: number; codigo: string }[]>`insert into producto ${tx(lote)} returning id, codigo`;
        for (const x of r) ids.set(x.codigo.toUpperCase(), x.id);
        creados += r.length;
      }
      // Cada artículo nuevo queda registrado en la bodega (así las ventas descuentan su stock)
      if (bodega) {
        const enBodega = nuevos.filter((a) => a.tipo === 1).map((a) => ({ id_producto: ids.get(a.codigo.toUpperCase())!, id_bodega: bodega!, stock: 0 }));
        for (let i = 0; i < enBodega.length; i += 1000) await tx`insert into productos_x_bodega ${tx(enBodega.slice(i, i + 1000))}`;
        const conCant = nuevos.filter((a) => a.tipo === 1 && a.stock > 0);
        if (conCant.length) {
          const [ing] = await tx<{ id: number }[]>`insert into ingresos_bodega (id_emisor, fecha, id_bodega) values (${e}, ${hoyEcuadorISO()}::timestamp, ${bodega}) returning id`;
          const det = conCant.map((a) => ({ id_ingreso: ing.id, id_producto: ids.get(a.codigo.toUpperCase())!, cantidad: a.stock }));
          for (let i = 0; i < det.length; i += 1000) await tx`insert into ingresos_bodega_detalle ${tx(det.slice(i, i + 1000))}`;
          const ps = conCant.map((a) => ids.get(a.codigo.toUpperCase())!);
          const qs = conCant.map((a) => a.stock);
          await tx`update productos_x_bodega x set stock = x.stock + v.q
            from unnest(${ps}::int[], ${qs}::int[]) v(p, q) where x.id_producto = v.p and x.id_bodega = ${bodega}`;
        }
      }
      if (opciones.existentes === 'actualizar') {
        for (const f of buenas.filter((x) => x.estado === 'existe')) {
          const a = f.a;
          const r = await tx`
            update producto set nombre = ${a.nombre}, precio = ${a.precio}, tipo_producto = ${a.tipo},
              ${a.iva ? tx`codigo_iva = ${a.iva},` : tx``}
              ${a.costo != null ? tx`costo_producto = ${a.costo},` : tx``}
              ${a.auxiliar ? tx`codigo_auxiliar = ${a.auxiliar},` : tx``}
              fecha_modificacion = now() at time zone 'America/Guayaquil'
            where id = (select min(id) from producto where id_emisor = ${e} and upper(codigo) = upper(${a.codigo})) returning id`;
          actualizados += r.length;
        }
      }
    });
    revalidatePath('/productos');
    const saltados = opciones.existentes === 'saltar' ? buenas.filter((f) => f.estado === 'existe').length : 0;
    return { ok: true, mensaje: `Listo: ${creados} creados${actualizados ? `, ${actualizados} actualizados` : ''}${saltados ? `, ${saltados} ya existían y no se tocaron` : ''}.` };
  } catch (err) {
    return { mensaje: mensajeError(err) };
  }
}

/* ======================= CONTACTOS ======================= */

const COL_CON: Record<string, RegExp> = {
  identificacion: /^(identificacion|cedula|ruc|cedula o ruc|cedula\/ruc)/, nombre: /^(nombre|razon social)/, tipo: /^tipo$/,
  correo: /^(correo|email|e-mail)/, celular: /^(celular|movil)/, fijo: /^(telefono|telefono fijo|fijo)$/, direccion: /^direccion/, codigo: /^codigo$/,
};
const EJEMPLOS_CON = new Set(['0102030405|MARÍA PÉREZ', '1790011223001|COMERCIAL ANDES S.A.']);

type Contacto = {
  identificacion: string; tipoId: number; nombre: string; tipos: number[]; correo: string | null; celular: string | null;
  fijo: string | null; direccion: string | null; codigo: string | null; provincia: string | null; nota: string;
};

function validarContacto(c: Crudo): { k?: Contacto; error?: string } {
  const e: string[] = [];
  let ident = c.identificacion.replace(/[\s.-]/g, '');
  let nota = '';
  // Excel suele borrar el 0 inicial de la cédula: 9 dígitos → se agrega el 0 si así es válida
  if (/^\d{9}$/.test(ident) && cedulaValida('0' + ident)) { ident = '0' + ident; nota = 'se agregó el 0 inicial'; }
  if (/^\d{12}$/.test(ident) && rucValido('0' + ident) && cedulaValida(('0' + ident).slice(0, 10))) { ident = '0' + ident; nota = 'se agregó el 0 inicial'; }
  let tipoId = 0;
  if (!ident) e.push('falta la identificación');
  else if (ident === IDENTIFICACION_CONSUMIDOR_FINAL) e.push('consumidor final ya existe en el sistema');
  else if (/^\d{13}$/.test(ident)) { tipoId = TIPO_IDENTIFICACION.RUC; if (!rucValido(ident)) e.push('RUC no válido'); }
  else if (/^\d{10}$/.test(ident)) { tipoId = TIPO_IDENTIFICACION.CEDULA; if (!cedulaValida(ident)) e.push('cédula no válida'); }
  else if (/^\d+$/.test(ident)) e.push('la identificación debe tener 10 dígitos (cédula) o 13 (RUC)');
  else if (/^[A-Za-z0-9]{4,13}$/.test(ident)) tipoId = TIPO_IDENTIFICACION.PASAPORTE;
  else e.push('identificación no válida');
  const nombre = c.nombre.trim().toUpperCase();
  if (!nombre) e.push('falta el nombre');
  else if (nombre.length > 300) e.push('nombre muy largo');
  const t = norm(c.tipo);
  const tipos = !t || /^cli/.test(t) ? [TIPO_CLIENTE.CLIENTE] : /^prov/.test(t) ? [TIPO_CLIENTE.PROVEEDOR] : /^amb/.test(t) ? [TIPO_CLIENTE.CLIENTE, TIPO_CLIENTE.PROVEEDOR] : [];
  if (!tipos.length) e.push('tipo debe ser Cliente, Proveedor o Ambos');
  const correo = c.correo.trim().toUpperCase() || null;
  if (correo) {
    const malos = correo.split(/[;,]/).map((x) => x.trim()).filter((x) => x && !emailValido(x));
    if (malos.length) e.push(`correo no válido: ${malos.join(', ').toLowerCase()}`);
  }
  const tel = (v: string) => v.replace(/[^\d+]/g, '') || null;
  let celular = tel(c.celular);
  if (celular && /^9\d{8}$/.test(celular)) celular = '0' + celular; // 991234567 → 0991234567
  let fijo = tel(c.fijo);
  if (fijo && /^[2-7]\d{7}$/.test(fijo)) fijo = '0' + fijo;
  if (celular && celular.length > 20) e.push('celular muy largo');
  if (fijo && fijo.length > 20) e.push('teléfono muy largo');
  const codigo = c.codigo.trim() || null;
  if (e.length) return { error: e.join(' · ') };
  const provincia = provinciaDeIdentificacion(ident);
  const direccion = c.direccion.trim().toUpperCase().slice(0, 300) || direccionDeUbicacion(null, provincia);
  return { k: { identificacion: ident, tipoId, nombre, tipos, correo, celular, fijo, direccion, codigo, provincia, nota } };
}

async function revisarContactos(emisorId: number, filas: { fila: number; crudo: Crudo }[]): Promise<FilaVista[]> {
  const validas = filas.map((f) => ({ ...f, v: validarContacto(f.crudo) }));
  const idents = [...new Set(validas.filter((f) => f.v.k).map((f) => f.v.k!.identificacion))];
  const ya = idents.length
    ? await sql<{ identificacion: string; tipo_cliente: number }[]>`
        select identificacion, tipo_cliente from clientes where id_emisor = ${emisorId} and identificacion in ${sql(idents)}`
    : [];
  const existe = new Set(ya.map((x) => `${x.identificacion}|${x.tipo_cliente}`));
  const vistos = new Map<string, number>();
  return validas.map(({ fila, crudo, v }) => {
    if (EJEMPLOS_CON.has(`${crudo.identificacion.trim()}|${crudo.nombre.trim().toUpperCase()}`)) return { fila, crudo, estado: 'ejemplo', detalle: 'Fila de ejemplo de la plantilla: no se importa' } as FilaVista;
    if (v.error) return { fila, crudo, estado: 'error', detalle: v.error } as FilaVista;
    const k = v.k!;
    for (const t of k.tipos) {
      const clave = `${k.identificacion}|${t}`;
      if (vistos.has(clave)) return { fila, crudo, estado: 'error', detalle: `Identificación repetida (también en la fila ${vistos.get(clave)})` };
    }
    k.tipos.forEach((t) => vistos.set(`${k.identificacion}|${t}`, fila));
    const tipoTxt = k.tipoId === TIPO_IDENTIFICACION.RUC ? 'RUC' : k.tipoId === TIPO_IDENTIFICACION.CEDULA ? 'cédula' : 'pasaporte';
    const yaExiste = k.tipos.filter((t) => existe.has(`${k.identificacion}|${t}`));
    const nota = k.nota ? ` · ${k.nota}` : '';
    if (yaExiste.length === k.tipos.length) return { fila, crudo, estado: 'existe', detalle: `Ya existe${nota}` };
    if (yaExiste.length) return { fila, crudo, estado: 'nuevo', detalle: `Nuevo como ${existe.has(`${k.identificacion}|${TIPO_CLIENTE.CLIENTE}`) ? 'proveedor' : 'cliente'} · ya existía como ${existe.has(`${k.identificacion}|${TIPO_CLIENTE.CLIENTE}`) ? 'cliente' : 'proveedor'}${nota}` };
    return { fila, crudo, estado: 'nuevo', detalle: `Nuevo · ${tipoTxt}${nota}` };
  });
}

export async function leerContactos(_p: Lectura, form: FormData): Promise<Lectura> {
  const s = await requerirEmisor();
  const r = await leerArchivo(form, COL_CON, ['identificacion', 'nombre']);
  if ('error' in r) return { mensaje: r.error };
  const tope = (await enModoDemo(s.emisorId)) ? MAX_FILAS_EXCEL_DEMO : MAX_FILAS;
  if (!r.filas.length) return { mensaje: 'El archivo no tiene filas con datos' };
  return { filas: await revisarContactos(s.emisorId, r.filas.slice(0, tope)), tope: r.filas.length > tope ? tope : undefined };
}

export async function importarContactos(filas: { fila: number; crudo: Crudo }[], opciones: { existentes: 'completar' | 'reemplazar' | 'saltar' }): Promise<Resultado> {
  try {
    const s = await requerirEmisor();
    const e = s.emisorId;
    const tope = (await enModoDemo(e)) ? MAX_FILAS_EXCEL_DEMO : MAX_FILAS;
    const vista = await revisarContactos(e, filas.slice(0, tope));
    const buenas = vista.filter((f) => f.estado === 'nuevo' || f.estado === 'existe').map((f) => validarContacto(f.crudo).k!);
    if (!buenas.length) return { mensaje: 'No hay filas válidas para importar' };
    const idents = [...new Set(buenas.map((k) => k.identificacion))];
    let creados = 0, actualizados = 0, saltados = 0;
    await sql.begin(async (tx) => {
      const ya = await tx<{ id: number; identificacion: string; tipo_cliente: number }[]>`
        select distinct on (identificacion, tipo_cliente) id, identificacion, tipo_cliente from clientes
        where id_emisor = ${e} and identificacion in ${tx(idents)} order by identificacion, tipo_cliente, id`;
      const mapa = new Map(ya.map((x) => [`${x.identificacion}|${x.tipo_cliente}`, x.id]));
      const nuevos: Record<string, unknown>[] = [];
      for (const k of buenas) {
        for (const t of k.tipos) {
          const id = mapa.get(`${k.identificacion}|${t}`);
          if (!id) {
            nuevos.push({
              id_emisor: e, nombre_cliente: k.nombre, tipo_identificacion: k.tipoId, tipo_cliente: t, identificacion: k.identificacion,
              telefono_fijo: k.fijo, telefono_movil: k.celular, direccion: k.direccion, provincia: k.provincia, correo: k.correo, codigo: k.codigo,
            });
          } else if (opciones.existentes === 'saltar') {
            saltados++;
          } else if (opciones.existentes === 'reemplazar') {
            await tx`update clientes set nombre_cliente = ${k.nombre}, telefono_fijo = coalesce(${k.fijo}, telefono_fijo),
              telefono_movil = coalesce(${k.celular}, telefono_movil), direccion = coalesce(${k.direccion}, direccion),
              correo = coalesce(${k.correo}, correo), codigo = coalesce(${k.codigo}, codigo),
              fecha_modificacion = now() at time zone 'America/Guayaquil' where id = ${id}`;
            actualizados++;
          } else {
            const r = await tx`update clientes set
              telefono_fijo = coalesce(nullif(telefono_fijo, ''), ${k.fijo}), telefono_movil = coalesce(nullif(telefono_movil, ''), ${k.celular}),
              direccion = coalesce(nullif(direccion, ''), ${k.direccion}), correo = coalesce(nullif(correo, ''), ${k.correo}),
              codigo = coalesce(nullif(codigo, ''), ${k.codigo}), fecha_modificacion = now() at time zone 'America/Guayaquil'
              where id = ${id} returning id`;
            actualizados += r.length;
          }
        }
      }
      for (let i = 0; i < nuevos.length; i += 500) {
        const r = await tx`insert into clientes ${tx(nuevos.slice(i, i + 500))} returning id`;
        creados += r.length;
      }
    });
    revalidatePath('/clientes');
    return { ok: true, mensaje: `Listo: ${creados} creados${actualizados ? `, ${actualizados} actualizados` : ''}${saltados ? `, ${saltados} ya existían y no se tocaron` : ''}.` };
  } catch (err) {
    return { mensaje: mensajeError(err) };
  }
}

function mensajeError(err: unknown) {
  const m = (err as Error)?.message ?? '';
  if (/demostraci|l[ií]mite|tope/i.test(m)) return m; // topes del modo demostración (triggers de la base)
  console.error('importar', err);
  return 'No se pudo importar. No se guardó nada; revise el archivo e intente otra vez.';
}
