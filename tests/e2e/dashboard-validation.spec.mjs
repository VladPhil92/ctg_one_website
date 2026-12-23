import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test.describe('Dashboard D-01E authenticated validation', () => {
  test.skip(process.env.E2E_AUTHENTICATED !== '1', 'Requires isolated local Supabase.');

  test('mobile account journey recovers from read failures without exposing foreign data', async ({ page, request }) => {
    test.setTimeout(60_000);
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.E2E_SUPABASE_SERVICE_ROLE_KEY;
    expect(url).toBeTruthy();
    expect(key).toBeTruthy();
    const email = `e2e-dashboard-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
    const password = 'E2E-Safe-Password!123';
    const created = await request.post(`${url}/auth/v1/admin/users`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      data: { email, password, email_confirm: true, user_metadata: { full_name: 'Dashboard E2E' } },
    });
    expect(created.ok(), await created.text()).toBeTruthy();
    const { id: userId } = await created.json();
    expect(userId).toBeTruthy();

    // The browser starts without a session. Protected reads must reject it.
    for (const endpoint of ['/api/rewards/account', '/api/wallet/overview', '/api/dashboard/topups?view=summary', '/api/dashboard/preferences', '/api/dashboard/security', '/api/dashboard/financial', '/api/dashboard/activity', '/api/dashboard/portfolio', '/api/dashboard/documents', '/api/dashboard/documents/00000000-0000-0000-0000-000000000000/proof']) {
      const response = await request.get(endpoint);
      expect(response.status()).toBe(401);
      expect(response.headers()['cache-control']).toContain('no-store');
    }

    await page.setViewportSize({ width: 390, height: 844 });
    let failFinancial = true;
    let foreignSecurity = true;
    await page.route('**/api/dashboard/financial', async route => {
      if (failFinancial) return route.fulfill({ status: 503, json: { error: 'UNAVAILABLE' } });
      return route.fulfill({ status: 200, json: {
        version: 'dashboard-financial-v1', ownerId: userId, asOf: new Date().toISOString(),
        wallet: { state: 'ready', data: null },
        investment: { state: 'ready', data: { committedCents: 0, allocationCount: 0 } },
        activity: { state: 'ready', data: [] },
      } });
    });
    await page.route('**/api/dashboard/security', async route => {
      if (foreignSecurity) return route.fulfill({
        status: 200, json: { ownerId: 'another-user', identity: 'verified', mfa: 'enabled', session: 'aal2' },
      });
      return route.continue();
    });
    let previewMode = 'ready';
    await page.route('**/api/dashboard/investment-interests?view=summary', route => {
      const ownerId = previewMode === 'foreign' ? 'another-user' : userId;
      if (previewMode === 'empty') return route.fulfill({ status: 200, json: { ownerId, consulted: 0, open: 0, closed: 0, recent: [] } });
      return route.fulfill({ status: 200, json: { ownerId, consulted: 2, open: 1, closed: 1, recent: [
        { id: 'preview-a', offeringLabel: 'Solicitud PISÁO de prueba', status: 'IN_REVIEW', updatedAt: '2026-12-19T15:00:00Z' },
        { id: 'preview-b', offeringLabel: 'Solicitud CTG de prueba', status: 'WITHDRAWN', updatedAt: '2026-12-18T15:00:00Z' },
      ] } });
    });
    let topupMode = 'ready';
    await page.route('**/api/dashboard/topups?view=summary', route => route.fulfill({ status: 200, json: {
      ownerId: topupMode === 'foreign' ? 'another-user' : userId,
      pendingCents: topupMode === 'empty' ? 0 : 12000000,
      pendingCount: topupMode === 'empty' ? 0 : 2, hasMore: false,
    } }));
    await page.goto('/iniciar-sesion?next=/dashboard');
    await page.getByLabel('Correo electrónico').fill(email);
    await page.getByLabel('Contraseña').fill(password);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { name: /Hola,/ })).toBeVisible();
    await expect(page.getByText('No pudimos cargar todos los datos de tu cuenta.')).toBeVisible();
    const security = page.getByRole('region', { name: 'Seguridad de tu cuenta' });
    await expect(security.getByRole('alert')).toBeVisible();
    await expect(security.getByText('Segundo factor verificado')).toHaveCount(0);

    const topups = page.getByRole('region', { name: 'Recargas en verificación' });
    await expect(topups.getByText(/120[.,]000/)).toBeVisible();
    await expect(topups.getByText(/2 solicitudes pendientes/)).toBeVisible();
    await expect(topups.getByText(/No forman parte del saldo disponible/)).toBeVisible();
    await expect(topups.getByRole('link', { name: 'Ver mis recargas' })).toHaveAttribute('href', '/dashboard/depositos');
    topupMode = 'foreign';
    await topups.getByRole('button', { name: 'Actualizar' }).click();
    await expect(topups.getByRole('alert')).toBeVisible();
    await expect(topups.getByText(/120[.,]000/)).toHaveCount(0);
    topupMode = 'empty';
    await topups.getByRole('button', { name: 'Actualizar' }).click();
    await expect(topups.getByText('No tienes recargas pendientes.')).toBeVisible();
    const preview = page.getByRole('region', { name: 'Seguimiento de inversión' });
    await expect(preview.getByText('Solicitud PISÁO de prueba')).toBeVisible();
    await expect(preview.getByText('En revisión')).toBeVisible();
    await expect(preview.getByRole('link', { name: 'Ver mis solicitudes' })).toHaveAttribute('href', '/dashboard/invertir/solicitudes');
    previewMode = 'foreign';
    await preview.getByRole('button', { name: 'Actualizar' }).click();
    await expect(preview.getByRole('alert')).toBeVisible();
    await expect(preview.getByText('Solicitud PISÁO de prueba')).toHaveCount(0);
    previewMode = 'empty';
    await preview.getByRole('button', { name: 'Actualizar' }).click();
    await expect(preview.getByText('Aún no has registrado solicitudes de inversión.')).toBeVisible();
    await expect(preview.getByRole('link', { name: 'Explorar oportunidades' })).toBeVisible();
    previewMode = 'ready';
    await preview.getByRole('button', { name: 'Actualizar' }).click();
    await expect(preview.getByText('Solicitud PISÁO de prueba')).toBeVisible();


    failFinancial = false;
    foreignSecurity = false;
    await security.getByRole('button', { name: 'Reintentar' }).click();
    await page.getByRole('alert').filter({ hasText: 'No pudimos cargar todos los datos de tu cuenta.' }).getByRole('button', { name: 'Reintentar' }).click();
    await expect(security.getByText('Nivel básico')).toBeVisible();
    await expect(page.getByText('No pudimos cargar todos los datos de tu cuenta.')).toHaveCount(0);

    const skip = page.getByRole('link', { name: 'Saltar al contenido principal' });
    await skip.focus();
    await expect(skip).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.locator('#dashboard-main')).toBeFocused();

    const mobileNav = page.getByRole('navigation', { name: 'Navegación móvil' });
    await expect(mobileNav).toBeVisible();
    await page.getByRole('button', { name: 'Abrir menú' }).click();
    const menu = page.getByRole('dialog', { name: 'Menú principal' });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('button', { name: 'Cerrar menú' })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect.poll(() => page.evaluate(() => document.activeElement?.closest('dialog') !== null)).toBeTruthy();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Abrir menú' })).toBeFocused();
    await page.getByRole('button', { name: 'Abrir menú' }).click();
    await menu.getByRole('button', { name: 'Cerrar menú' }).click();
    await expect(menu).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    await mobileNav.getByRole('link', { name: 'Cuenta' }).click();
    await expect(page).toHaveURL(/\/dashboard\/seguridad\/mfa/);
    await page.goto('/dashboard/preferencias');
    await page.getByLabel('Idioma').selectOption('es');
    await page.getByLabel('Espaciado').selectOption('compact');
    await page.getByLabel('Mostrar vista previa de notificaciones').uncheck();
    await page.getByRole('button', { name: 'Guardar preferencias' }).click();
    await expect(page.getByText('Preferencias guardadas.')).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('Espaciado')).toHaveValue('compact');
    await expect(page.getByLabel('Mostrar vista previa de notificaciones')).not.toBeChecked();
    await page.getByRole('link', { name: 'Volver al panel' }).click();
    await expect(page.getByText('Notificaciones', { exact: true }).first()).toBeVisible();
    const shell = page.locator('[data-density]');
    await expect(shell).toHaveAttribute('data-density', 'compact');
    const card = page.locator('[data-dash-financial-card]').first();
    await expect(card).toHaveCSS('padding-top', '14px');
    await page.goto('/dashboard/preferencias');
    await page.getByLabel('Espaciado').selectOption('comfortable');
    await page.getByRole('button', { name: 'Guardar preferencias' }).click();
    await expect(page.getByText('Preferencias guardadas.')).toBeVisible();
    await page.getByRole('link', { name: 'Volver al panel' }).click();
    await expect(shell).toHaveAttribute('data-density', 'comfortable');
    await expect(card).toHaveCSS('padding-top', '20px');
    await page.goto('/dashboard/notificaciones');
    await expect(page.getByRole('heading', { name: /Notificaciones/ })).toBeVisible();
    await page.getByLabel('Estado').selectOption('unread');
    await page.getByLabel('Tipo').selectOption('investment.payment.reconciled');
    await expect(page.getByLabel('Estado')).toHaveValue('unread');
    await expect(page.getByLabel('Tipo')).toHaveValue('investment.payment.reconciled');

    const date = '2026-12-19T15:00:00Z';
    const requestBase = { shareTenths: null, quotedAmountCop: null, termMonths: null, message: null, userNote: null, createdAt: date, updatedAt: date, events: [] };
    let foreignInterests = false;
    await page.route('**/api/dashboard/investment-interests', route => route.fulfill({ status: 200, json: {
      ownerId: foreignInterests ? 'another-user' : userId,
      requests: [
        { ...requestBase, id: 'one', modality: 'acciones', offeringLabel: 'PISÁO', status: 'IN_REVIEW' },
        { ...requestBase, id: 'two', modality: 'franquicias', offeringLabel: 'CTG Craft Beer', status: 'WITHDRAWN' },
      ],
    } }));
    await page.goto('/dashboard/invertir/solicitudes');
    const interests = page.getByRole('region', { name: 'Mis solicitudes de inversión' });
    await expect(interests.getByText('2 de 2 solicitudes')).toBeVisible();
    await interests.getByLabel('Buscar solicitud').fill('pisao');
    await expect(interests.getByRole('heading', { name: 'PISÁO' })).toBeVisible();
    await expect(interests.getByRole('heading', { name: 'CTG Craft Beer' })).toHaveCount(0);
    await interests.getByLabel('Estado').selectOption('closed');
    await expect(interests.getByText('No hay solicitudes que coincidan con los filtros.')).toBeVisible();
    await interests.getByRole('button', { name: 'Limpiar filtros' }).click();
    await expect(interests.getByText('2 de 2 solicitudes')).toBeVisible();
    foreignInterests = true;
    await interests.getByRole('button', { name: 'Actualizar', exact: true }).click();
    await expect(interests.getByRole('alert')).toBeVisible();
    await expect(interests.getByRole('heading', { name: 'PISÁO' })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();

    // Canonical history: exercise the real protected route, then filter and reject a foreign fixture.
    const realHistory = await page.request.get('/api/dashboard/activity');
    if (!realHistory.ok()) {
      // Capture only database error codes/messages from the isolated test account, never its JWT.
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      const signedIn = await request.post(`${url}/auth/v1/token?grant_type=password`, {
        headers: { apikey: anonKey }, data: { email, password },
      });
      expect(signedIn.ok()).toBeTruthy();
      const { access_token: token } = await signedIn.json();
      const diagnostics = await Promise.all([
        "wallet_ledger_activity_v2?select=id,user_id,status,currency,amount_cents,direction,occurred_at&status=eq.posted&user_id=eq." + userId,
        "investment_ledger_entries?select=id,participant_user_id,entry_type,amount_cents,created_at&entry_type=eq.SETTLEMENT_CREDIT&participant_user_id=eq." + userId,
        "investment_funding_allocations?select=id,participant_user_id,is_ctg_internal,capital_committed_cents,created_at,lot:investment_production_lots(beer_style)&is_ctg_internal=eq.false&participant_user_id=eq." + userId,
      ].map(async query => {
        const response = await request.get(`${url}/rest/v1/${query}`, { headers: { apikey: anonKey, Authorization: `Bearer ${token}` } });
        const data = await response.json();
        return { source: query.split('?')[0], status: response.status(), code: data.code, message: data.message };
      }));
      expect(realHistory.status(), JSON.stringify(diagnostics)).toBe(200);
    }
    expect(realHistory.status()).toBe(200);
    expect((await realHistory.json()).ownerId).toBe(userId);
    const realPortfolio = await page.request.get('/api/dashboard/portfolio');
    expect(realPortfolio.status()).toBe(200);
    const portfolioData = await realPortfolio.json();
    expect(portfolioData.ownerId).toBe(userId);
    expect(portfolioData.tracking.state).toBe('ready');

    let portfolioMode = 'ready';
    await page.route('**/api/dashboard/portfolio', route => route.fulfill({ status: 200, json: {
      ownerId: portfolioMode === 'foreign' ? 'another-user' : userId, asOf: date,
      businesses: [{ key: 'ctg-craft-beer', name: 'CTG Craft Beer', capitalCents: 500000, allocations: 2, lots: [
        { id: 'lot-1', code: 'L-1', style: 'Porter', capitalCents: 300000, allocations: 1 },
        { id: 'lot-2', code: 'L-2', style: 'Red', capitalCents: 200000, allocations: 1 },
      ] }],
      tracking: portfolioMode === 'error' ? { state: 'error' } : { state: 'ready', groups: [
        { lotId: 'lot-1', capitalCents: 300000, settlementCents: 125000, settlementCount: 1, months: [{ month: '2026-12', capitalCents: 300000, settlementCents: 125000 }] },
        { lotId: 'lot-2', capitalCents: 200000, settlementCents: 0, settlementCount: 0, months: [] },
        { lotId: null, capitalCents: 0, settlementCents: 50000, settlementCount: 1, months: [{ month: '2026-12', capitalCents: 0, settlementCents: 50000 }] },
      ] },
    } }));
    await page.goto('/dashboard/portafolio');
    const tracking = page.getByRole('region', { name: 'Seguimiento de inversiones' });
    await expect(tracking.getByText('5.000,00 COP', { exact: true })).toBeVisible();
    await expect(tracking.getByText('1.750,00 COP', { exact: true }).first()).toBeVisible();
    await tracking.getByLabel('Inversión').selectOption('lot-1');
    await expect(tracking.getByText('3.000,00 COP', { exact: true }).first()).toBeVisible();
    await expect(tracking.getByText('1.250,00 COP', { exact: true }).first()).toBeVisible();
    await tracking.getByLabel('Inversión').selectOption('unlinked');
    await expect(tracking.getByText('500,00 COP', { exact: true }).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    portfolioMode = 'foreign';
    await page.getByRole('button', { name: 'Actualizar', exact: true }).click();
    await expect(page.getByText('No fue posible confirmar el portafolio.', { exact: false })).toBeVisible();
    await expect(tracking).toHaveCount(0);
    portfolioMode = 'error';
    await page.getByRole('button', { name: 'Actualizar', exact: true }).click();
    await expect(tracking.getByRole('alert')).toBeVisible();
    await expect(page.getByText('L-1', { exact: true })).toBeVisible();
    portfolioMode = 'ready';
    await page.getByRole('button', { name: 'Actualizar', exact: true }).click();
    await expect(tracking.getByText('5.000,00 COP', { exact: true })).toBeVisible();

    let foreignHistory = false;
    await page.route('**/api/dashboard/activity', route => route.fulfill({ status: 200, json: {
      ownerId: foreignHistory ? 'another-user' : userId, asOf: date, hasMore: false,
      items: [
        { id: 'wallet-a', category: 'wallet', title: 'Movimiento de Wallet de prueba', amountCents: 500000, currency: 'COP', direction: 'debit', date },
        { id: 'credit-a', category: 'investment', title: 'Liquidación de inversión de prueba', amountCents: 120000, currency: 'COP', direction: 'credit', date },
        { id: 'allocation-a', category: 'investment', title: 'Participación en lote de prueba', amountCents: 420000, currency: 'COP', direction: 'neutral', date: '2026-11-01T15:00:00Z' },
      ],
    } }));
    await page.goto('/dashboard/historial');
    const financialHistory = page.getByRole('region', { name: 'Historial financiero' });
    await expect(financialHistory.getByText('3 de 3 registros consultados.')).toBeVisible();
    const report = financialHistory.getByRole('region', { name: 'Informe financiero' });
    await expect(report.getByRole('listitem').filter({ hasText: 'Cargos de Wallet' })).toContainText('5.000,00');
    await expect(report.getByRole('listitem').filter({ hasText: 'Participaciones registradas' })).toContainText('4.200,00');
    await financialHistory.getByLabel('Periodo').selectOption('7');
    await expect(financialHistory.getByText('Participación en lote de prueba')).toHaveCount(0);
    await expect(report.getByRole('listitem').filter({ hasText: 'Participaciones registradas' })).toHaveCount(0);
    const downloadPromise = page.waitForEvent('download');
    await report.getByRole('button', { name: 'Exportar CSV' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('CTG-One-movimientos-2026-12-19.csv');
    const exported = await readFile(await download.path(), 'utf8');
    expect(exported).toContain('Movimiento de Wallet de prueba');
    expect(exported).toContain('Liquidación de inversión de prueba');
    expect(exported).not.toContain('Participación en lote de prueba');
    expect(exported).not.toContain(userId);
    await financialHistory.getByRole('button', { name: 'Limpiar filtros' }).click();
    await financialHistory.getByRole('button', { name: 'Inversiones' }).click();
    await expect(financialHistory.getByText('Movimiento de Wallet de prueba')).toHaveCount(0);
    await financialHistory.getByLabel('Tipo de movimiento').selectOption('neutral');
    await expect(financialHistory.getByText('Participación en lote de prueba')).toBeVisible();
    await expect(financialHistory.getByText('Liquidación de inversión de prueba')).toHaveCount(0);
    await financialHistory.getByLabel('Buscar en la actividad').fill('participacion');
    await expect(financialHistory.getByText('Participación en lote de prueba')).toBeVisible();
    await financialHistory.getByRole('button', { name: 'Limpiar filtros' }).click();
    await expect(financialHistory.getByText('Movimiento de Wallet de prueba')).toBeVisible();
    foreignHistory = true;
    await financialHistory.getByRole('button', { name: 'Actualizar' }).click();
    await expect(financialHistory.getByRole('alert')).toBeVisible();
    await expect(report.getByRole('button', { name: 'Exportar CSV' })).toBeDisabled();
    await expect(report.getByRole('listitem')).toHaveCount(0);
    await expect(financialHistory.getByText('Movimiento de Wallet de prueba')).toHaveCount(0);
    foreignHistory = false;
    await financialHistory.getByRole('button', { name: 'Actualizar' }).click();
    await expect(financialHistory.getByText('Movimiento de Wallet de prueba')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();

    // Connected account shortcuts are honest about maturity and do not expose foreign responses.
    await page.goto('/dashboard');
    const shortcuts = page.getByRole('region', { name: 'Accesos de tu cuenta' });
    const rewardsLink = shortcuts.getByRole('link', { name: /CTG Rewards/ });
    await expect(rewardsLink).toContainText('En desarrollo');
    await expect(shortcuts.getByRole('link', { name: /Mi dinero/ })).toContainText('Disponibilidad parcial');
    let foreignRewards = false;
    await page.route('**/api/rewards/account', route => route.fulfill({ status: 200, json: {
      ok: true, userId: foreignRewards ? 'foreign-user' : userId,
      program: { commercialStatus: 'inactive', earningActive: false, redemptionActive: false, transfersActive: false, referralsActive: false, tokenConversionActive: false, monetaryValue: false },
      account: { user_id: userId, status: 'foundation', points_balance: 123, lifetime_earned: 123, lifetime_reversed: 0, updated_at: date },
      ledger: [],
    } }));
    await rewardsLink.click();
    await expect(page).toHaveURL(/\/dashboard\/rewards$/);
    await expect(page.getByText('123 pts', { exact: true }).first()).toBeVisible();
    foreignRewards = true;
    await page.getByRole('button', { name: 'Actualizar Rewards' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'No pudimos verificar tu cuenta Rewards' })).toBeVisible();
    await expect(page.getByText('123 pts', { exact: true })).toHaveCount(0);
    foreignRewards = false;
    await page.getByRole('button', { name: 'Actualizar Rewards' }).click();
    await expect(page.getByText('123 pts', { exact: true }).first()).toBeVisible();

    let foreignWallet = false;
    await page.route('**/api/wallet/overview', route => route.fulfill({ status: 200, json: {
      version: 'ctg-wallet-overview-v2', asOf: date, user: { id: foreignWallet ? 'foreign-user' : userId, kycStatus: 'not_submitted' },
      balance: { accountId: 'wallet-test', currency: 'COP', availableBalanceCents: 9876500, authority: 'ctg_ledger_v2', journalPostingEnabled: true, updatedAt: date },
      identity: null, activity: [
        { id: 'crypto-usdc', source: 'wallet_intent', kind: 'crypto_send', rail: 'polygon', status: 'pending', currency: 'USDC', amountCents: null, occurredAt: date },
        { id: 'crypto-usdt', source: 'wallet_intent', kind: 'crypto_send', rail: 'polygon', status: 'pending', currency: 'USDT', amountCents: null, occurredAt: date },
      ], externalAccounts: [],
      capabilities: { copBalanceRead: true, walletIdentityRead: true, activityRead: true, journalPosting: true, moneyMovement: false, blockchainBalances: false, investmentPositions: false },
    } }));
    await page.goto('/dashboard/wallet');
    await expect(page.getByText(/98[.\s]765/).first()).toBeVisible();
    await expect(page.getByText(/USDC/)).toBeVisible();
    await expect(page.getByText(/USDT/)).toBeVisible();
    foreignWallet = true;
    await page.getByRole('button', { name: 'Sincronizar' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'No fue posible sincronizar tu billetera' })).toBeVisible();
    await expect(page.getByText(/98[.\s]765/)).toHaveCount(0);
    foreignWallet = false;
    await page.getByRole('button', { name: 'Sincronizar' }).click();
    await expect(page.getByText(/98[.\s]765/).first()).toBeVisible();
  });
});
