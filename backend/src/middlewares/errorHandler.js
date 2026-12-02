'use strict';

const logger = require('../utils/logger');
const { sendError } = require('../utils/response');

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  // Malformed JSON body
  if (err.type === 'entity.parse.failed') {
    return sendError(res, 'Invalid JSON body', 400);
  }

  // MySQL duplicate entry
  if (err.code === 'ER_DUP_ENTRY') {
    return sendError(res, 'A record with that value already exists', 409);
  }

  // MySQL foreign-key violation
  if (err.code === 'ER_ROW_IS_REFERENCED_2' || err.code === 'ER_NO_REFERENCED_ROW_2') {
    return sendError(res, 'Referenced record does not exist', 400);
  }

  const statusCode = err.statusCode || 500;
  if (statusCode >= 500) logger.error(err);

  const message = err.expose ? err.message : 'Internal Server Error';
  return sendError(res, message, statusCode, err.expose ? err.errors : null);
};

module.exports = errorHandler;
