import express from 'express';
import { PrismaClient } from '@prisma/client';
import { body, validationResult } from 'express-validator';
import { CustomError } from '../middleware/errorHandler';
import { authenticate, canAccessAccount, AuthRequest } from '../middleware/auth';
import { auditLog } from '../middleware/auditLog';
import { logger } from '../utils/logger';
import { calculateBalance } from '../utils/compliance';

const router = express.Router();
const prisma = new PrismaClient();

// Get payments for an account
router.get(
  '/account/:accountId',
  authenticate,
  canAccessAccount,
  async (req: AuthRequest, res, next) => {
    try {
      const { accountId } = req.params;
      const { status, limit = 50 } = req.query;

      const where: any = { accountId };
      if (status) {
        where.status = status;
      }

      const payments = await prisma.payment.findMany({
        where,
        take: Number(limit),
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: {
              firstName: true,
              lastName: true,
            },
          },
          paymentPlan: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      });

      res.json({ payments });
    } catch (error) {
      next(error);
    }
  }
);

// Create payment
router.post(
  '/',
  authenticate,
  canAccessAccount,
  auditLog,
  [
    body('accountId').isString().notEmpty(),
    body('amount').isFloat({ min: 0.01 }),
    body('paymentMethod').isIn([
      'ACH',
      'CREDIT_CARD',
      'DEBIT_CARD',
      'CHECK',
      'MONEY_ORDER',
      'WIRE_TRANSFER',
      'CASH',
    ]),
    body('paymentType').isIn(['ONE_TIME', 'RECURRING', 'SETTLEMENT', 'PAYMENT_PLAN']),
    body('scheduledDate').isISO8601(),
  ],
  async (req: AuthRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const {
        accountId,
        paymentPlanId,
        amount,
        paymentMethod,
        paymentType,
        scheduledDate,
        checkNumber,
        cardLast4,
        achAccount,
        notes,
      } = req.body;

      const account = await prisma.account.findUnique({
        where: { id: accountId },
      });

      if (!account) {
        throw new CustomError('Account not found', 404);
      }

      // Create payment
      const payment = await prisma.payment.create({
        data: {
          accountId,
          paymentPlanId,
          amount,
          paymentMethod,
          paymentType,
          status: 'PENDING',
          scheduledDate: new Date(scheduledDate),
          checkNumber,
          cardLast4,
          achAccount,
          notes,
          processedBy: req.user!.id,
        },
        include: {
          user: {
            select: {
              firstName: true,
              lastName: true,
            },
          },
        },
      });

      // TODO: Process payment via payment processor (Stripe, ACH, etc.)
      // For now, mark as processing
      await prisma.payment.update({
        where: { id: payment.id },
        data: { status: 'PROCESSING' },
      });

      // Log activity
      await prisma.activityLog.create({
        data: {
          accountId,
          userId: req.user!.id,
          action: 'PAYMENT_CREATED',
          entityType: 'Payment',
          entityId: payment.id,
          changes: { payment },
        },
      });

      logger.info('Payment created', {
        accountId,
        paymentId: payment.id,
        amount,
        userId: req.user?.id,
      });

      res.status(201).json({ payment });
    } catch (error) {
      next(error);
    }
  }
);

// Update payment status
router.put(
  '/:id/status',
  authenticate,
  auditLog,
  [
    body('status').isIn([
      'PENDING',
      'PROCESSING',
      'COMPLETED',
      'FAILED',
      'CANCELLED',
      'REFUNDED',
    ]),
  ],
  async (req: AuthRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { id } = req.params;
      const { status, failureReason, transactionId } = req.body;

      const payment = await prisma.payment.findUnique({
        where: { id },
        include: {
          account: true,
        },
      });

      if (!payment) {
        throw new CustomError('Payment not found', 404);
      }

      // Check access
      if (req.user?.role === 'AGENT' && payment.account.assignedAgentId !== req.user.id) {
        throw new CustomError('Access denied', 403);
      }

      const updateData: any = { status };
      if (status === 'COMPLETED') {
        updateData.processedDate = new Date();
        updateData.transactionId = transactionId;
      } else if (status === 'FAILED') {
        updateData.failedDate = new Date();
        updateData.failureReason = failureReason;
      }

      const updatedPayment = await prisma.payment.update({
        where: { id },
        data: updateData,
      });

      // Update account balance if payment completed
      if (status === 'COMPLETED') {
        const totalPayments = await prisma.payment.aggregate({
          where: {
            accountId: payment.accountId,
            status: 'COMPLETED',
          },
          _sum: {
            amount: true,
          },
        });

        const calculatedBalance = calculateBalance(
          Number(payment.account.originalBalance),
          payment.account.interestRate ? Number(payment.account.interestRate) : null,
          Number(payment.account.fees),
          Number(totalPayments._sum.amount || 0),
          payment.account.placementDate
        );

        await prisma.account.update({
          where: { id: payment.accountId },
          data: {
            currentBalance: calculatedBalance,
            lastPaymentAmount: payment.amount,
            lastPaymentDate: new Date(),
          },
        });

        // Update payment plan if applicable
        if (payment.paymentPlanId) {
          const plan = await prisma.paymentPlan.findUnique({
            where: { id: payment.paymentPlanId },
          });

          if (plan) {
            const newAmountPaid = Number(plan.amountPaid) + Number(payment.amount);
            const newPaymentsMade = plan.paymentsMade + 1;

            await prisma.paymentPlan.update({
              where: { id: payment.paymentPlanId },
              data: {
                amountPaid: newAmountPaid,
                paymentsMade: newPaymentsMade,
                status:
                  newAmountPaid >= Number(plan.totalAmount)
                    ? 'COMPLETED'
                    : plan.status,
              },
            });
          }
        }
      }

      // Log activity
      await prisma.activityLog.create({
        data: {
          accountId: payment.accountId,
          userId: req.user!.id,
          action: 'PAYMENT_STATUS_UPDATED',
          entityType: 'Payment',
          entityId: payment.id,
          changes: {
            before: { status: payment.status },
            after: { status },
          },
        },
      });

      logger.info('Payment status updated', {
        paymentId: payment.id,
        status,
        userId: req.user?.id,
      });

      res.json({ payment: updatedPayment });
    } catch (error) {
      next(error);
    }
  }
);

