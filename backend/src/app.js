'use strict';

const express     = require('express');
const helmet      = require('helmet');
const cors        = require('cors');
const compression = require('compression');
const morgan      = require('morgan');

const config       = require('./config/env');
const routes       = require('./routes');
const notFound     = require('./middlewares/notFound');
const errorHandler = require('./middlewares/errorHandler');
const requireAuth  = require('./middlewares/requireAuth');
const logger       = require('./utils/logger');

const app = express();

// Behind a reverse proxy (Caddy) in production: use X-Forwarded-For for req.ip
if (config.server.env === 'production') app.set('trust proxy', 1);

// -------------------------------------------------------
// Security & global middlewares
// -------------------------------------------------------
app.use(helmet());

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (curl, Postman, server-to-server)
    if (!origin) return callback(null, true);
    if (config.cors.allowedOrigins.includes(origin)) return callback(null, true);
    callback(new Error(`CORS policy: origin ${origin} not allowed`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

app.use(compression());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

app.use(morgan(config.server.env === 'production' ? 'combined' : 'dev', {
  stream: { write: (msg) => logger.http(msg.trim()) },
}));

// -------------------------------------------------------
// Routes
// -------------------------------------------------------
app.use('/api/v1', requireAuth, routes);

// 404 + global error handler (must be last)
app.use(notFound);
app.use(errorHandler);

module.exports = app;
