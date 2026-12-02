'use strict';

const winston = require('winston');

const { combine, timestamp, printf, colorize, errors } = winston.format;
const env = process.env.NODE_ENV || 'development';

const logFormat = printf(({ level, message, timestamp, stack }) => `${timestamp} [${level}]: ${stack || message}`);

const logger = winston.createLogger({
  level: env === 'production' ? 'info' : 'debug',
  format: combine(timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }), errors({ stack: true }), logFormat),
  transports: [
    new winston.transports.Console({
      format: combine(colorize(), timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }), errors({ stack: true }), logFormat),
    }),
    new winston.transports.File({ filename: 'logs/error.log', level: 'error' }),
    new winston.transports.File({ filename: 'logs/combined.log' }),
  ],
});

module.exports = logger;
