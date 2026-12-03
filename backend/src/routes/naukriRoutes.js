'use strict';

const router = require('express').Router();
const NaukriController = require('../controllers/naukriController');
const NaukriJobController = require('../controllers/naukriJobController');
const NaukriApplyController = require('../controllers/naukriApplyController');
const NaukriAuthController = require('../controllers/naukriAuthController');

router.get('/auth', NaukriAuthController.status);
router.put('/auth/token', NaukriAuthController.setToken);

router.post('/profile-update/run', NaukriController.runNow);
router.get('/profile-update/logs', NaukriController.logs);

router.get('/jobs/recommended', NaukriJobController.recommended);
router.get('/jobs/stored', NaukriJobController.stored);
router.get('/jobs', NaukriJobController.list);
router.patch('/jobs/:jobId/status', NaukriJobController.setStatus);

router.post('/jobs/:jobId/apply', NaukriApplyController.applyOne);
router.post('/apply/run', NaukriApplyController.runBatch);
router.post('/apply/today', NaukriApplyController.startToday);
router.get('/apply/today', NaukriApplyController.todayStatus);
router.get('/applications/jobs', NaukriApplyController.appliedJobs);
router.get('/applications', NaukriApplyController.list);

module.exports = router;
