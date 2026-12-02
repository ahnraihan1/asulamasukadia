import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import fs from 'node:fs';
import { env } from './config/env.js';
import { apiV1Router } from './routes/apiV1.js';
import { errorHandler } from './middleware/errorHandler.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    })
  );

  app.use(
    cors({
      origin: env.CORS_ORIGIN,
      credentials: true,
    })
  );

  app.use(express.json({ limit: '50mb' }));
  app.use(cookieParser());

  // Rate limiter for API protection (relaxed in test environment; skip loopback internal worker endpoints for 50-100+ workers)
  if (env.NODE_ENV !== 'test') {
    const limiter = rateLimit({
      windowMs: 60 * 1000,
      max: 300,
      standardHeaders: true,
      legacyHeaders: false,
      skip: (req) => {
        const ip = (req.ip || req.socket?.remoteAddress || '').toLowerCase();
        const isLoopback =
          ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1' || ip === 'localhost';
        if (!isLoopback) return false;
        const p = req.path || '';
        return (
          p.startsWith('/v1/registration/manual-') ||
          p === '/v1/registration/rage-autofill.user.js' ||
          p === '/v1/system/health'
        );
      },
      message: {
        success: false,
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many requests, please try again shortly.',
        },
      },
    });
    app.use('/api/', limiter);
  }

  app.use('/api/v1', apiV1Router);
  app.use('/api', (req, res) => {
    res.status(404).json({
      success: false,
      error: {
        code: 'API_ROUTE_NOT_FOUND',
        message: `Endpoint API tidak ditemukan (${req.method} ${req.originalUrl}). Pastikan server backend sudah di-restart ke versi terbaru.`,
      },
    });
  });

  // Serve built React frontend in production/single-port mode
  const clientDistPath = path.resolve(process.cwd(), 'dist/client');
  if (fs.existsSync(clientDistPath)) {
    app.use(express.static(clientDistPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDistPath, 'index.html'));
    });
  }

  app.use(errorHandler);

  return app;
}
