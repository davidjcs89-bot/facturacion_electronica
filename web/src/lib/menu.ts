export type ItemMenu = { href: string; texto: string };
export type GrupoMenu = { titulo: string; items: ItemMenu[]; soloAdminSistema?: boolean; requiereEmisor?: boolean };

export const MENU: GrupoMenu[] = [
  {
    titulo: 'Comprobantes',
    requiereEmisor: true,
    items: [
      { href: '/revision', texto: 'Revisión' },
      { href: '/facturas', texto: 'Facturas' },
      { href: '/notas-credito', texto: 'Notas de crédito' },
      { href: '/notas-debito', texto: 'Notas de débito' },
      { href: '/retenciones', texto: 'Retenciones' },
      { href: '/guias-remision', texto: 'Guías de remisión' },
      { href: '/liquidaciones', texto: 'Liquidaciones de compra' },
      { href: '/no-autorizados', texto: 'No autorizados' },
    ],
  },
  {
    titulo: 'Ventas y compras',
    requiereEmisor: true,
    items: [
      { href: '/proformas', texto: 'Proformas' },
      { href: '/pedidos', texto: 'Pedidos' },
      { href: '/compras', texto: 'Compras' },
    ],
  },
  {
    titulo: 'Catálogos',
    requiereEmisor: true,
    items: [
      { href: '/clientes', texto: 'Contactos' },
      { href: '/productos', texto: 'Artículos y servicios' },
      { href: '/transportistas', texto: 'Transportistas' },
      { href: '/atributos-fichas', texto: 'Atributos de fichas' },
    ],
  },
  {
    titulo: 'Inventario',
    requiereEmisor: true,
    items: [
      { href: '/bodegas', texto: 'Bodegas' },
      { href: '/ingresos-bodega', texto: 'Ingreso de existencias' },
      { href: '/existencias', texto: 'Consulta de existencias' },
      { href: '/transferencias', texto: 'Transferencias' },
      { href: '/inventario-revision', texto: 'Revisión del inventario' },
    ],
  },
  {
    titulo: 'Reportes',
    requiereEmisor: true,
    items: [
      { href: '/reportes', texto: 'Todos los reportes' },
      { href: '/reportes/resumen', texto: 'Resumen del mes' },
      { href: '/reportes/anual', texto: 'Comparativo por año' },
      { href: '/reportes/facturas', texto: 'Facturas autorizadas' },
      { href: '/reportes/notas-credito', texto: 'Notas de crédito' },
      { href: '/reportes/compras', texto: 'Compras' },
      { href: '/reportes/retenciones', texto: 'Retenciones emitidas' },
      { href: '/reportes/kardex', texto: 'Kardex de producto' },
    ],
  },
  {
    titulo: 'Contabilidad',
    requiereEmisor: true,
    items: [
      { href: '/contabilidad', texto: 'Ingresos y gastos' },
      { href: '/contabilidad?t=gastos', texto: 'Gastos' },
      { href: '/contabilidad?t=cobrar', texto: 'Por cobrar' },
      { href: '/contabilidad?t=pagar', texto: 'Por pagar' },
    ],
  },
  {
    titulo: 'Configuración',
    requiereEmisor: true,
    items: [
      { href: '/configuracion/emisor', texto: 'Emisor y firma' },
      { href: '/configuracion/puntos-emision', texto: 'Puntos de emisión' },
      { href: '/configuracion/correo', texto: 'Correo de envío' },
      { href: '/configuracion/impresion', texto: 'Impresión' },
      { href: '/configuracion/suscripcion', texto: 'Mi suscripción' },
    ],
  },
  {
    titulo: 'Administración',
    soloAdminSistema: true,
    items: [
      { href: '/admin/emisores', texto: 'Emisores' },
      { href: '/admin/usuarios', texto: 'Usuarios' },
      { href: '/admin/por-vencer', texto: 'Suscripciones por vencer' },
      { href: '/admin/configuracion', texto: 'Configuración del sistema' },
      { href: '/admin/legal', texto: 'Documentos legales' },
      { href: '/admin/avisos', texto: 'Avisos' },
      { href: '/admin/correos', texto: 'Cuentas de correo' },
      { href: '/admin/limpieza', texto: 'Limpieza de datos sin uso' },
    ],
  },
];
