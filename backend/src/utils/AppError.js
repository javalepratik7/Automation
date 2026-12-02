'use strict';

/**
 * An error that is safe to show to the client.
 *   throw new AppError('Job not found', 404);
 */
class AppError extends Error {
  constructor(message, statusCode = 400, errors = null) {
    super(message);
    this.statusCode = statusCode;
    this.errors = errors;
    this.expose = true;
  }
}

module.exports = AppError;
