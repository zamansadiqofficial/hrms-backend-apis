
const express = require('express');
const router = express.Router();

const {
  requireAuth,
  requirePermission
} = require('../middleware/auth.middleware');

const { enforceTenantScope } = require('../middleware/tenant.middleware');
const { resolveEmployeeContext } = require('../middleware/employeeContext.middleware');

const {
  listConversations,
  createConversation,
  listMessages,
  sendMessage,
  listParticipants,
  addParticipant,
  removeParticipant
} = require('../controllers/chat.controller');

router.use(
  requireAuth,
  enforceTenantScope,
  resolveEmployeeContext
);

router.get('/conversations', listConversations);
router.post('/conversations', createConversation);

router.get(
  '/conversations/:conversationId/messages',
  listMessages
);

router.post(
  '/conversations/:conversationId/messages',
  sendMessage
);

router.get(
  '/conversations/:conversationId/participants',
  listParticipants
);

router.post(
  '/conversations/:conversationId/participants',
  requirePermission('workspace.manage'),
  addParticipant
);

router.delete(
  '/conversations/:conversationId/participants/:employeeId',
  requirePermission('workspace.manage'),
  removeParticipant
);

module.exports = router;
