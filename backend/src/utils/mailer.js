'use strict';

const nodemailer = require('nodemailer');
const config = require('../config/env');
const logger = require('./logger');

let transporter = null;

const getTransporter = () => {
  if (transporter) return transporter;
  const { service, host, port, secure, user, pass } = config.email;
  transporter = nodemailer.createTransport({
    ...(service ? { service } : { host }),
    port,
    secure,
    auth: { user, pass },
  });
  return transporter;
};

const isConfigured = () => Boolean(config.email.user && config.email.pass);

/**
 * Send an email. Returns true/false; never throws (callers are cron jobs / error paths).
 */
const sendMail = async ({ to, subject, text, html }) => {
  if (!isConfigured()) {
    logger.warn('[mail] SMTP_USER / SMTP_PASS not set, email skipped');
    return false;
  }
  try {
    const info = await getTransporter().sendMail({ from: config.email.from, to, subject, text, html });
    logger.info(`[mail] sent "${subject}" to ${to} (${info.messageId})`);
    return true;
  } catch (err) {
    logger.error(`[mail] failed to send "${subject}": ${err.message}`);
    return false;
  }
};

/** Check the SMTP login without sending anything. */
const verify = () => getTransporter().verify();

module.exports = { sendMail, verify, isConfigured };
