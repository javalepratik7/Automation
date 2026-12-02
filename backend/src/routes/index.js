'use strict';

const router = require('express').Router();

router.use('/health', require('./healthRoutes'));
router.use('/naukri', require('./naukriRoutes'));

module.exports = router;
