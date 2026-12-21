# CTG One — Plan de optimización comercial de experiencia de usuario

Documento de planificación (no fuente de estado runtime). Objetivo: que una persona que no conoce CTG One entienda en la primera pantalla que el ecosistema desarrolla marcas, negocios y tecnología y que puede explorar modalidades de participación empresarial. Preservar identidad visual y arquitectura de seguridad.

## Secuencia y criterios de aceptación

| Fase | Alcance | Criterio de salida |
|---|---|---|
| 1. Posicionamiento | Hero bilingüe, mensaje explícito de inversión empresarial; CTA de prioridad hacia la vitrina societaria existente; registro como segunda acción. | Titular ES/EN inequívoco; enlace llega a la sección pública correcta; no se presenta el producto cervecero como catálogo general; responsive, accesibilidad y telemetría de alta preservados. |
| 2. Navegación | Reordenar menú desktop/móvil por intención: Inversiones, Marcas, Franquicias, Tecnología, Wallet y rutas corporativas; agrupar apps específicas. | Opciones comprensibles sin contexto; navegación teclado/táctil y rutas existentes verificadas. |
| 3. Catálogo unificado | Crear destino público general de inversión que separe participación societaria, financiación privada y lotes productivos; franquicias diferenciadas como adquisición comercial. | Rutas de cada modalidad inequívocas; el producto /inversion conserva su contrato cervecero; disponibilidad y riesgos visibles. Actualizar CTA general de fase 1 al nuevo catálogo. |
| 4. Fichas informativas | Exponer información pública suficiente antes del registro, utilizando datos aprobados; conservar límites de autenticación y documentación privada. | Negocio, emisor, ubicación, estado, modalidad, condiciones y riesgos legibles sin cuenta; sólo la formalización exige autenticación/KYC cuando corresponda. |
| 5. Jerarquía y recorrido | Organizar home por intención comercial y conectar catálogo, marcas, simulaciones, cuenta y dashboard. | Menos saltos y duplicación; navegación consistente y textos de acción específicos. |
| 6. Experiencia visual | Fotografías oficiales, estados de proyecto, animación pertinente, encuadres y optimización de recursos. | Sin imágenes engañosas, sin texto ornamental, con reducción de movimiento y rendimiento verificables. |
| 7. Confianza | Clarificar entidades emisoras, modalidad jurídica, documentación, procesos, disponibilidad y riesgos, con datos aprobados. | Sin rentabilidad garantizada ni promoción de funciones beta a productivas; afirmaciones y documentos revisados. |
| 8. Responsive y accesibilidad | Pruebas 320–1920 px; teclado, tamaños táctiles, contraste, Chromium y verificación manual Android/iOS. | No desbordes; acciones primarias visibles y legibles; resultados documentados. |
| 9. Medición y ajuste | Instrumentar y evaluar el recorrido de exploración a registro y formalización mediante eventos aprobados y pruebas con usuarios. | Métricas reales comparables; sin datos personales innecesarios; iterar sobre evidencia, no puntuaciones simuladas. |

## Límites de implementación

Cada fase requiere PR independiente, revisión de delta frente a main, CI completo y confirmación de paridad según `docs/infrastructure/PRODUCTION_REPOSITORY_PARITY.md`. No se alteran autorización, KYC, contratos, datos financieros, estados de madurez ni disponibilidad para mejorar la apariencia. Las oportunidades siguen sujetas a términos y evidencia. No se añaden promesas de retorno.

## Fase 1 — decisiones

La portada explicita la relación entre CTG One y sus negocios. El botón de exploración usa temporalmente el ancla pública `#oportunidades-societarias` (no `/inversion`, que conserva su semántica específica de financiación de cerveza); la creación de cuenta sigue disponible y conserva el evento de conversión. El catálogo unificado y las fichas públicas son fases posteriores. Se mantiene el visual interactivo existente y su estado canónico de madurez. La navegación general no cambia en esta fase.
