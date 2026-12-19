# Plan de trabajo — ctgone.com tras el cierre de Superadmin y Dashboard D-01

> **Instantánea fechada el 2026-12-19.** No es el estado vigente del sistema. El estado actual se deriva de las fuentes de `docs/architecture/SYSTEM_STATE.md`: `schema-version.ts`, `technology-proof.ts`, `/api/health` y CI. Cuando este documento deje de ser útil, archívese o elimínese.

## 1. Dónde estamos (con evidencia)

| Hecho | Evidencia |
|---|---|
| Producción sirve `main` | `/api/health`: commit `3e2e780`, `schema.exact=true`, 170 migraciones, esperada `0171` |
| Cuenta SUPER_ADMIN protegida por guardián de propietario | migración 0161, `docs/architecture/CTG_SUPERADMIN_OWNER_GUARD.md` |
| Roles, System Health y accesos de identidad corregidos | PR #518–#521; `/admin/usuarios`, `/admin/kyc`, `/admin/depositos` solo para SUPER_ADMIN, FINANCE_ADMIN y AUDITOR |
| Build desbloqueado | Next.js 16.4.6 (PR #523); `npm audit --omit=dev` = 0 vulnerabilidades |
| Dashboard de usuario D-01B a D-01O entregado | `docs/architecture/USER_DASHBOARD_OS.md`: actividad, seguridad, documentos, bandeja y centro de notificaciones, portafolio, preferencias, densidad |
| Sitio público operativo | `/`, `/technology/status`, `/robots.txt`, `/sitemap.xml` responden 200 en < 0,6 s |
| Calidad estática | Oxlint: 9 advertencias (eran 123 en el issue #223) |
| CI de `main` | ~4 min, en verde |
| Sin PRs abiertos | consulta a GitHub |

## 2. Puntos débiles, ordenados por riesgo

### P0 — Fallan hoy

1. **Canario de Nvet en rojo de forma sostenida.** `Verify ctgone.com can reach Nvet backend` falló en las últimas 5 ejecuciones programadas: el backend responde `upstreamStatus: 404` en `/api/health/ready`. Es una configuración o un servicio externo al repositorio. Además contamina `checksPass` de Render y puede frenar despliegues automáticos.
2. **Autodespliegue frágil.** `render.yaml` usa `autoDeployTrigger: checksPass`, y los workflows programados se adjuntan al último commit de `main`. Un canario externo en rojo basta para bloquear un release.

### P1 — Brechas de control ya conocidas

3. **Lectura de datos sensibles a nivel de base de datos.** La restricción a Finanzas/Auditor/Superadmin vive en middleware, menú y rutas. Cualquier `profiles.role = admin` sigue pudiendo leer usuarios y saldos si la política RLS lo permite. No está verificado en producción.
4. **AUDITOR con permisos de escritura sobre KYC.** Hoy aprueba y rechaza igual que Finanzas. Falta decidir si debe ser solo lectura.
5. **`/admin/knowledge` sin política de rol** y portada `/admin` con conteos de usuarios y fondos visibles a todo admin.
6. **Exposición `SECURITY DEFINER`** (issue #500): 44 funciones ejecutables por `authenticated` y 3 por `anon` en el último inventario conocido (2026-09-30). La política existe (`docs/security/SECURITY_DEFINER_EXPOSURE.md`); falta confirmar el conteo actual tras las migraciones 0162–0171.
7. **Gates de negocio que ningún código cierra** (issues #219, #258, #254): primer ciclo real conciliado de Investment, SMTP propio para Supabase Auth, recrawl SEO (#118). Mientras sigan abiertos, Investment permanece `PARTIAL` y no se puede abrir fondeo público.

### P2 — Deuda estructural

8. **Un solo script `test` de ~5.200 caracteres** que encadena 146 pruebas. Es frágil en conflictos (ya causó dos incidentes de `package.json`) y no paraleliza.
9. **Cobertura E2E acotada a 6 specs** frente a 157 rutas API y 773 archivos fuente. El dashboard tiene validación; Admin y Nvet, poca.
10. **Archivos grandes** (`admin/operations/page.tsx` 843 líneas, `NvetCareAppSection.tsx` 678, `nvetcareapp/dashboard/page.tsx` 631) y 4 símbolos sin usar detectados por Oxlint.
11. **Dependencias atrasadas:** `next` 16.4.6 → 16.5.3, `@supabase/supabase-js` 2.110 → 2.120, `@tanstack/react-query` 5.90 → 5.108. El incidente de seguridad de Next.js mostró que el build aborta con avisos "moderate" que el audit de CI (umbral `high`) no detecta.
12. **Madurez pública:** 3 capacidades `LIVE`, 5 `PARTIAL`, 1 `IN DEVELOPMENT`. Es la medida honesta; ninguna se promueve sin evidencia de producción.

### P3 — Producto y contenido

13. **Dashboard sin cobertura de varias áreas:** rewards, wallet y Web3 siguen etiquetados como hoja de ruta.
14. **Mensajes de oficina y ubicaciones** se ajustaron hoy (#602, #603); conviene un barrido de coherencia entre `content.ts`, `dashboard-services.ts` y las páginas públicas.

## 3. Plan por fases

### Fase 0 — Desbloquear releases (1–2 días)
| # | Acción | Responsable | Criterio de cierre |
|---|---|---|---|
| 0.1 | Corregir la URL o el servicio de `nvet-backend` (`/api/health/ready` devuelve 404) | Operador (Render) | canario de Nvet en verde 3 ejecuciones seguidas |
| 0.2 | Decidir la política de despliegue: mantener `checksPass` o limitarlo a checks requeridos | Dueño del producto | decisión escrita en `docs/infrastructure/PRODUCTION_REPOSITORY_PARITY.md` |
| 0.3 | Revocar el token de Supabase usado para aplicar la 0162 | Dueño del producto | token ausente en Account → Access Tokens |

### Fase 1 — Cerrar controles de identidad y acceso (3–5 días)
| # | Acción | Criterio de cierre |
|---|---|---|
| 1.1 | Decidir: ¿AUDITOR solo lectura en KYC? Implementar en UI, ruta y prueba | invariante que impide a AUDITOR aprobar/rechazar |
| 1.2 | Definir roles de `/admin/knowledge` y de la portada `/admin` | `routeRoles` + menú + invariantes |
| 1.3 | Verificar RLS de `profiles` y `wallets` frente a `role=admin` global; si es amplia, nueva migración contigua | prueba SQL: un admin sin rol de inversión no lee saldos ajenos |
| 1.4 | Re-ejecutar el inventario de `SECURITY DEFINER` y actualizar el issue #500 | conteo vigente publicado |

### Fase 2 — Robustez de ingeniería (1–2 semanas)
| # | Acción | Criterio de cierre |
|---|---|---|
| 2.1 | Sustituir el script `test` monolítico por un runner con descubrimiento (`scripts/test-*.mjs`) | `package.json` sin lista larga; mismo conjunto ejecutado |
| 2.2 | Subir el umbral de `npm audit` o añadir un `next build` de humo al CI | un aviso "moderate" de Next.js falla en el PR, no en Render |
| 2.3 | E2E de Admin: roles, KYC por rol, System Health | specs en `tests/e2e` dentro del job aislado |
| 2.4 | Actualizar `next`, `supabase-js` y `react-query` en PRs separados | CI verde por PR |
| 2.5 | Eliminar las 9 advertencias de Oxlint y fijar `--deny-warnings` | lint sin advertencias |
| 2.6 | Partir los tres archivos > 600 líneas en componentes | sin cambio funcional, pruebas verdes |

### Fase 3 — Producto (2–4 semanas)
| # | Acción | Criterio de cierre |
|---|---|---|
| 3.1 | Dashboard: completar rewards y wallet con etiquetas de madurez derivadas de `technology-proof.ts` | `public-maturity-coherence` verde |
| 3.2 | Barrido de coherencia pública entre `content.ts`, `dashboard-services.ts` y las páginas | invariantes verdes, sin copia manual de madurez |
| 3.3 | SMTP propio (Resend) y verificación de recuperación de cuenta | issue #254 cerrado con evidencia |
| 3.4 | Solicitar recrawl en Search Console | issue #118 cerrado |

### Fase 4 — Gates de negocio (sin fecha de código)
Primer ciclo real conciliado de Investment (#258) y release gate de Investment (#219). **No son tareas de ingeniería.** Requieren decisión legal y de negocio; hasta entonces permanece fail-closed y `PARTIAL`.

## 4. Decisiones que necesito del dueño del producto

1. ¿AUDITOR debe poder solo mirar KYC?
2. ¿Qué roles ven `/admin/knowledge` y los conteos de la portada `/admin`?
3. ¿Se mantiene `autoDeployTrigger: checksPass`?
4. ¿Quién corrige el backend de Nvet: el equipo de ese servicio o este repositorio?

## 5. Qué no se hará sin decisión explícita

- Promover una capacidad a `LIVE` por UI, prototipo o dependencia instalada.
- Abrir fondeo público de Investment o mover dinero real.
- Editar migraciones ya aplicadas o bajar `EXPECTED_DATABASE_MIGRATION`.
- Aplicar migraciones a producción sin una orden explícita.
