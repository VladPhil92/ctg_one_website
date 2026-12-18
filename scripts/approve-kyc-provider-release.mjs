import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { bridgeSettings, signRelease } from '../src/lib/kyc/provider-release.mjs';

const [flag, file] = process.argv.slice(2);
if (flag !== '--approve' || !file) {
  console.error('Uso: node scripts/approve-kyc-provider-release.mjs --approve <evidencia.json>');
  process.exit(1);
}
try {
  const config = bridgeSettings(process.env);
  const key = process.env.KYC_BRIDGE_RELEASE_SECRET;
  if (!config || !key) throw new Error();
  const bytes = await readFile(file);
  if (bytes.length > 65536) throw new Error();
  const evidence = JSON.parse(bytes.toString('utf8'));
  const now = Math.floor(Date.now() / 1000);
  const reviewed = Date.parse(evidence.reviewed_at) / 1000;
  const checks = ['contract_test_passed', 'privacy_reviewed', 'retention_reviewed',
    'provider_agreement_approved', 'pilot_approved'];
  if (evidence.version !== 1 || evidence.provider !== config.name ||
      !Number.isFinite(reviewed) || reviewed > now || now - reviewed > 30 * 86400 ||
      !checks.every(k => evidence[k] === true)) throw new Error();
  const digest = createHash('sha256').update(bytes).digest('hex');
  console.log(signRelease(config, key, digest, now, now + 7 * 86400));
} catch {
  console.error('Aprobación rechazada. Revise configuración, evidencia y claves independientes.');
  process.exitCode = 1;
}

