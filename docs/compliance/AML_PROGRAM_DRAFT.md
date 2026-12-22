# Programa de prevención de lavado de activos y financiación del terrorismo — BORRADOR

> **Estado: borrador sin valor jurídico.** Describe lo que el sistema hace hoy y los vacíos conocidos, como insumo para que el abogado y un oficial de cumplimiento definan el programa exigible. No inventa obligaciones: si la norma aplica a CTG One y en qué medida (entidad vigilada, aliada de una entidad vigilada o no vigilada) está **por definir** por el abogado.

## 1. Controles que existen hoy (verificables en el repositorio)
- Verificación de identidad única por persona y revisión manual de KYC con segundo factor del revisor (`docs/security/IDENTITY_VERIFICATION_POLICY.md`, `KYC_REVIEWER_MFA.md`, `KYC_REVIEW_ATTESTATIONS.md`).
- Documentos KYC privados, sin acceso desde el navegador.
- Libro mayor canónico balanceado e inmutable; reversas en vez de borrados; conciliación entre libro y caché del wallet.
- Auditoría de acciones del superadmin (`admin_audit_log`).
- Todos los interruptores de dinero nuevo apagados por defecto.

## 2. Vacíos conocidos (a cerrar según decida el abogado)
| Vacío | Estado |
| --- | --- |
| Oficial de cumplimiento designado | No existe |
| Matriz de riesgo (cliente, producto, canal, zona) | No existe |
| Monitoreo transaccional y alertas | No existe |
| Reporte de operaciones sospechosas a la UIAF | No existe procedimiento |
| Listas restrictivas (revisión de sancionados) | No existe |
| Conservación de documentos y plazos | Por definir |
| Capacitación | No existe |
| Segregación de funciones (hoy un solo administrador) | No existe |

## 3. Estructura propuesta del programa (para validar)
1. Política y alcance (productos: saldo, tarjeta, mutuo, Bitcoin).
2. Roles: oficial de cumplimiento, aprobador independiente de operaciones sensibles.
3. Conocimiento del cliente: nivel de diligencia por riesgo; personas expuestas políticamente.
4. Segmentación y matriz de riesgo.
5. Monitoreo: umbrales y señales (montos atípicos, fraccionamiento, cuentas nuevas con mucho movimiento).
6. Reporte interno y externo de operaciones inusuales y sospechosas; confidencialidad.
7. Conservación de registros y evidencia.
8. Capacitación y auditoría independiente.

## 4. Datos que ya podría producir el sistema para el monitoreo
Estado KYC, fechas de verificación, movimientos confirmados del libro mayor, recargas y su conciliación, reservas de fondos (0188, apagadas). Los umbrales numéricos **no están definidos** y requieren decisión del oficial de cumplimiento.

## 5. Siguiente paso técnico (tras aprobación)
Cola de alertas en superadmin con aprobación de un segundo rol, sin bloquear ni mover saldos automáticamente. No se implementa hasta que el abogado defina umbrales y responsables.
