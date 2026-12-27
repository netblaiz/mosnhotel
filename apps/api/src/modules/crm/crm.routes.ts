import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware';
import { requirePermission } from '../../middleware/rbac.middleware';
import { requireModule } from '../../middleware/module.middleware';
import { validate } from '../../middleware/validate.middleware';
import {
  getGuestProfileSchema,
  addNoteSchema,
  addTagSchema,
  removeTagSchema,
  upsertPreferenceSchema,
  listSegmentSchema,
} from './crm.validation';
import {
  getGuestProfileHandler,
  addNoteHandler,
  listTagsHandler,
  addTagHandler,
  removeTagHandler,
  upsertPreferenceHandler,
  listSegmentHandler,
} from './crm.controller';

export const crmRouter = Router();

// The whole module sits behind requireModule('CRM') — a tenant without this
// module enabled gets a clean 403 on every route here, not a 404, so it's
// clear this is a billing/plan gate rather than a missing feature.
crmRouter.use(requireAuth, requireModule('CRM'));

crmRouter.get('/tags', requirePermission('crm:read'), listTagsHandler);
crmRouter.get('/guests/segment', requirePermission('crm:read'), validate(listSegmentSchema), listSegmentHandler);

crmRouter.get('/guests/:guestId/profile', requirePermission('crm:read'), validate(getGuestProfileSchema), getGuestProfileHandler);
crmRouter.post('/guests/:guestId/notes', requirePermission('crm:write'), validate(addNoteSchema), addNoteHandler);
crmRouter.post('/guests/:guestId/tags', requirePermission('crm:write'), validate(addTagSchema), addTagHandler);
crmRouter.delete('/guests/:guestId/tags/:tagId', requirePermission('crm:write'), validate(removeTagSchema), removeTagHandler);
crmRouter.put(
  '/guests/:guestId/preferences',
  requirePermission('crm:write'),
  validate(upsertPreferenceSchema),
  upsertPreferenceHandler,
);