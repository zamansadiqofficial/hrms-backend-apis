const express = require('express');
const router = express.Router();
const { requireAuth, requirePermission } = require('../middleware/auth.middleware');
const { enforceTenantScope } = require('../middleware/tenant.middleware');
const { resolveEmployeeContext } = require('../middleware/employeeContext.middleware');
const {
  listRemoteWorkRequests, createRemoteWorkRequest, updateRemoteWorkStatus,
} = require('../controllers/remoteWork.controller');

router.use(requireAuth, enforceTenantScope, resolveEmployeeContext);

router.get('/', listRemoteWorkRequests);
router.post('/', requirePermission('remote_work.request'), createRemoteWorkRequest);
router.patch('/:id/status', requirePermission('remote_work.approve'), updateRemoteWorkStatus);

module.exports = router;
