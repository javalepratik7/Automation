'use strict';

const router = require('express').Router();
const HealthController = require('../controllers/healthController');

router.get('/', HealthController.check);

module.exports = router;
