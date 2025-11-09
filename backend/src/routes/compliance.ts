import express from 'express';
import { PrismaClient } from '@prisma/client';
import { body, validationResult } from 'express-validator';
import { CustomError } from '../middleware/errorHandler';
import { authenticate, requireRole, AuthRequest } from '../middleware/auth';
import { auditLog } from '../middleware/auditLog';
import { logger } from '../utils/logger';

const router = express.Router();
const prisma = new PrismaClient();

// Get DNC list
router.get(
  '/dnc',
  authenticate,
  requireRole('ADMIN', 'MANAGER', 'AGENT'),
  async (req: AuthRequest, res, next) => {
    try {
      const { phone, email, limit = 100 } = req.query;

      const where: any = {};
      if (phone) {
        where.phone = { contains: phone as string, mode: 'insensitive' };
      }
      if (email) {
        where.email = { contains: email as string, mode: 'insensitive' };
      }

      const dncList = await prisma.doNotContact.findMany({
        where,
        take: Number(limit),
        orderBy: { createdAt: 'desc' },
      });

      res.json({ dncList });
    } catch (error) {
      next(error);
    }
  }
);

// Add to DNC list
router.post(
  '/dnc',
  authenticate,
  requireRole('ADMIN', 'MANAGER', 'AGENT'),
  auditLog,
  [
    body('phone').optional().isString(),
    body('email').optional().isEmail(),
    body('reason').trim().notEmpty(),
    body('source').optional().isString(),
    body('notes').optional().isString(),
  ],
  async (req: AuthRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { phone, email, reason, source, notes } = req.body;

      if (!phone && !email) {
        throw new CustomError('Phone or email is required', 400);
      }

      const dnc = await prisma.doNotContact.upsert({
        where: phone ? { phone } : { email: email! },
        create: {
          phone: phone || '',
          email: email || null,
          reason,
          source: source || 'manual',
          notes,
        },
        update: {
          reason,
          notes,
        },
      });

      logger.warn('Added to DNC list', {
        phone,
        email,
        reason,
        userId: req.user?.id,
      });

      res.status(201).json({ dnc });
    } catch (error) {
      next(error);
    }
  }
);

// Remove from DNC list
router.delete(
  '/dnc/:id',
  authenticate,
  requireRole('ADMIN', 'MANAGER'),
  auditLog,
  async (req: AuthRequest, res, next) => {
    try {
      const { id } = req.params;

      const dnc = await prisma.doNotContact.findUnique({
        where: { id },
      });

      if (!dnc) {
        throw new CustomError('DNC entry not found', 404);
      }

      await prisma.doNotContact.delete({
        where: { id },
      });

      logger.info('Removed from DNC list', {
        id,
        userId: req.user?.id,
      });

      res.json({ message: 'Removed from DNC list' });
    } catch (error) {
      next(error);
    }
  }
);

// Get disputes
router.get(
  '/disputes',
  authenticate,
  async (req: AuthRequest, res, next) => {
    try {
      const { status, accountId, limit = 50 } = req.query;

      const where: any = {};

      // Role-based filtering
      if (req.user?.role === 'AGENT') {
        // Agents can only see disputes for their assigned accounts
        const accounts = await prisma.account.findMany({
          where: { assignedAgentId: req.user.id },
          select: { id: true },
        });
        where.accountId = { in: accounts.map((a) => a.id) };
      } else if (accountId) {
        where.accountId = accountId as string;
      }

      if (status) {
        where.status = status;
      }

      const disputes = await prisma.dispute.findMany({
        where,
        take: Number(limit),
        orderBy: { createdAt: 'desc' },
        include: {
          account: {
            select: {
              id: true,
              accountNumber: true,
              debtorFirstName: true,
              debtorLastName: true,
            },
          },
        },
      });

      res.json({ disputes });
    } catch (error) {
      next(error);
    }
  }
);

