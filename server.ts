import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { createApiApp } from './src/server/app.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

type SsrRenderer = (templateHtml: string, req: Request, res: Response) => string;

function isHtmlPageRequest(req: Request): boolean {
  if (req.method !== 'GET') return false;
  const p = req.path;
  if (
    p.startsWith('/api/') ||
    p === '/robots.txt' ||
    p === '/sitemap.xml' ||
    p.startsWith('/@') ||
    p.startsWith('/src/') ||
    p.startsWith('/node_modules/') ||
    p.startsWith('/assets/')
  ) {
    return false;
  }
  if (/\.[a-z0-9]{2,6}$/i.test(p)) return false;
  const accept = req.headers.accept ?? '';
  return accept.includes('text/html') || accept.includes('*/*') || accept === '';
}

async function startServer() {
  const app = createApiApp();
  const renderStorefrontHtml = app.locals.renderStorefrontHtml as SsrRenderer;

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    app.get('*', async (req, res, next) => {
      if (!isHtmlPageRequest(req)) {
        next();
        return;
      }
      try {
        const templatePath = path.resolve(process.cwd(), 'index.html');
        const rawTemplate = fs.readFileSync(templatePath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawTemplate);
        const ssrHtml = renderStorefrontHtml(transformed, req, res);
        res.status(200).send(ssrHtml);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      const assetsDir = path.join(distDir, 'assets');
      if (fs.existsSync(assetsDir)) {
        app.use(
          '/assets',
          express.static(assetsDir, {
            maxAge: '1y',
            immutable: true,
          })
        );
      }
      app.use(express.static(distDir, { index: false, maxAge: '1h' }));

      const distIndexPath = path.join(distDir, 'index.html');
      const cachedDistHtml = fs.existsSync(distIndexPath)
        ? fs.readFileSync(distIndexPath, 'utf8')
        : '';

      app.get('*', (req, res) => {
        if (cachedDistHtml) {
          res.status(200).send(renderStorefrontHtml(cachedDistHtml, req, res));
          return;
        }
        res.status(404).send('Storefront build not found.');
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Juniha Care server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Juniha Care server:', err);
  process.exit(1);
});
