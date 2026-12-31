import { expect, test } from '@playwright/test';

async function preferSpanish(page) {
  await page.addInitScript(() => {
    window.localStorage.setItem('ctg-one-language', 'es');
    document.cookie = 'ctg_locale=es; path=/';
  });
}

const RESPONSIVE_VIEWPORTS = [
  { width: 1920, height: 1080 },
  { width: 1600, height: 1000 },
  { width: 1440, height: 900 },
  { width: 1366, height: 768 },
  { width: 1280, height: 800 },
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
  { width: 430, height: 932 },
  { width: 390, height: 844 },
  { width: 360, height: 800 },
];

async function expectImmutableBrandName(page) {
  const lockup = page.locator('[data-brand-lockup="ctg-one-technology"]').first();
  await expect(lockup).toBeVisible();
  await expect(lockup).toHaveAttribute('translate', 'no');
  const text = (await lockup.textContent()) ?? '';
  expect(text).toContain('CTG One');
  expect(text).toContain('Technology');
  expect(text).not.toContain('CTG Una');
  expect(text).not.toContain('Tecnología');
}

test.describe('CTG One home UI/UX accessibility contract', () => {
  test('Spanish home renders explicit business investment copy without English fallback', async ({ page }) => {
    await preferSpanish(page);
    await page.goto('/');

    await expectImmutableBrandName(page);
    await expect(page.getByText('Portal multiservicios · Una sola cuenta', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Arquitectura del ecosistema', { exact: true })).toHaveCount(0);
    await expect(page.getByText('CTG ONE CORE', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Invierte en negocios de CTG One.');
    await expect(page.getByText('Desarrollamos marcas y negocios en gastronomía, bebidas, hospitalidad y tecnología.', { exact: false })).toBeVisible();

    const accountValue = page.getByRole('region', { name: 'Un ecosistema. Múltiples oportunidades.' });
    const dining = accountValue.getByRole('tab', { name: /PISÁO La casa del patacón/ });
    const beer = accountValue.getByRole('tab', { name: /CTG Craft Beer®/ });
    const technology = accountValue.getByRole('tab', { name: /Desarrollo y Software/ });
    await expect(dining).toHaveAttribute('aria-selected', 'true');
    await expect(accountValue.getByRole('link', { name: 'Explorar PISÁO' })).toHaveAttribute('href', 'https://pisaogastrobar.com');
    await dining.focus();
    await page.keyboard.press('ArrowRight');
    await expect(beer).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Tab');
    await expect(accountValue.getByRole('tabpanel')).toBeFocused();
    await expect(accountValue.getByRole('link', { name: 'Ver oportunidades', exact: true })).toHaveAttribute('href', '/inversion');
    await expect(accountValue.getByText('La rentabilidad no está garantizada.', { exact: false })).toBeVisible();
    await technology.click();
    await expect(accountValue.getByRole('link', { name: 'New Vets Care App' })).toHaveAttribute('href', '/nvetcareapp');
    await accountValue.getByRole('link', { name: 'Conocer los proyectos' }).click();
    await expect(page.locator('#desarrollo-tecnologico').getByRole('heading', { name: 'Desarrollo Tecnológico' })).toBeVisible();
    await accountValue.getByRole('tab', { name: /Wallet y actividad/ }).click();
    await expect(accountValue.getByRole('link', { name: 'Explorar Wallet' }).first()).toHaveAttribute('href', '/wallet');
    await expect(page.locator('#home').getByRole('link', { name: 'Ver negocios para invertir' })).toHaveAttribute('href', '#oportunidades-societarias');
    await expect(page.locator('#home').getByRole('link', { name: 'Crear mi cuenta' })).toHaveAttribute('href', '/registro');
    await expect(page.getByText('Empieza por lo que necesitas', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Una cuenta que conecta experiencias distintas.' })).toHaveCount(0);
    const technologySection = page.locator('#desarrollo-tecnologico');
    await expect(technologySection.getByRole('heading', { name: 'World Makers', exact: true, level: 3 })).toBeVisible();
    await expect(technologySection.getByRole('heading', { name: 'La ciudad también puede tener un sistema operativo.', level: 3 })).toBeVisible();
    await expect(technologySection.getByRole('heading', { name: 'New Vets Care App', exact: true, level: 3 })).toBeVisible();
    await expect(technologySection.getByRole('heading', { level: 2 })).toHaveCount(1);
    await expect(technologySection.locator('[data-technology-project="vertice"]')).toHaveCSS('background-color', 'rgb(12, 24, 38)');
    await expect(technologySection.locator('[data-technology-project="nvet"]')).toHaveCSS('background-color', 'rgb(9, 28, 28)');
    await expect(technologySection.getByRole('img', { name: /Ilustración de VÉRTICE sobre/ })).toHaveAttribute('src', '/images/vertice/cartagena-civic-panorama-dark.svg');
    await expect(technologySection.getByRole('link', { name: 'Explorar VÉRTICE' })).toHaveAttribute('href', 'https://vertice.ctgone.com');
    await expect(technologySection.getByRole('link', { name: 'Explorar New Vets Care App' })).toHaveAttribute('href', '/nvetcareapp');
    await expect(page.getByRole('heading', { name: 'Servicios y disponibilidad' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Disponible ahora' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'En evolución' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Una cuenta. Una Wallet. Menos fricción.' })).toHaveCount(0);

    for (const englishFallback of [
      'Multi-service portal · One account',
      'Invest in businesses from CTG One.',
      'We develop brands and businesses in dining, beverages, hospitality and technology. With one account, explore the investment opportunities and services.',
      'One ecosystem. More opportunities.',
      'Start with what you need',
      'One account connecting different experiences.',
      'Services and availability',
      'Available now',
      'In evolution',
      'One account. One Wallet. Less friction.',
    ]) {
      await expect(page.getByText(englishFallback, { exact: true })).toHaveCount(0);
    }
    await expect(page.getByText('See more', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Ver más', { exact: true })).toHaveCount(0);

    for (const label of [
      'Crear mi cuenta',
      'Ver negocios para invertir',
      'Explorar Wallet',
      'Ver servicios',
      'Conocer VÉRTICE',
      'Explorar educación',
      'Ver ecosistema completo',
      'Abrir CTG Wallet',
    ]) {
      await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
    }

    await expect(page.getByText('CTG Rewards ya tiene Foundation v1 en desarrollo:', { exact: false })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ver desarrollo' }).first()).toHaveAttribute('href', '/rewards');
    await expect(page.getByText('La fidelización transversal entre negocios sigue en roadmap.', { exact: false })).toHaveCount(0);
    await expect(page.getByText('Hoja de ruta', { exact: true })).toHaveCount(0);

    const rewardsCard = page.getByRole('heading', { name: 'CTG Rewards' }).locator('..');
    await expect(rewardsCard.getByText('En desarrollo', { exact: true })).toBeVisible();

    for (const removedOrnamentalLabel of [
      'Núcleo en línea',
      'PRODUCTO OPERATIVO / CASO-001',
      'Cartagena · Capa de producción física',
      'Core online',
      'LIVE PRODUCT / CASE-001',
      'Cartagena · Physical production layer',
    ]) {
      await expect(page.getByText(removedOrnamentalLabel, { exact: true })).toHaveCount(0);
    }
  });

  test('public business exploration lands on the showcase and is available in both languages', async ({ page }) => {
    await preferSpanish(page);
    await page.goto('/');
    const hero = page.locator('#home');
    await hero.getByRole('link', { name: 'Ver negocios para invertir' }).click();
    await expect(page).toHaveURL(/#oportunidades-societarias$/);
    await expect(page.locator('#oportunidades-societarias').getByRole('heading', { name: 'Participa en las utilidades de nuestros negocios' })).toBeInViewport();
    await page.getByRole('button', { name: 'Inglés' }).click();
    await expect(hero.getByRole('heading', { level: 1 })).toHaveText('Invest in businesses from CTG One.');
    await expect(hero.getByRole('link', { name: 'Explore business investments' })).toHaveAttribute('href', '#oportunidades-societarias');
  });

  test('CTG One Technology brand name never changes with the site locale', async ({ page }) => {
    await preferSpanish(page);
    await page.goto('/');

    await expectImmutableBrandName(page);
    await page.getByRole('button', { name: 'Inglés' }).click();
    await expectImmutableBrandName(page);
    await page.getByRole('button', { name: 'Spanish' }).click();
    await expectImmutableBrandName(page);
  });

  test('public positioning remains technology-first and Rewards honors Spanish locale', async ({ page }) => {
    await preferSpanish(page);

    await page.goto('/about');
    await expect(page.getByText('Desarrollamos empresas, marcas y tecnología.', { exact: false })).toBeVisible();
    await expect(page.getByText(/agencia/i)).toHaveCount(0);
    await expect(page.getByText(/agency/i)).toHaveCount(0);
    await expect(page.getByText('Productos en desarrollo', { exact: true })).toBeVisible();

    await page.goto('/rewards');
    await expect(page.getByText('CTG Rewards · Foundation v1 · En desarrollo', { exact: true })).toBeVisible();
    await expect(page.getByText('Cuenta Rewards', { exact: true })).toBeVisible();
    await expect(page.getByText('Ledger auditable', { exact: true })).toBeVisible();
    await expect(page.getByText('Acumulación y referidos', { exact: true })).toBeVisible();
    await expect(page.getByText('Redención entre unidades', { exact: true })).toBeVisible();
    await expect(page.getByText('El programa comercial todavía no está activo:', { exact: false })).toBeVisible();
    await expect(page.getByText('Rewards account', { exact: true })).toHaveCount(0);
    await expect(page.getByText(/Gana al participar|Gana al referir/i)).toHaveCount(0);
    await expect(page.getByText('CTG Rewards · Hoja de ruta', { exact: true })).toHaveCount(0);
  });

  test('skip link is first keyboard target and bypasses public navigation on multiple routes', async ({ page }) => {
    await preferSpanish(page);

    for (const path of ['/', '/about']) {
      await page.goto(path);
      await page.keyboard.press('Tab');
      const skip = page.getByRole('link', { name: 'Saltar al contenido' });
      await expect(skip).toBeFocused();
      await expect(skip).toBeVisible();
      await page.keyboard.press('Enter');
      await expect(page.locator('#after-primary-navigation')).toBeFocused();
    }
  });

  test('reduced motion keeps every reveal section visible', async ({ page }) => {
    await preferSpanish(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');

    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const revealStates = await page.locator('[data-reveal]').evaluateAll((nodes) =>
      nodes.map((node) => {
        const style = getComputedStyle(node);
        return { opacity: Number(style.opacity), transform: style.transform };
      }),
    );
    expect(revealStates.length).toBeGreaterThan(3);
    for (const state of revealStates) {
      expect(state.opacity).toBeGreaterThan(0.95);
      expect(['none', 'matrix(1, 0, 0, 1, 0, 0)']).toContain(state.transform);
    }

    await expect(page.locator('animateMotion')).toHaveCount(0);
    await expect(page.locator('animateTransform')).toHaveCount(0);
  });

  test('390px mobile layout puts the message before the ecosystem visual and keeps touch targets at 44px', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await preferSpanish(page);
    await page.goto('/');

    const headingBox = await page.getByRole('heading', { level: 1 }).boundingBox();
    const ecosystemVisualBox = await page.locator('section#home [data-ecosystem-diagram]').boundingBox();
    expect(headingBox).not.toBeNull();
    expect(ecosystemVisualBox).not.toBeNull();
    expect(headingBox.y).toBeLessThan(ecosystemVisualBox.y);

    const menuButton = page.getByRole('button', { name: 'Abrir menú' });
    const menuButtonBox = await menuButton.boundingBox();
    expect(menuButtonBox.width).toBeGreaterThanOrEqual(44);
    expect(menuButtonBox.height).toBeGreaterThanOrEqual(44);

    for (const language of ['Español', 'Inglés']) {
      const box = await page.getByRole('button', { name: language }).boundingBox();
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }

    await menuButton.click();
    const dialog = page.getByRole('dialog', { name: 'Navegación móvil' });
    await expect(dialog).toBeVisible();
    const undersizedTargets = await dialog.locator('a, button').evaluateAll((nodes) =>
      nodes
        .map((node) => ({
          text: node.textContent?.trim() ?? '',
          width: node.getBoundingClientRect().width,
          height: node.getBoundingClientRect().height,
        }))
        .filter(({ width, height }) => width < 44 || height < 44),
    );
    expect(undersizedTargets).toEqual([]);
  });

  test('phone viewports prioritize the investment exploration action above the fold and keep registration accessible', async ({ page }) => {
    await preferSpanish(page);

    for (const viewport of [
      { width: 320, height: 568 },
      { width: 360, height: 640 },
      { width: 390, height: 844 },
      { width: 430, height: 932 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto('/');
      const nav = page.getByRole('navigation', { name: 'Navegación principal' });
      const heading = page.getByRole('heading', { level: 1 });
      const register = page.locator('#home').getByRole('link', { name: 'Crear mi cuenta' });
      const explore = page.locator('#home').getByRole('link', { name: 'Ver negocios para invertir' });
      await expect(explore).toBeInViewport({ ratio: 1 });
      await expect(register).toBeVisible();
      const [navBox, headingBox, registerBox, exploreBox] = await Promise.all([
        nav.boundingBox(), heading.boundingBox(), register.boundingBox(), explore.boundingBox(),
      ]);
      expect(exploreBox.height).toBeGreaterThanOrEqual(44);
      expect(exploreBox.y).toBeLessThan(registerBox.y);
      expect(headingBox.y).toBeGreaterThanOrEqual(navBox.y + navBox.height);
      expect(registerBox.height).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width + 1);
    }
  });

  test('ecosystem-first home remains discoverable and overflow-safe across target breakpoints', async ({ page }) => {
    await preferSpanish(page);

    for (const viewport of RESPONSIVE_VIEWPORTS) {
      await page.setViewportSize(viewport);
      await page.goto('/');

      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.locator('section#home [data-ecosystem-diagram]')).toBeVisible();
      await expect(page.getByRole('link', { name: 'Explorar Craft Beer' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Explorar New Vets Care App' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Ver ecosistema completo' })).toBeVisible();

      const layout = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        bodyScrollWidth: document.body.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(layout.scrollWidth, `${viewport.width}px document overflow`).toBeLessThanOrEqual(layout.clientWidth + 1);
      expect(layout.bodyScrollWidth, `${viewport.width}px body overflow`).toBeLessThanOrEqual(layout.innerWidth + 1);
    }
  });

  test('canonical privacy route redirects legacy path without disturbing product namespace', async ({ page }) => {
    const privacyResponse = await page.goto('/privacidad');
    expect(privacyResponse?.status()).toBeLessThan(400);
    await expect(page).toHaveURL(/\/privacy$/);

    const investmentResponse = await page.goto('/investment');
    expect(investmentResponse?.status()).toBeLessThan(400);
    await expect(page).toHaveURL(/\/inversion$/);
  });
});


test('ecosystem stage previews focused nodes and offers a mobile category list', async ({ page }) => {
  await preferSpanish(page);
  await page.goto('/');
  const hero = page.locator('section#home');
  await hero.getByRole('link', { name: 'Abrir proceso de Hospitalidad' }).focus();
  await expect(hero.getByText('Explora el proceso de alojamiento y hospitalidad.')).toBeVisible();
  await expect(hero.getByRole('link', { name: 'Abrir proceso', exact: true })).toHaveAttribute('href', '/ecosystem/process/hospitality');
  await page.setViewportSize({ width: 390, height: 844 });
  const categories = hero.getByRole('navigation', { name: 'Categorías del ecosistema' });
  await expect(categories).toBeHidden();
  await hero.getByText('Ver categorías en lista').click();
  await expect(categories.getByRole('link')).toHaveCount(8);
  await expect(categories.getByRole('link', { name: 'Hospitalidad' })).toBeVisible();
  await hero.getByText('Ver categorías en lista').click();
  await expect(categories).toBeHidden();
  await hero.getByText('Ver categorías en lista').click();
  await expect(categories.getByRole('link', { name: 'Hospitalidad' })).toHaveAttribute('href', '/ecosystem/process/hospitality');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('ecosystem blends into the hero at desktop and phone widths', async ({ page }) => {
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    const stage = page.locator('[data-ecosystem-stage]');
    await expect(stage).toBeVisible();
    const surface = await stage.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        background: style.backgroundColor,
        image: style.backgroundImage,
        border: style.borderTopWidth,
        shadow: style.boxShadow,
      };
    });
    expect(surface).toEqual({ background: 'rgba(0, 0, 0, 0)', image: 'none', border: '0px', shadow: 'none' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
  }
});


test('experience photographs remain fully framed across viewport sizes', async ({ page }) => {
  await preferSpanish(page);
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    const tabs = page.getByRole('tablist', { name: 'Explorar experiencias CTG One' });
    for (const [id, name] of [
      ['pisao', 'PISÁO La casa del patacón'],
      ['beer', 'CTG Craft Beer®'],
      ['suites', 'CTG Suites'],
      ['technology', 'Desarrollo y Software'],
    ]) {
      await tabs.getByRole('tab', { name }).click();
      const visual = page.locator('[data-experience-visual="' + id + '"]');
      await expect(visual).toBeVisible();
      const image = visual.locator('img');
      await image.scrollIntoViewIfNeeded();
      await expect(image).toHaveCSS('object-fit', 'contain');
      await expect(image).toHaveCSS('object-position', '50% 50%');
      await expect.poll(() => image.evaluate(el => el.complete && el.naturalWidth > 0)).toBe(true);
      const [box, imageBox] = await Promise.all([visual.boundingBox(), image.boundingBox()]);
      expect(imageBox.x).toBeGreaterThanOrEqual(box.x - 1);
      expect(imageBox.x + imageBox.width).toBeLessThanOrEqual(box.x + box.width + 1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    }
  }
});

test('portrait experience photos use original assets and retain a safe frame', async ({ page }) => {
  await preferSpanish(page);
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    for (const [id, name] of [['pisao', 'PISÁO La casa del patacón'], ['suites', 'CTG Suites']]) {
      await page.getByRole('tab', { name }).click();
      const visual = page.locator(`[data-experience-visual="${id}"]`);
      const image = visual.locator('img');
      await expect(visual).toHaveAttribute('data-framing', 'portrait');
      await expect(image).toHaveCSS('object-fit', 'contain');
      const [outer, inner] = await Promise.all([visual.boundingBox(), image.boundingBox()]);
      expect(inner.y).toBeGreaterThan(outer.y);
      expect(inner.y + inner.height).toBeLessThan(outer.y + outer.height);
    }
  }
});

test('home exposes six informational business summaries and keeps financial details behind the account', async ({ page }) => {
  await preferSpanish(page);
  await page.goto('/');
  const offers = page.locator('#oportunidades-societarias');
  const cards = offers.getByRole('region', { name: 'Negocios disponibles para consulta' });
  await expect(cards.getByRole('article')).toHaveCount(6);
  const bocagrande = cards.getByRole('article').filter({ hasText: 'Bocagrande, Cartagena' });
  await expect(bocagrande.getByText('Concepto PISÁO Gastrobar en Bocagrande.')).toBeVisible();
  await expect(bocagrande.getByRole('link')).toHaveAttribute('href', '/socios/pisao-bocagrande');
  await expect(cards.getByText('Importes y documentos con tu cuenta')).toHaveCount(6);
  await expect(offers.getByRole('link', { name: 'Consultar simulador' })).toHaveAttribute('href', '#financiamiento-privado');
  await expect(page.locator('#confianza').getByRole('link', { name: 'Peticiones, quejas y reclamos' })).toHaveAttribute('href', '/pqr');
  const directory = page.getByRole('region', { name: 'Servicios y disponibilidad' });
  const beta = directory.getByRole('article').filter({ hasText: 'CTG Craft Beer Inversión' });
  await expect(beta.getByText('Beta cerrada', { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(cards.getByRole('article')).toHaveCount(6);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(361);
  await page.getByRole('button', { name: 'Inglés' }).click();
  await expect(offers.getByRole('heading', { name: 'Share in the profits of our businesses' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Services and availability' })).toBeVisible();
});
