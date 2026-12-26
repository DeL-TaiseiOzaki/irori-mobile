#!/usr/bin/env node
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

/*
 * Renders the real irori-mobile React Native screens to PNG via esbuild +
 * Playwright headless Chromium using the sibling ../irori/node_modules toolchain
 * (zero extra dependencies in irori-mobile). Automatically detects compute-node
 * shared libraries, Playwright browsers, and Japanese fonts in ../.local/.
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mobileDir = path.resolve(__dirname, '..');
const workspaceDir = path.resolve(mobileDir, '..');
const iroriDir = path.resolve(workspaceDir, 'irori');
const require = createRequire(import.meta.url);

const args = process.argv.slice(2);
function getFlag(name, fallback) {
  const idx = args.indexOf(name);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
}

const outDir = path.resolve(getFlag('--out', path.join(mobileDir, '.local', 'screens')));
const themeArg = getFlag('--theme', 'both');
const lang = getFlag('--lang', 'ja') === 'en' ? 'en' : 'ja';
const themes = themeArg === 'light' || themeArg === 'dark' ? [themeArg] : ['light', 'dark'];

const localLibs = path.join(workspaceDir, '.local', 'chromium-libs', 'root');
const localBrowsers = path.join(workspaceDir, '.local', 'ms-playwright');
const localFontConf = path.join(workspaceDir, '.local', 'fonts', 'fonts.conf');

const exists = async (p) =>
  fs.access(p).then(
    () => true,
    () => false,
  );

async function loadDesktopTool(name) {
  try {
    return require(name);
  } catch {
    return require(path.join(iroriDir, 'node_modules', name));
  }
}

async function bundleHarness() {
  const esbuild = await loadDesktopTool('esbuild');
  const shimPath = path.join(__dirname, 'rn-web-shim.tsx');

  const shimPlugin = {
    name: 'irori-mobile-rn-shim',
    setup(build) {
      build.onResolve(
        {
          filter:
            /^(react-native|expo-router|react-native-safe-area-context|react-native-svg|expo-clipboard)$/,
        },
        () => ({ path: shimPath }),
      );
      build.onResolve({ filter: /^\.\.\/.*\/ui\/computers$/ }, () => ({ path: shimPath }));
      build.onResolve({ filter: /^(\.\.\/)+ui\/computers$/ }, () => ({ path: shimPath }));
      build.onResolve({ filter: /^(react|react-dom)(\/.*)?$/ }, (info) => ({
        path: require.resolve(info.path, { paths: [mobileDir] }),
      }));
    },
  };

  const result = await esbuild.build({
    entryPoints: [path.join(__dirname, 'preview-harness.tsx')],
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: ['es2022'],
    jsx: 'automatic',
    define: {
      'process.env.NODE_ENV': '"production"',
      __DEV__: 'false',
    },
    plugins: [shimPlugin],
    logLevel: 'silent',
  });
  return result.outputFiles[0].text;
}

const htmlPage = `<!doctype html>
<html lang="${lang}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      html, body, #root { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; }
      * { box-sizing: border-box; }
    </style>
  </head>
  <body>
    <div id="root"></div>
    <script src="/bundle.js"></script>
  </body>
</html>`;

async function waitForReady(page) {
  await page.waitForFunction(() => window.__iroriMobileReady === true, null, { timeout: 10_000 });
  await page.evaluate(() => document.fonts?.ready);
}

async function renderOverview(browser, theme, shots) {
  const page = await browser.newPage({ viewport: { width: 1680, height: 940 }, deviceScaleFactor: 1 });
  const bg = theme === 'dark' ? '#0b0c0e' : '#efefec';
  const tx = theme === 'dark' ? '#e5e5e5' : '#222222';
  const bezel = theme === 'dark' ? '#2c2f34' : '#1b1b1b';

  const cards = [];
  for (const shot of shots) {
    const data = (await fs.readFile(shot.path)).toString('base64');
    cards.push(`
      <div style="display:flex;flex-direction:column;align-items:center;gap:12px;">
        <div style="font-size:14px;font-weight:600;color:${tx};">${shot.label}</div>
        <div style="padding:8px;border-radius:30px;background:${bezel};box-shadow:0 12px 32px rgba(0,0,0,0.2);">
          <img src="data:image/png;base64,${data}" style="display:block;width:390px;height:844px;border-radius:22px;" />
        </div>
      </div>
    `);
  }

  await page.setContent(`<!doctype html>
    <html>
      <body style="margin:0;padding:24px;background:${bg};font-family:'Noto Sans JP','DejaVu Sans',sans-serif;display:flex;justify-content:center;gap:24px;align-items:flex-start;">
        ${cards.join('')}
      </body>
    </html>`);
  const outPath = path.join(outDir, `overview-${theme}.png`);
  await page.screenshot({ path: outPath, fullPage: true });
  await page.close();
  return outPath;
}

async function main() {
  await fs.mkdir(outDir, { recursive: true });
  const bundle = await bundleHarness();

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (url.pathname === '/bundle.js') {
      res.writeHead(200, { 'content-type': 'application/javascript; charset=utf-8' });
      res.end(bundle);
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(htmlPage);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const env = { ...process.env };
  if (await exists(path.join(localLibs, 'usr/lib/x86_64-linux-gnu'))) {
    env.LD_LIBRARY_PATH = [path.join(localLibs, 'usr/lib/x86_64-linux-gnu'), env.LD_LIBRARY_PATH]
      .filter(Boolean)
      .join(':');
    env.PATH = [path.join(localLibs, 'usr/bin'), env.PATH].filter(Boolean).join(':');
  }
  if (!env.PLAYWRIGHT_BROWSERS_PATH && (await exists(localBrowsers))) {
    env.PLAYWRIGHT_BROWSERS_PATH = localBrowsers;
    process.env.PLAYWRIGHT_BROWSERS_PATH = localBrowsers;
  }
  if (!env.FONTCONFIG_FILE && (await exists(localFontConf))) {
    env.FONTCONFIG_FILE = localFontConf;
    process.env.FONTCONFIG_FILE = localFontConf;
  }

  const { chromium } = await loadDesktopTool('playwright');
  const browser = await chromium.launch({ args: ['--no-sandbox'], env });
  const errors = [];
  const written = [];

  try {
    for (const theme of themes) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
      });
      const page = await context.newPage();
      page.on('pageerror', (err) => errors.push(`[${theme}] ${err.message}`));

      const shot = async (screen, file, label, afterLoad) => {
        await page.goto(`${baseUrl}/?screen=${screen}&theme=${theme}&lang=${lang}`);
        await waitForReady(page);
        if (afterLoad) await afterLoad();
        const outPath = path.join(outDir, file);
        await page.screenshot({ path: outPath });
        written.push(outPath);
        return { path: outPath, label };
      };

      const home = await shot(
        'home',
        `home-${theme}.png`,
        lang === 'ja' ? '1. Home（パソコン画面）' : '1. Home',
      );
      const wsAgent = await shot(
        'workspace',
        `workspace-agent-${theme}.png`,
        lang === 'ja' ? '2. Workspace（irori agent タブ）' : '2. Workspace (irori agent)',
      );
      const wsVaults = await shot(
        'workspace',
        `workspace-vaults-${theme}.png`,
        lang === 'ja' ? '3. Workspace（vault タブ）' : '3. Workspace (vault)',
        async () => {
          await page.getByTestId('workspace-tab-vaults').click();
          await page.waitForTimeout(80);
        },
      );
      const conv = await shot(
        'conversation',
        `conversation-${theme}.png`,
        lang === 'ja' ? '4. Conversation（Markdown 描画）' : '4. Conversation (Markdown)',
      );
      await shot(
        'new',
        `new-conversation-${theme}.png`,
        lang === 'ja' ? '5. 新しい会話' : '5. New Conversation',
      );

      await shot('files', `files-${theme}.png`, lang === 'ja' ? '6. ファイル' : '6. Files');

      // A long reply, on a phone tall enough to show it whole.
      await page.setViewportSize({ width: 390, height: 2650 });
      await shot('reply', `reply-${theme}.png`, 'Reply', async () => {
        await page.locator('[data-testid="reply-image"] img').waitFor({ timeout: 3000 });
        await page.waitForTimeout(80);
      });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByTestId('reply-image').click();
      await page.getByTestId('reply-image-close').waitFor({ timeout: 3000 });
      const picture = path.join(outDir, `reply-image-${theme}.png`);
      await page.screenshot({ path: picture });
      written.push(picture);

      // Smoke-test expanding the tool step inside the real Conversation screen.
      await page.goto(`${baseUrl}/?screen=conversation&theme=${theme}&lang=${lang}`);
      await waitForReady(page);
      await page.getByText('src/core/markdown.ts').click();
      await page.getByText('export function parseMarkdown').waitFor({ timeout: 3000 });

      await context.close();
      const overview = await renderOverview(browser, theme, [home, wsAgent, wsVaults, conv]);
      written.push(overview);
    }
  } finally {
    await browser.close();
    server.close();
  }

  if (errors.length) {
    console.error('Page errors detected:\n' + errors.join('\n'));
    process.exitCode = 1;
  }
  for (const file of written) console.log(file);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
