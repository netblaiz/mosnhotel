import { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiError } from '../../utils/apiError';
import { assertPropertyInTenant } from '../../utils/tenantScope';
import { getEnabledModules } from '../../utils/tenantModules';
import * as calc from './dashboard.calc';
import * as dashboardService from './dashboard.service';

export const summaryHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const q = req.query as { propertyId?: string; from?: string; to?: string };

  // Default to the current calendar month.
  const monthStart = calc.startOfUtcMonth(new Date());
  const from = q.from ? (calc.parseIsoDate(q.from) as Date) : monthStart;
  const to = q.to ? (calc.parseIsoDate(q.to) as Date) : calc.addUtcDays(calc.addUtcMonths(monthStart, 1), -1);

  if (to.getTime() < from.getTime()) throw ApiError.badRequest('"to" must not be before "from"');
  if (calc.diffDays(to, from) > 366) throw ApiError.badRequest('Choose a range of a year or less');
  if (q.propertyId) await assertPropertyInTenant(req.auth.tenantId, q.propertyId);

  const modules = await getEnabledModules(req.auth.tenantId);
  const summary = await dashboardService.getSummary({
    tenantId: req.auth.tenantId,
    propertyId: q.propertyId,
    from,
    to,
    modules,
  });
  res.status(200).json(summary);
});

export const performanceHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const q = req.query as unknown as { propertyId?: string; range: calc.PerformanceRange };
  if (q.propertyId) await assertPropertyInTenant(req.auth.tenantId, q.propertyId);

  const modules = await getEnabledModules(req.auth.tenantId);
  const performance = await dashboardService.getPerformance({
    tenantId: req.auth.tenantId,
    propertyId: q.propertyId,
    range: q.range,
    modules,
  });
  res.status(200).json(performance);
});