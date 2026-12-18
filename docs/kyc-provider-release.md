# Fase 6 · Habilitación controlada del proveedor KYC

La integración permanece deshabilitada hasta contar con un proveedor contratado y una aprobación firmada. El estado en la consola KYC informa si la configuración está lista. La firma registra una autorización del operador y vincula la configuración con la huella SHA-256 de la evidencia. No certifica por sí sola la calidad del proveedor.

## Preparación

1. Revisar el acuerdo del proveedor, el aviso y consentimiento, la retención, eliminación, transferencias y el alcance del piloto. Validar cédula colombiana y pasaporte con casos sintéticos y comprobar autenticidad, prueba de vida, coincidencia de titular, errores y reintentos.
2. Proteger la evidencia fuera del repositorio. El archivo de aprobación debe contener version 1, provider (igual a KYC_BRIDGE_NAME), reviewed_at (fecha ISO) y los booleanos contract_test_passed, privacy_reviewed, retention_reviewed, provider_agreement_approved y pilot_approved en true únicamente después de la revisión.
3. En un entorno seguro configurar los valores del puente descritos en kyc-provider-bridge.md y KYC_BRIDGE_RELEASE_SECRET con una clave aleatoria independiente de al menos 32 bytes. Ejecutar node scripts/approve-kyc-provider-release.mjs --approve evidencia.json. La salida es el token firmado. El operador debe autorizar expresamente la aprobación.
4. Configurar en Render KYC_BRIDGE_RELEASE_SECRET y KYC_BRIDGE_RELEASE_TOKEN como secretos del servidor. Habilitar KYC_BRIDGE_ENABLED=true solo tras validar el proveedor. El token caduca en siete días. Renovarlo antes del vencimiento con evidencia vigente. Cambiar la configuración o la clave del puente invalida la aprobación.

La consola muestra estados de configuración sin claves ni datos personales. La expiración bloquea nuevas sesiones y callbacks hasta renovar el token. Deshabilitar el puente detiene la integración; mantener disponible la revisión manual. Verificar el flujo real con un piloto autorizado antes de ampliar su uso.

