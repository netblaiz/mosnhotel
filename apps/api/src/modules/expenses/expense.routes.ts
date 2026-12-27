import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware';
import { requirePermission } from '../../middleware/rbac.middleware';
import { requireModule } from '../../middleware/module.middleware';
import { validate } from '../../middleware/validate.middleware';
import { createExpenseSchema, deleteExpenseSchema, listExpensesSchema } from './expense.validation';
import { createExpenseHandler, deleteExpenseHandler, listExpensesHandler } from './expense.controller';

export const expenseRouter = Router();

expenseRouter.use(requireAuth, requireModule('EXPENSES'));

expenseRouter.get('/', requirePermission('expense:read'), validate(listExpensesSchema), listExpensesHandler);
expenseRouter.post('/', requirePermission('expense:write'), validate(createExpenseSchema), createExpenseHandler);
expenseRouter.delete('/:expenseId', requirePermission('expense:write'), validate(deleteExpenseSchema), deleteExpenseHandler);