import express from 'express';
import { PrismaClient } from '@prisma/client';
import { body, query, validationResult } from 'express-validator';
import { CustomError } from '../middleware/errorHandler';
import { authenticate, canAccessAccount, AuthRequest } from '../middleware/auth';
import { auditLog } from '../middleware/auditLog';
import { logger } from '../utils/logger';
import { calculateBalance } from '../utils/compliance';

const router = express.Router();
const prisma = new PrismaClient();

// Get all accounts with filters
router.get(
  '/',
  authenticate,
  [
    query('status').optional().isIn([
      'ACTIVE',
      'IN_PAYMENT_PLAN',
      'SETTLED',
      'DISPUTED',
      'BANKRUPTCY',
      'CEASE_AND_DESIST',
      'CLOSED',
      'WRITTEN_OFF',
    ]),
    query('assignedAgentId').optional().isString(),
    query('search').optional().isString(),
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ],
  async (req: AuthRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const {
        status,
        assignedAgentId,
        search,
        page = 1,
        limit = 20,
      } = req.query;

      const skip = (Number(page) - 1) * Number(limit);

      // Build where clause
      const where: any = {};

      // Role-based filtering: agents can only see their assigned accounts
      if (req.user?.role === 'AGENT') {
        where.assignedAgentId = req.user.id;
      } else if (assignedAgentId) {
        where.assignedAgentId = assignedAgentId as string;
      }

      if (status) {
        where.status = status;
      }

      if (search) {
        where.OR = [
          { accountNumber: { contains: search as string, mode: 'insensitive' } },
          { debtorFirstName: { contains: search as string, mode: 'insensitive' } },
          { debtorLastName: { contains: search as string, mode: 'insensitive' } },
          { debtorPhone: { contains: search as string, mode: 'insensitive' } },
          { debtorEmail: { contains: search as string, mode: 'insensitive' } },
        ];
      }

      const [accounts, total] = await Promise.all([
        prisma.account.findMany({
          where,
          skip,
          take: Number(limit),
          include: {
            assignedAgent: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
            _count: {
              select: {
                payments: true,
                communications: true,
                documents: true,
              },
            },
          },
          orderBy: { updatedAt: 'desc' },
        }),
        prisma.account.count({ where }),
      ]);

      res.json({
        accounts,
        pagination: {
          page: Number(page),
          limit: Number(limit),
          total,
          pages: Math.ceil(total / Number(limit)),
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

// Get account by ID
router.get(
  '/:id',
  authenticate,
  canAccessAccount,
  async (req: AuthRequest, res, next) => {
    try {
      const { id } = req.params;

      const account = await prisma.account.findUnique({
        where: { id },
        include: {
          assignedAgent: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
            },
          },
          contacts: true,
          paymentPlans: {
            where: { status: 'ACTIVE' },
            orderBy: { createdAt: 'desc' },
          },
          payments: {
            take: 10,
            orderBy: { createdAt: 'desc' },
            include: {
              user: {
                select: {
                  firstName: true,
                  lastName: true,
                },
              },
            },
          },
          communications: {
            take: 10,
            orderBy: { timestamp: 'desc' },
            include: {
              user: {
                select: {
                  firstName: true,
                  lastName: true,
                },
              },
            },
          },
          documents: {
            take: 10,
            orderBy: { createdAt: 'desc' },
          },
          disputes: {
            where: { status: { in: ['OPEN', 'INVESTIGATING'] } },
            orderBy: { createdAt: 'desc' },
          },
          activities: {
            take: 20,
            orderBy: { createdAt: 'desc' },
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

      if (!account) {
        throw new CustomError('Account not found', 404);
      }

      // Calculate current balance
      const totalPayments = await prisma.payment.aggregate({
        where: {
          accountId: id,
          status: 'COMPLETED',
        },
        _sum: {
          amount: true,
        },
      });

      const calculatedBalance = calculateBalance(
        Number(account.originalBalance),
        account.interestRate ? Number(account.interestRate) : null,
        Number(account.fees),
        Number(totalPayments._sum.amount || 0),
        account.placementDate
      );

      res.json({
        ...account,
        calculatedBalance,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Create new account
router.post(
  '/',
  authenticate,
  auditLog,
  [
    body('accountNumber').trim().notEmpty(),
    body('currentCreditor').trim().notEmpty(),
    body('debtorFirstName').trim().notEmpty(),
    body('debtorLastName').trim().notEmpty(),
    body('debtorPhone').trim().notEmpty(),
    body('debtorAddress').isObject(),
    body('originalBalance').isFloat({ min: 0 }),
    body('placementDate').isISO8601(),
  ],
  async (req: AuthRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const {
        accountNumber,
        originalCreditor,
        currentCreditor,
        debtorFirstName,
        debtorLastName,
        debtorSsn,
        debtorDateOfBirth,
        debtorEmail,
        debtorPhone,
        debtorAltPhone,
        debtorAddress,
        debtorAltAddress,
        originalBalance,
        currentBalance,
        interestRate,
        fees,
        placementDate,
        chargeOffDate,
        statuteOfLimitations,
        assignedAgentId,
      } = req.body;

      // Check if account number exists
      const existing = await prisma.account.findUnique({
        where: { accountNumber },
      });

      if (existing) {
        throw new CustomError('Account number already exists', 400);
      }

      const account = await prisma.account.create({
        data: {
          accountNumber,
          originalCreditor,
          currentCreditor,
          debtorFirstName,
          debtorLastName,
          debtorSsn, // Should be encrypted in production
          debtorDateOfBirth: debtorDateOfBirth
            ? new Date(debtorDateOfBirth)
            : null,
          debtorEmail,
          debtorPhone,
          debtorAltPhone,
          debtorAddress,
          debtorAltAddress,
          originalBalance,
          currentBalance: currentBalance || originalBalance,
          interestRate,
          fees: fees || 0,
          placementDate: new Date(placementDate),
          chargeOffDate: chargeOffDate ? new Date(chargeOffDate) : null,
          statuteOfLimitations: statuteOfLimitations
            ? new Date(statuteOfLimitations)
            : null,
          assignedAgentId: assignedAgentId || req.user?.id,
        },
        include: {
          assignedAgent: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
            },
          },
        },
      });

      // Log activity
      await prisma.activityLog.create({
        data: {
          accountId: account.id,
          userId: req.user!.id,
          action: 'ACCOUNT_CREATED',
          entityType: 'Account',
          entityId: account.id,
          changes: { created: account },
        },
      });

      logger.info('Account created', {
        accountId: account.id,
        accountNumber: account.accountNumber,
        userId: req.user?.id,
      });

      res.status(201).json({ account });
    } catch (error) {
      next(error);
    }
  }
);

// Update account
router.put(
  '/:id',
  authenticate,
  canAccessAccount,
  auditLog,
  async (req: AuthRequest, res, next) => {
    try {
      const { id } = req.params;

      const account = await prisma.account.findUnique({
        where: { id },
      });

      if (!account) {
        throw new CustomError('Account not found', 404);
      }

      const updateData: any = {};

      // Only allow certain fields to be updated
      const allowedFields = [
        'debtorEmail',
        'debtorPhone',
        'debtorAltPhone',
        'debtorAddress',
        'debtorAltAddress',
        'currentBalance',
        'interestRate',
        'fees',
        'status',
        'assignedAgentId',
        'notes',
      ];

      for (const field of allowedFields) {
        if (req.body[field] !== undefined) {
          updateData[field] = req.body[field];
        }
      }

      // Handle date fields
      if (req.body.chargeOffDate) {
        updateData.chargeOffDate = new Date(req.body.chargeOffDate);
      }
      if (req.body.statuteOfLimitations) {
        updateData.statuteOfLimitations = new Date(req.body.statuteOfLimitations);
      }

      const updatedAccount = await prisma.account.update({
        where: { id },
        data: updateData,
        include: {
          assignedAgent: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
            },
          },
        },
      });

      // Log activity
      await prisma.activityLog.create({
        data: {
          accountId: account.id,
          userId: req.user!.id,
          action: 'ACCOUNT_UPDATED',
          entityType: 'Account',
          entityId: account.id,
          changes: {
            before: account,
            after: updatedAccount,
          },
        },
      });

      logger.info('Account updated', {
        accountId: account.id,
        userId: req.user?.id,
      });

      res.json({ account: updatedAccount });
    } catch (error) {
      next(error);
    }
  }
);

// Set cease-and-desist flag
router.post(
  '/:id/cease-and-desist',
  authenticate,
  canAccessAccount,
  auditLog,
  [
    body('reason').optional().isString(),
  ],
  async (req: AuthRequest, res, next) => {
    try {
      const { id } = req.params;
      const { reason } = req.body;

      const account = await prisma.account.findUnique({
        where: { id },
      });

      if (!account) {
        throw new CustomError('Account not found', 404);
      }

      const updatedAccount = await prisma.account.update({
        where: { id },
        data: {
          isCeaseAndDesist: true,
          ceaseAndDesistDate: new Date(),
          status: 'CEASE_AND_DESIST',
        },
      });

      // Log activity
      await prisma.activityLog.create({
        data: {
          accountId: account.id,
          userId: req.user!.id,
          action: 'CEASE_AND_DESIST_SET',
          entityType: 'Account',
          entityId: account.id,
          changes: { reason },
        },
      });

      logger.warn('Cease and desist set', {
        accountId: account.id,
        userId: req.user?.id,
      });

      res.json({ account: updatedAccount });
    } catch (error) {
      next(error);
    }
  }
);

// Create dispute
router.post(
  '/:id/disputes',
  authenticate,
  canAccessAccount,
  auditLog,
  [
    body('type').isIn([
      'IDENTITY_THEFT',
      'NOT_MY_DEBT',
      'ALREADY_PAID',
      'INCORRECT_AMOUNT',
      'STATUTE_OF_LIMITATIONS',
      'OTHER',
    ]),
    body('reason').trim().notEmpty(),
  ],
  async (req: AuthRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { id } = req.params;
      const { type, reason } = req.body;

      const account = await prisma.account.findUnique({
        where: { id },
      });

      if (!account) {
        throw new CustomError('Account not found', 404);
      }

      // Create dispute
      const dispute = await prisma.dispute.create({
        data: {
          accountId: id,
          type,
          reason,
          receivedDate: new Date(),
        },
      });

      // Update account
      const updatedAccount = await prisma.account.update({
        where: { id },
        data: {
          isDisputed: true,
          disputeDate: new Date(),
          disputeReason: reason,
          status: 'DISPUTED',
        },
      });

      // Log activity
      await prisma.activityLog.create({
        data: {
          accountId: account.id,
          userId: req.user!.id,
          action: 'DISPUTE_CREATED',
          entityType: 'Dispute',
          entityId: dispute.id,
          changes: { dispute },
        },
      });

      logger.info('Dispute created', {
        accountId: account.id,
        disputeId: dispute.id,
        userId: req.user?.id,
      });

      res.status(201).json({ dispute, account: updatedAccount });
    } catch (error) {
      next(error);
    }
  }
);

export default router;

