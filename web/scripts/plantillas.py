"""Genera las plantillas de Excel de public/ (python3 scripts/plantillas.py)."""
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.worksheet.datavalidation import DataValidation

VERDE = PatternFill('solid', fgColor='1D7A3E')
OSCURO = PatternFill('solid', fgColor='14532D')
EJEMPLO = PatternFill('solid', fgColor='F3FAF5')
BLANCO = Font(color='FFFFFF', bold=True)

def hoja_datos(wb, titulo, columnas, ejemplos, listas, texto_cols=()):
    ws = wb.active
    ws.title = titulo
    for i, (nombre, ancho, req) in enumerate(columnas, 1):
        c = ws.cell(row=1, column=i, value=nombre)
        c.font = BLANCO
        c.fill = OSCURO if req else VERDE
        c.alignment = Alignment(vertical='center')
        ws.column_dimensions[c.column_letter].width = ancho
    for r, fila in enumerate(ejemplos, 2):
        for i, v in enumerate(fila, 1):
            c = ws.cell(row=r, column=i, value=v)
            c.fill = EJEMPLO
    # columnas de texto (cédula con 0 inicial, códigos): formato @ en 2000 filas
    for i in texto_cols:
        for r in range(2, 2002):
            ws.cell(row=r, column=i).number_format = '@'
    for col, valores in listas.items():
        dv = DataValidation(type='list', formula1='"' + ','.join(valores) + '"', allow_blank=True,
                            showErrorMessage=True, errorTitle='Valor no válido', error='Elija un valor de la lista')
        ws.add_data_validation(dv)
        dv.add(f'{col}2:{col}2001')
    ws.freeze_panes = 'A2'
    ws.row_dimensions[1].height = 22
    return ws

def instrucciones(wb, lineas):
    ws = wb.create_sheet('Instrucciones')
    ws.column_dimensions['A'].width = 110
    for r, (txt, negrita) in enumerate(lineas, 1):
        c = ws.cell(row=r, column=1, value=txt)
        c.font = Font(bold=negrita, size=12 if negrita else 11)
        c.alignment = Alignment(wrap_text=True, vertical='top')

# ---------- Catálogo de artículos ----------
wb = Workbook()
hoja_datos(wb, 'Artículos', [
    ('Código *', 18, True), ('Nombre *', 42, True), ('Tipo', 12, False), ('Precio sin IVA *', 16, True),
    ('IVA', 14, False), ('Costo', 12, False), ('Código auxiliar', 18, False), ('Stock inicial', 13, False),
], [
    ['BL-E040-M', 'BLUSA E040 BLANCA M', 'Artículo', 13.00, '15%', 6.50, '7861234567890', 10],
    ['ENV', 'ENVÍO A DOMICILIO', 'Servicio', 3.00, '15%', None, None, None],
    ['LIB-01', 'LIBRO DE CUENTOS', 'Artículo', 8.00, '0%', 5.00, None, 4],
], {'C': ['Artículo', 'Servicio'], 'E': ['15%', '5%', '8%', '0%', 'No objeto', 'Exento']}, texto_cols=(1, 7))
instrucciones(wb, [
    ('Cómo llenar la plantilla de artículos', True),
    ('1. Borre las 3 filas de ejemplo (en verde claro) y escriba sus artículos desde la fila 2. No cambie los títulos de la fila 1.', False),
    ('2. Las columnas con * son obligatorias: Código, Nombre y Precio sin IVA.', False),
    ('3. Código: hasta 25 caracteres, sin repetir. Si el código ya existe en el sistema, al importar usted elige si se actualiza o se salta.', False),
    ('4. Tipo: Artículo o Servicio. Si lo deja vacío se toma Artículo.', False),
    ('5. Precio sin IVA y Costo: números con punto o coma decimal, por ejemplo 12.50.', False),
    ('6. IVA: 15%, 5%, 8%, 0%, No objeto o Exento. Si lo deja vacío se usa el IVA actual de su empresa.', False),
    ('7. Stock inicial: solo para artículos nuevos y en números enteros; entra a la bodega que elija al importar.', False),
    ('8. Máximo 2.000 filas por archivo. Guarde como .xlsx (libro de Excel).', False),
])
wb.save('public/plantilla-catalogo-articulos.xlsx')

# ---------- Contactos ----------
wb = Workbook()
hoja_datos(wb, 'Contactos', [
    ('Identificación *', 18, True), ('Nombre o razón social *', 40, True), ('Tipo', 12, False), ('Correo(s)', 36, False),
    ('Celular', 14, False), ('Teléfono fijo', 14, False), ('Dirección', 36, False), ('Código', 12, False),
], [
    ['0102030405', 'MARÍA PÉREZ', 'Cliente', 'maria@correo.com', '0991234567', None, 'AV. AMÉRICAS 1-23', None],
    ['1790011223001', 'COMERCIAL ANDES S.A.', 'Proveedor', 'ventas@andes.ec; contador@andes.ec', None, '072812345', 'CUENCA', 'CG3'],
], {'C': ['Cliente', 'Proveedor', 'Ambos']}, texto_cols=(1, 5, 6, 8))
instrucciones(wb, [
    ('Cómo llenar la plantilla de contactos', True),
    ('1. Borre las filas de ejemplo (en verde claro) y escriba sus contactos desde la fila 2. No cambie los títulos de la fila 1.', False),
    ('2. Obligatorios: Identificación y Nombre o razón social.', False),
    ('3. Identificación: cédula (10 dígitos), RUC (13 dígitos) o pasaporte. La columna ya está como texto para no perder el 0 inicial.', False),
    ('4. La cédula y el RUC se revisan al importar; el tipo (cédula, RUC o pasaporte) se detecta solo.', False),
    ('5. Tipo: Cliente, Proveedor o Ambos. Si lo deja vacío se toma Cliente.', False),
    ('6. Varios correos: sepárelos con punto y coma (;).', False),
    ('7. Si la identificación ya existe, al importar usted elige si se completan los datos vacíos, se reemplazan o se salta.', False),
    ('8. Máximo 2.000 filas por archivo. Guarde como .xlsx (libro de Excel).', False),
])
wb.save('public/plantilla-contactos.xlsx')

# ---------- Artículos para una factura ----------
wb = Workbook()
hoja_datos(wb, 'Artículos', [
    ('Codigo', 18, True), ('Descripcion', 42, True), ('Cantidad', 11, True), ('Precio + IVA', 14, True),
], [
    ['BL-E038A-S', 'BLUSA E038A NEGRA S', 3, 14.38],
    ['PJ-32', 'PANTALÓN JEAN 32', 1, 27.60],
], {}, texto_cols=(1,))
instrucciones(wb, [
    ('Cómo llenar la plantilla de artículos para una factura', True),
    ('1. Borre las filas de ejemplo (en verde claro) y escriba los artículos desde la fila 2. No cambie los títulos de la fila 1.', False),
    ('2. Todas las columnas son obligatorias: Codigo, Descripcion, Cantidad y Precio + IVA.', False),
    ('3. Precio + IVA: el precio unitario con IVA incluido, como lo cobra al cliente.', False),
    ('4. Cantidad: número entero mayor a cero.', False),
    ('5. Si el código no existe en su catálogo, al importar puede crearlo o agregarlo como artículo genérico.', False),
    ('6. Máximo 300 filas por archivo. Guarde como .xlsx (libro de Excel).', False),
])
wb.save('public/plantilla-articulos.xlsx')
print('ok')
