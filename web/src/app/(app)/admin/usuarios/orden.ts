/** Orden de la lista de usuarios (lista cerrada: nunca texto del usuario en el SQL) */
export const ORDENES_USUARIOS = {
  id: 'id', ingreso: 'ultimo_ingreso', nombre: 'nombre_completo', usuario: 'nombre_usuario', empresa: 'empresa', estado: 'estado', creado: 'fecha_creacion',
} as const;
export type OrdenUsuarios = keyof typeof ORDENES_USUARIOS;
export const NOMBRES_ORDEN_USUARIOS: Record<OrdenUsuarios, string> = {
  id: 'Más recientes', ingreso: 'Último ingreso', nombre: 'Nombre', usuario: 'Usuario', empresa: 'Empresa', estado: 'Estado', creado: 'Creado',
};
