import { NextResponse, type NextRequest } from 'next/server';
import { jwtVerify } from 'jose';

// /api/cron: lo llama Vercel Cron; la ruta exige el secreto CRON_SECRET
// /landing.html y /legales: página pública de la facturación electrónica (factura.sidoit.com) y sus documentos legales
const PUBLICAS = ['/login', '/recuperar', '/api/salud', '/api/cron', '/landing.html', '/legales'];
const HOST_LANDING = /^factura\./i;

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  // factura.sidoit.com muestra la página pública; «Ingresar» lleva a fc.sidoit.com
  if (HOST_LANDING.test(req.headers.get('host') ?? '') && pathname === '/') {
    const url = req.nextUrl.clone(); url.pathname = '/landing.html'; return NextResponse.rewrite(url);
  }
  if (PUBLICAS.some((p) => pathname === p || pathname.startsWith(p + '/'))) return NextResponse.next();
  const token = req.cookies.get('fe_sesion')?.value;
  let valido = false;
  let vencida = false;
  if (token && process.env.SESSION_SECRET) {
    try {
      const { payload } = await jwtVerify(token, new TextEncoder().encode(process.env.SESSION_SECRET));
      // Terminó el período de habilitación del emisor: se cierra la sesión aunque estuviera abierta
      vencida = payload.vence != null && Date.now() >= Number(payload.vence);
      valido = !vencida;
    } catch {
      valido = false;
    }
  }
  if (!valido) {
    if (pathname.startsWith('/api/')) {
      const r = NextResponse.json({ error: vencida ? 'La habilitación del emisor terminó' : 'Sesión expirada' }, { status: 401 });
      if (vencida) r.cookies.delete('fe_sesion');
      return r;
    }
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.search = vencida ? '?vencida=1' : '';
    const r = NextResponse.redirect(url);
    if (vencida) r.cookies.delete('fe_sesion');
    return r;
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|logo.svg|manifest.webmanifest|icon-192.png|icon-512.png|apple-touch-icon.png).*)'],
};
