const express = require('express');
const router = express.Router();
const { requireAuth, requirePermission } = require('../middleware/auth.middleware');
const { enforceTenantScope } = require('../middleware/tenant.middleware');
const { resolveEmployeeContext } = require('../middleware/employeeContext.middleware');
const {
  listOvertimeRequests, createOvertimeRequest, updateOvertimeStatus, getHoursSummary,
} = require('../controllers/overtime.controller');

router.use(requireAuth, enforceTenantScope, resolveEmployeeContext);

router.get('/', listOvertimeRequests);
router.post('/', requirePermission('overtime.request'), createOvertimeRequest);
router.patch('/:id/status', requirePermission('overtime.approve'), updateOvertimeStatus);
router.get('/hours-summary', getHoursSummary);

module.exports = router;
