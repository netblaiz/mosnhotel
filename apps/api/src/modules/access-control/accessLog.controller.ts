import { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiError } from '../../utils/apiError';
import * as accessLogService from './accessLog.service';

export const listAccessLogsHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const q = req.query as unknown as {
    propertyId?: string;
    checkpointType?: string;
    result?: string;
    from?: string;
    to?: string;
    page: number;
    pageSize: number;
  };
  const result = await accessLogService.listAccessLogs({ tenantId: req.auth.tenantId, ...q });
  res.status(200).json(result);
});
