'use server';
import { revalidatePath } from 'next/cache';
import { requerirAdminSistema } from '@/lib/auth';
import type { EstadoForm } from '../_comun/Msg';
import type { ConfigSuscripcion } from '@/lib/suscripcion';

const entero = (v: unknown, min: number, max: number) => { const n = Number(String(v ?? '').trim()); return Number.isInteger(n) && n >= min && n <= max ? n : null; };

/** Guarda período de prueba, planes, avisos y días de gracia */
export async function guardarConfiguracion(_p: EstadoForm, form: FormData): Promise<EstadoForm> {
  await requerirAdminSistema();
  const dias_prueba = entero(form.get('dias_prueba'), 0, 365);
  const aviso_desde = entero(form.get('aviso_desde'), 1, 90);
  const ventana_desde = entero(form.get('ventana_desde'), 0, 30);
  const gracia = entero(form.get('gracia'), 0, 30);
  if (dias_prueba == null) return { mensaje: 'Días de prueba: un número de 0 a 365' };
  if (aviso_desde == null) return { mensaje: 'Aviso en Inicio: de 1 a 90 días' };
  if (ventana_desde == null) return { mensaje: 'Ventana al ingresar: de 0 a 30 días' };
  if (gracia == null) return { mensaje: 'Días de gracia: de 0 a 30' };
  const correos = [...new Set(String(form.get('correos') ?? '').split(/[,\s;]+/).filter(Boolean).map((x) => entero(x, 0, 90)))];
  if (correos.some((x) => x == null)) return { mensaje: 'Correos: escriba los días separados por comas, ej. 15, 7, 3, 1, 0' };
  const nombres = form.getAll('plan_nombre').map(String), meses = form.getAll('plan_meses').map(String), precios = form.getAll('plan_precio').map(String);
  const planes = [];
  for (let i = 0; i < nombres.length; i++) {
    const nombre = nombres[i].trim().slice(0, 40);
    if (!nombre && !meses[i]?.trim() && !precios[i]?.trim()) continue;
    const m = entero(meses[i], 1, 60);
    const p = Number(String(precios[i] ?? '').replace(',', '.'));
    if (!nombre || m == null || !(p > 0) || p > 100000) return { mensaje: `Plan ${i + 1}: complete nombre, meses (1 a 60) y precio` };
    planes.push({ nombre, meses: m, precio: Math.round(p * 100) / 100 });
  }
  if (!planes.length) return { mensaje: 'Debe haber al menos un plan' };
  if (new Set(planes.map((p) => p.nombre.toLowerCase())).size !== planes.length) return { mensaje: 'Hay dos planes con el mismo nombre' };
  const c: ConfigSuscripcion = {
    dias_prueba, planes, aviso_desde, ventana_desde, gracia, correos: (correos as number[]).sort((a, b) => b - a),
    iva_incluido: form.get('iva_incluido') === 'on',
  };
  const { guardarConfigSuscripcion } = await import('@/lib/suscripcion');
  await guardarConfigSuscripcion(c);
  revalidatePath('/admin/configuracion');
  return { ok: true, mensaje: 'Configuración guardada' };
}
