import Link from 'next/link';

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/** Opciones de periodo: últimos 18 meses o semestres */
export function opcionesPeriodo(hoy: string, semestral: boolean) {
  const [a, m] = hoy.split('-').map(Number);
  if (semestral) {
    const l: [string, string][] = [];
    for (let y = a; y >= a - 3; y--) {
      if (y < a || m > 6) l.push([`${y}-S2`, `Julio a diciembre ${y}`]);
      l.push([`${y}-S1`, `Enero a junio ${y}`]);
    }
    return l.filter(([v]) => !(v === `${a}-S2` && m <= 6));
  }
  const l: [string, string][] = [];
  for (let i = 0; i < 18; i++) { const d = new Date(Date.UTC(a, m - 1 - i, 1)); l.push([d.toISOString().slice(0, 7), `${MESES[d.getUTCMonth()]} ${d.getUTCFullYear()}`]); }
  return l;
}

export function NavDeclaraciones({ activo }: { activo: string }) {
  return (
    <nav className="cb-tabs">
      {[['/declaraciones/iva', 'IVA (104)'], ['/declaraciones/retenciones', 'Retenciones (103)'], ['/declaraciones/ats', 'ATS']].map(([h, t]) =>
        <Link key={h} href={h} className={activo === h ? 'on' : ''}>{t}</Link>)}
    </nav>
  );
}
