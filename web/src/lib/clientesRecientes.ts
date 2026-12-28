'use client';
/**
 * Clientes recientes: los últimos clientes que este usuario buscó y eligió EN ESTE DISPOSITIVO.
 * Se guardan en el navegador (no consultan la base de datos), separados por empresa.
 */
export type ClienteReciente = { id: number; nombre: string; identificacion: string };

const MAXIMO = 6;

function empresaActual(): string {
  if (typeof document === 'undefined') return '';
  return (document.querySelector('.shell') as HTMLElement | null)?.dataset.emisor ?? '';
}
const clave = () => `clientes.recientes.${empresaActual()}`;

export function leerRecientes(): ClienteReciente[] {
  try {
    const v = JSON.parse(localStorage.getItem(clave()) || '[]');
    return Array.isArray(v) ? v.filter((x) => x && typeof x.id === 'number').slice(0, MAXIMO) : [];
  } catch {
    return [];
  }
}

export function recordarCliente(c: ClienteReciente) {
  if (!empresaActual()) return;
  try {
    const lista = [c, ...leerRecientes().filter((x) => x.id !== c.id)].slice(0, MAXIMO);
    localStorage.setItem(clave(), JSON.stringify(lista));
  } catch { /* sin almacenamiento: no pasa nada */ }
}

export function borrarRecientes() {
  try { localStorage.removeItem(clave()); } catch { /* */ }
}
