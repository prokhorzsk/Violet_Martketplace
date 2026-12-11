const express = require('express');
const router = express.Router();
const referenceController = require('../controllers/referenceController');
const { requireAdmin } = require('../middleware/auth');

router.get('/categories', referenceController.getCategories);
router.get('/cities', referenceController.getCities);
router.get('/hero-ad', referenceController.getHeroAd);
// Re-seeding reference data is an admin-only operation
router.post('/init', requireAdmin, referenceController.initData);

module.exports = router;
