# System Health server boundary

Admin System Health is SUPER_ADMIN-only. Migration 0144 made `get_system_migration_health()` and `list_investment_role_assignments()` service_role-only, so probing them with the operator's own session always failed and several checks (0011, 0012, 0015, 0016, 0017) reported "degraded".

- Migration 0162 adds `get_system_migration_health_server(p_actor_user_id)`: a service_role-only wrapper that revalidates the actor as SUPER_ADMIN in PostgreSQL (`_assert_investment_server_actor`) before delegating. Browser-facing roles cannot execute it.
- `/api/admin/system-health` authorizes the SUPER_ADMIN from database roles first, then passes a service-role client to the health collector. The service-role key never reaches browser code.
- The Git ↔ Supabase alignment check uses the canonical `probeRuntimeSchemaCompatibility()` (the same probe as the production build gate and `/api/health`). The legacy comparison of a remote timestamp version with a logical version could never report alignment.
- The Migration 0011 check probes the server-side role-administration read path used by `/api/admin/roles`.

Deployment order (DB-first): apply 0162 to Supabase production, then merge, because the Render build gate requires the runtime's expected migration to exist. The current expected migration is defined only in `src/lib/observability/schema-version.ts`.
