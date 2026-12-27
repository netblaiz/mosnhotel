import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware';
import { requirePermission } from '../../middleware/rbac.middleware';
import { validate } from '../../middleware/validate.middleware';
import {
  createPropertySchema,
  createRoomSchema,
  createRoomsBulkSchema,
  createRoomTypeSchema,
  listPropertiesSchema,
  listRoomsSchema,
  listRoomTypesSchema,
  updateRoomStatusSchema,
} from './property.validation';
import {
  createPropertyHandler,
  createRoomHandler,
  createRoomsBulkHandler,
  createRoomTypeHandler,
  listPropertiesHandler,
  listRoomsHandler,
  listRoomTypesHandler,
  updateRoomStatusHandler,
} from './property.controller';

export const propertyRouter = Router();

propertyRouter.use(requireAuth);

propertyRouter.get('/', requirePermission('property:read'), validate(listPropertiesSchema), listPropertiesHandler);
propertyRouter.post('/', requirePermission('property:manage'), validate(createPropertySchema), createPropertyHandler);

propertyRouter.get('/:propertyId/room-types', requirePermission('property:read'), validate(listRoomTypesSchema), listRoomTypesHandler);
propertyRouter.post('/:propertyId/room-types', requirePermission('property:manage'), validate(createRoomTypeSchema), createRoomTypeHandler);

propertyRouter.get('/:propertyId/rooms', requirePermission('property:read'), validate(listRoomsSchema), listRoomsHandler);
propertyRouter.post('/:propertyId/rooms', requirePermission('property:manage'), validate(createRoomSchema), createRoomHandler);
// Registered before the :roomId route so "bulk" is never read as a room id.
propertyRouter.post('/:propertyId/rooms/bulk', requirePermission('property:manage'), validate(createRoomsBulkSchema), createRoomsBulkHandler);
propertyRouter.patch(
  '/:propertyId/rooms/:roomId',
  requirePermission('property:manage'),
  validate(updateRoomStatusSchema),
  updateRoomStatusHandler,
);