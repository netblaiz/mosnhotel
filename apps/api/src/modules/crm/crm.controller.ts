import { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiError } from '../../utils/apiError';
import * as crmService from './crm.service';

export const getGuestProfileHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const profile = await crmService.getGuestProfile(req.auth.tenantId, req.params.guestId);
  res.status(200).json(profile);
});

export const addNoteHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const note = await crmService.addNote({
    tenantId: req.auth.tenantId,
    guestId: req.params.guestId,
    authorStaffId: req.auth.userId,
    category: req.body.category,
    body: req.body.body,
  });
  res.status(201).json(note);
});

export const listTagsHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const tags = await crmService.listTags(req.auth.tenantId);
  res.status(200).json(tags);
});

export const addTagHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const result = await crmService.addTagToGuest({
    tenantId: req.auth.tenantId,
    guestId: req.params.guestId,
    tagName: req.body.tagName,
    color: req.body.color,
    actorStaffId: req.auth.userId,
  });
  res.status(201).json(result);
});

export const removeTagHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  await crmService.removeTagFromGuest(req.auth.tenantId, req.params.guestId, req.params.tagId, req.auth.userId);
  res.status(204).send();
});

export const upsertPreferenceHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const preference = await crmService.upsertPreference({
    tenantId: req.auth.tenantId,
    guestId: req.params.guestId,
    key: req.body.key,
    value: req.body.value,
    actorStaffId: req.auth.userId,
  });
  res.status(200).json(preference);
});

export const listSegmentHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const { tagName, minStays } = req.query as unknown as { tagName?: string; minStays?: number };
  const guests = await crmService.listGuestsBySegment(req.auth.tenantId, { tagName, minStays });
  res.status(200).json({ items: guests, total: guests.length });
});