// Create payment plan
router.post(
  '/plans',
  authenticate,
  canAccessAccount,
  auditLog,
  [
    body('accountId').isString().notEmpty(),
    body('name').trim().notEmpty(),
    body('totalAmount').isFloat({ min: 0.01 }),
    body('installmentAmount').isFloat({ min: 0.01 }),
    body('frequency').isIn(['DAILY', 'WEEKLY', 'BIWEEKLY', 'MONTHLY', 'QUARTERLY']),
    body('startDate').isISO8601(),
    body('numberOfPayments').isInt({ min: 1 }),
  ],
  async (req: AuthRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const {
        accountId,
        name,
        totalAmount,
        installmentAmount,
        frequency,
        startDate,
        numberOfPayments,
        isSettlement,
        settlementTerms,
        autoPayEnabled,
        autoPayMethod,
        autoPayDetails,
      } = req.body;

      const account = await prisma.account.findUnique({
        where: { id: accountId },
      });

      if (!account) {
        throw new CustomError('Account not found', 404);
      }

      // Calculate end date
      const start = new Date(startDate);
      let endDate = new Date(start);

      switch (frequency) {
        case 'DAILY':
          endDate.setDate(endDate.getDate() + numberOfPayments);
          break;
        case 'WEEKLY':
          endDate.setDate(endDate.getDate() + numberOfPayments * 7);
          break;
        case 'BIWEEKLY':
          endDate.setDate(endDate.getDate() + numberOfPayments * 14);
          break;
        case 'MONTHLY':
          endDate.setMonth(endDate.getMonth() + numberOfPayments);
          break;
        case 'QUARTERLY':
          endDate.setMonth(endDate.getMonth() + numberOfPayments * 3);
          break;
      }

      const paymentPlan = await prisma.paymentPlan.create({
        data: {
          accountId,
          name,
          totalAmount,
          installmentAmount,
          frequency,
          startDate: start,
          endDate,
          numberOfPayments,
          isSettlement: isSettlement || false,
          settlementTerms,
          autoPayEnabled: autoPayEnabled || false,
          autoPayMethod,
          autoPayDetails,
        },
      });

      // Update account status
      await prisma.account.update({
        where: { id: accountId },
        data: {
          status: 'IN_PAYMENT_PLAN',
        },
      });

      // Log activity
      await prisma.activityLog.create({
        data: {
          accountId,
          userId: req.user!.id,
          action: 'PAYMENT_PLAN_CREATED',
          entityType: 'PaymentPlan',
          entityId: paymentPlan.id,
          changes: { paymentPlan },
        },
      });

      logger.info('Payment plan created', {
        accountId,
        planId: paymentPlan.id,
        userId: req.user?.id,
      });

      res.status(201).json({ paymentPlan });
    } catch (error) {
      next(error);
    }
  }
);

// Get payment plan
router.get(
  '/plans/:id',
  authenticate,
  async (req: AuthRequest, res, next) => {
    try {
      const { id } = req.params;

      const paymentPlan = await prisma.paymentPlan.findUnique({
        where: { id },
        include: {
          account: {
            select: {
              id: true,
              accountNumber: true,
              debtorFirstName: true,
              debtorLastName: true,
            },
          },
          payments: {
            orderBy: { scheduledDate: 'asc' },
            include: {
              user: {
                select: {
                  firstName: true,
                  lastName: true,
                },
              },
            },
          },
        },
      });

      if (!paymentPlan) {
        throw new CustomError('Payment plan not found', 404);
      }

      // Check access
      if (req.user?.role === 'AGENT' && paymentPlan.account.assignedAgentId !== req.user.id) {
        throw new CustomError('Access denied', 403);
      }

      res.json({ paymentPlan });
    } catch (error) {
      next(error);
    }
  }
);

export default router;

