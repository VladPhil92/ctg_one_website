import { expect, test } from '@playwright/test';

async function preferSpanish(page) {
  await page.addInitScript(() => {
    window.localStorage.setItem('ctg-one-language', 'es');
    document.cookie = 'ctg_locale=es; path=/';
  });
}

const PUBLIC_SECTIONS = [
  '/about',
  '/services',
  '/products',
  '/ecosystem',
  '/ai',
  '/rewards',
  '/token',
  '/contact',
];

const ECOSYSTEM_PROCESS_ROUTES = [
  'ai',
  'commerce',
  'hospitality',
  'education',
  'health',
  'legal',
  'beer',
  'fintech',
];

async function expectNoHorizontalOverflow(page, route) {
  const layout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    bodyScrollWidth: document.body.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(layout.scrollWidth, `${route} document overflow`).toBeLessThanOrEqual(layout.clientWidth + 1);
  expect(layout.bodyScrollWidth, `${route} body overflow`).toBeLessThanOrEqual(layout.innerWidth + 1);
}

test.describe('CTG One public command-center design system', () => {
  test('all primary public sections share the Home visual shell', async ({ page }) => {
    await preferSpanish(page);

    for (const route of PUBLIC_SECTIONS) {
      const response = await page.goto(route);
      expect(response?.status(), `${route} response`).toBeLessThan(400);
      await expect(page.locator('[data-public-command-center="true"]'), `${route} command-center shell`).toBeVisible();
      await expect(page.locator('[data-brand-lockup="ctg-one-technology"]').first()).toBeVisible();
      await expectNoHorizontalOverflow(page, route);
    }
  });

  test('public command-center sections remain overflow-safe at 390px', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await preferSpanish(page);

    for (const route of PUBLIC_SECTIONS) {
      await page.goto(route);
      await expect(page.locator('[data-public-command-center="true"]')).toBeVisible();
      await expectNoHorizontalOverflow(page, `${route} @390px`);
    }
  });

  test('home exposes the interactive ecosystem hero and prioritizes current commercial availability', async ({ page }) => {
    await preferSpanish(page);
    const response = await page.goto('/');
    expect(response?.status()).toBeLessThan(400);

    const ecosystem = page.locator('section#home [data-ecosystem-diagram]');
    await expect(ecosystem).toBeVisible();
    await expect(ecosystem.getByRole('link')).toHaveCount(8);
    await expect(ecosystem.getByRole('link', { name: 'Abrir proceso de Cerveza' })).toHaveAttribute('href', '/ecosystem/process/beer');

    await expect(page.getByRole('heading', { name: 'Disponible ahora' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'En evolución' })).toBeVisible();

    const beerLink = page.getByRole('link', { name: 'Explorar Craft Beer' });
    const nvetLink = page.getByRole('link', { name: 'Explorar New Vets Care App' });
    await expect(beerLink).toBeVisible();
    await expect(beerLink).toHaveAttribute('href', '/craft-beer');
    await expect(nvetLink).toBeVisible();
    await expect(nvetLink).toHaveAttribute('href', '/nvetcareapp');

    const nvetCard = page.getByRole('heading', { name: 'New Vets Care App' }).locator('..');
    await expect(nvetCard.getByText('En desarrollo', { exact: true })).toBeVisible();

    await expect(page.getByText('CTG Rewards ya tiene Foundation v1 en desarrollo:', { exact: false })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ver desarrollo' }).first()).toHaveAttribute('href', '/rewards');
    const rewardsCard = page.getByRole('heading', { name: 'CTG Rewards' }).locator('..');
    await expect(rewardsCard.getByText('En desarrollo', { exact: true })).toBeVisible();
    await expect(page.getByText('La fidelización transversal entre negocios sigue en roadmap.', { exact: false })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Ver ecosistema completo' })).toHaveAttribute('href', '/ecosystem');
    await expect(page.getByRole('link', { name: 'Consultar estado técnico' })).toHaveAttribute('href', '/technology/status');
    await expectNoHorizontalOverflow(page, '/');
  });

  test('full ecosystem restores public roadmap surfaces and removes the self-referencing CTA', async ({ page }) => {
    await preferSpanish(page);
    const response = await page.goto('/ecosystem');
    expect(response?.status()).toBeLessThan(400);

    await expect(page.getByRole('heading', { name: 'Todo el ecosistema, con su estado real.' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'CTG One Token' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ver ecosistema completo' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Consultar estado técnico' })).toHaveAttribute('href', '/technology/status');
    await expectNoHorizontalOverflow(page, '/ecosystem');
  });

  test('all ecosystem process routes resolve and beer keeps the investment journey explicit', async ({ page }) => {
    await preferSpanish(page);

    for (const slug of ECOSYSTEM_PROCESS_ROUTES) {
      const route = `/ecosystem/process/${slug}`;
      const response = await page.goto(route);
      expect(response?.status(), `${route} response`).toBeLessThan(400);
      await expectNoHorizontalOverflow(page, route);
    }

    await page.goto('/ecosystem/process/beer');
    await expect(page.getByText('Cerveza', { exact: true }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /Abrir CTG Craft Beer Inversión/i })).toHaveAttribute('href', '/inversion');
  });

  test('investment keeps its protected domain shell and sticky navigation while inheriting command-center design', async ({ page }) => {
    await preferSpanish(page);
    const response = await page.goto('/inversion');
    expect(response?.status()).toBeLessThan(400);
    await expect(page.locator('[data-public-command-center="investment"]')).toBeVisible();
    await expectNoHorizontalOverflow(page, '/inversion');

    const nav = page.locator('[data-public-command-center="investment"] > nav').first();
    await expect(nav).toBeVisible();
    const before = await nav.evaluate((node) => ({
      position: getComputedStyle(node).position,
      zIndex: Number(getComputedStyle(node).zIndex),
      top: node.getBoundingClientRect().top,
    }));
    expect(before.position).toBe('sticky');
    expect(before.zIndex).toBeGreaterThanOrEqual(50);

    await page.evaluate(() => window.scrollTo(0, Math.min(700, document.documentElement.scrollHeight - window.innerHeight)));
    await page.waitForTimeout(100);
    const afterTop = await nav.evaluate((node) => node.getBoundingClientRect().top);
    expect(Math.abs(afterTop)).toBeLessThanOrEqual(1);
  });

  test('CTG Craft Beer assets remain valid WebP sources within the web payload budget', async ({ request }) => {
    for (const asset of [
      '/images/inversion/ctg-craft-beer-miyagi.webp',
      '/images/inversion/ctg-craft-beer-golden-pale-ale.webp',
      '/images/inversion/ctg-craft-beer-hefeweizen.webp',
      '/images/inversion/ctg-craft-beer-porter.webp',
      '/images/inversion/ctg-craft-beer-irish-red-ale.webp',
    ]) {
      const response = await request.get(asset);
      expect(response.ok(), `${asset} should load`).toBeTruthy();
      const bytes = await response.body();
      expect(bytes.length, `${asset} should not be unexpectedly truncated`).toBeGreaterThanOrEqual(10_000);
      expect(bytes.length, `${asset} should stay within the web payload budget`).toBeLessThanOrEqual(180_000);
      expect(bytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(bytes.subarray(8, 12).toString('ascii')).toBe('WEBP');
    }
  });
});
