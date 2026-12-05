import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import apiRoutes from './routes/index.js';
import { errorHandler } from './middleware/errorHandler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp() {
  const app = express();

  // Required behind Render / Railway / reverse proxies for secure cookies & rate limiting
  app.set('trust proxy', 1);

  app.use(
    helmet({
      // Allow Google Identity Services popups & Google Fonts when serving the SPA
      contentSecurityPolicy: false,
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    })
  );

  const allowedOrigins = [
    ...(process.env.CLIENT_URL || 'http://localhost:5173').split(','),
    process.env.RENDER_EXTERNAL_URL || '',
  ]
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);

  app.use((req, res, next) => {
    const requestHostOrigin = req.headers.host
      ? `${req.protocol}://${req.headers.host}`
      : null;

    return cors({
      origin(origin, callback) {
        const cleanOrigin = origin ? origin.replace(/\/$/, '') : '';
        if (
          !cleanOrigin ||
          allowedOrigins.includes(cleanOrigin) ||
          (requestHostOrigin && cleanOrigin === requestHostOrigin)
        ) {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
    })(req, res, next);
  });

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.use('/api', apiRoutes);

  // Serve built React frontend when present in production (single-service deploy)
  const clientDistPath = path.resolve(__dirname, '../../client/dist');
  const serveSpa =
    process.env.NODE_ENV === 'production' && fs.existsSync(path.join(clientDistPath, 'index.html'));

  if (serveSpa) {
    app.use(express.static(clientDistPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      return res.sendFile(path.join(clientDistPath, 'index.html'));
    });
  }

  app.use((_req, res) => {
    res.status(404).json({ message: 'API route not found' });
  });

  app.use(errorHandler);
  return app;
}