// Update dispute status
router.put(
  '/disputes/:id',
  authenticate,
  requireRole('ADMIN', 'MANAGER'),
  auditLog,
  [
    body('status').isIn(['OPEN', 'INVESTIGATING', 'RESOLVED', 'CLOSED']),
    body('resolution').optional().isString(),
  ],
  async (req: AuthRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { id } = req.params;
      const { status, resolution, responseDate } = req.body;

      const dispute = await prisma.dispute.findUnique({
        where: { id },
      });

      if (!dispute) {
        throw new CustomError('Dispute not found', 404);
      }

      const updateData: any = { status };
      if (resolution) {
        updateData.resolution = resolution;
      }
      if (responseDate) {
        updateData.responseDate = new Date(responseDate);
      } else if (status === 'RESOLVED' || status === 'CLOSED') {
        updateData.responseDate = new Date();
      }

      const updatedDispute = await prisma.dispute.update({
        where: { id },
        data: updateData,
        include: {
          account: {
            select: {
              id: true,
              accountNumber: true,
            },
          },
        },
      });

      // Update account dispute status
      if (status === 'RESOLVED' || status === 'CLOSED') {
        await prisma.account.update({
          where: { id: dispute.accountId },
          data: {
            isDisputed: false,
            status: 'ACTIVE',
          },
        });
      }

      // Log activity
      await prisma.activityLog.create({
        data: {
          accountId: dispute.accountId,
          userId: req.user!.id,
          action: 'DISPUTE_UPDATED',
          entityType: 'Dispute',
          entityId: dispute.id,
          changes: {
            before: { status: dispute.status },
            after: { status },
          },
        },
      });

      logger.info('Dispute updated', {
        disputeId: dispute.id,
        status,
        userId: req.user?.id,
      });

      res.json({ dispute: updatedDispute });
    } catch (error) {
      next(error);
    }
  }
);

// Create validation letter
router.post(
  '/validation-letters',
  authenticate,
  requireRole('ADMIN', 'MANAGER', 'AGENT'),
  auditLog,
  [
    body('accountId').isString().notEmpty(),
    body('method').isIn(['MAIL', 'EMAIL']),
    body('content').optional().isString(),
  ],
  async (req: AuthRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { accountId, method, trackingNumber, content } = req.body;

      const account = await prisma.account.findUnique({
        where: { id: accountId },
      });

      if (!account) {
        throw new CustomError('Account not found', 404);
      }

      // Check access
      if (req.user?.role === 'AGENT' && account.assignedAgentId !== req.user.id) {
        throw new CustomError('Access denied', 403);
      }

      const validationLetter = await prisma.validationLetter.create({
        data: {
          accountId,
          sentDate: new Date(),
          method,
          trackingNumber,
          content,
        },
      });

      // Update dispute if exists
      const dispute = await prisma.dispute.findFirst({
        where: {
          accountId,
          status: { in: ['OPEN', 'INVESTIGATING'] },
        },
      });

      if (dispute) {
        await prisma.dispute.update({
          where: { id: dispute.id },
          data: {
            validationLetterSent: true,
            validationLetterDate: new Date(),
          },
        });
      }

      // Log activity
      await prisma.activityLog.create({
        data: {
          accountId,
          userId: req.user!.id,
          action: 'VALIDATION_LETTER_SENT',
          entityType: 'ValidationLetter',
          entityId: validationLetter.id,
          changes: { validationLetter },
        },
      });

      logger.info('Validation letter sent', {
        accountId,
        letterId: validationLetter.id,
        userId: req.user?.id,
      });

      res.status(201).json({ validationLetter });
    } catch (error) {
      next(error);
    }
  }
);

// Get validation letters
router.get(
  '/validation-letters',
  authenticate,
  async (req: AuthRequest, res, next) => {
    try {
      const { accountId, limit = 50 } = req.query;

      const where: any = {};
      if (accountId) {
        where.accountId = accountId as string;
      }

      // Role-based filtering
      if (req.user?.role === 'AGENT') {
        const accounts = await prisma.account.findMany({
          where: { assignedAgentId: req.user.id },
          select: { id: true },
        });
        where.accountId = { in: accounts.map((a) => a.id) };
      }

      const validationLetters = await prisma.validationLetter.findMany({
        where,
        take: Number(limit),
        orderBy: { sentDate: 'desc' },
        include: {
          account: {
            select: {
              id: true,
              accountNumber: true,
              debtorFirstName: true,
              debtorLastName: true,
            },
          },
        },
      });

      res.json({ validationLetters });
    } catch (error) {
      next(error);
    }
  }
);

export default router;

