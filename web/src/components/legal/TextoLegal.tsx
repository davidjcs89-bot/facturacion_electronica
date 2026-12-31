/** Texto legal sencillo: «# Título», «- punto» y párrafos (sin HTML: nada del texto se ejecuta) */
export function TextoLegal({ texto }: { texto: string }) {
  const bloques: React.ReactNode[] = [];
  let lista: string[] = [];
  const cerrarLista = () => { if (lista.length) { bloques.push(<ul key={bloques.length}>{lista.map((l, i) => <li key={i}>{l}</li>)}</ul>); lista = []; } };
  for (const linea of texto.split(/\r?\n/)) {
    const l = linea.trim();
    if (!l) { cerrarLista(); continue; }
    if (/^[-•*]\s+/.test(l)) { lista.push(l.replace(/^[-•*]\s+/, '')); continue; }
    cerrarLista();
    const h = l.match(/^(#{1,3})\s+(.*)$/);
    if (h) bloques.push(h[1].length === 1 ? <h3 key={bloques.length}>{h[2]}</h3> : <h4 key={bloques.length}>{h[2]}</h4>);
    else bloques.push(<p key={bloques.length}>{l}</p>);
  }
  cerrarLista();
  return <div className="texto-legal">{bloques}</div>;
}
