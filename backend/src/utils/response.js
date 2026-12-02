'use strict';

/**
 * Standardised success response: { success, message, data? }
 */
const sendSuccess = (res, data = null, message = 'Success', statusCode = 200) => {
  const payload = { success: true, message };
  if (data !== null) payload.data = data;
  return res.status(statusCode).json(payload);
};

/**
 * Standardised error response: { success: false, message, errors? }
 */
const sendError = (res, message = 'Internal Server Error', statusCode = 500, errors = null) => {
  const payload = { success: false, message };
  if (errors) payload.errors = errors;
  return res.status(statusCode).json(payload);
};

/**
 * Paginated list response: { success, message, data, meta }
 */
const sendPaginated = (res, rows, total, page, limit, message = 'Data fetched') =>
  res.status(200).json({
    success: true,
    message,
    data: rows,
    meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
  });

module.exports = { sendSuccess, sendError, sendPaginated };
