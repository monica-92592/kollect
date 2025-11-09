import express from 'express';
import { PrismaClient } from '@prisma/client';
import { body, validationResult } from 'express-validator';
import { CustomError } from '../middleware/errorHandler';
import { authenticate, canAccessAccount, AuthRequest } from '../middleware/auth';
import { auditLog } from '../middleware/auditLog';
import { logger } from '../utils/logger';
import {
  validateCommunicationCompliance,
  getRequiredDisclosures,
  isWithinCallingHours,
} from '../utils/compliance';

const router = express.Router();
const prisma = new PrismaClient();

// Get communications for an account
router.get(
  '/account/:accountId',
  authenticate,
  canAccessAccount,
  async (req: AuthRequest, res, next) => {
    try {
      const { accountId } = req.params;
      const { type, limit = 50 } = req.query;

      const where: any = { accountId };
      if (type) {
        where.type = type;
      }

      const communications = await prisma.communication.findMany({
        where,
        take: Number(limit),
        orderBy: { timestamp: 'desc' },
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
            },
          },
        },
      });

      res.json({ communications });
    } catch (error) {
      next(error);
    }
  }
);

// Log a call
router.post(
  '/calls',
  authenticate,
  canAccessAccount,
  auditLog,
  [
    body('accountId').isString().notEmpty(),
    body('direction').isIn(['INBOUND', 'OUTBOUND']),
    body('phoneNumber').trim().notEmpty(),
    body('outcome').optional().isString(),
    body('notes').optional().isString(),
    body('duration').optional().isInt({ min: 0 }),
  ],
  async (req: AuthRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const {
        accountId,
        direction,
        phoneNumber,
        outcome,
        notes,
        duration,
        callTime,
      } = req.body;

      // Validate compliance
      const compliance = await validateCommunicationCompliance(
        accountId,
        'CALL',
        phoneNumber
      );

      if (!compliance.allowed) {
        throw new CustomError(compliance.reason || 'Communication not allowed', 403);
      }

      // Check calling hours for outbound calls
      if (direction === 'OUTBOUND' && !isWithinCallingHours()) {
        throw new CustomError(
          'Current time is outside allowed calling hours (8 AM - 9 PM)',
          403
        );
      }

      const account = await prisma.account.findUnique({
        where: { id: accountId },
      });

      if (!account) {
        throw new CustomError('Account not found', 404);
      }

      const disclosures = getRequiredDisclosures('CALL');

      const communication = await prisma.communication.create({
        data: {
          accountId,
          type: 'CALL',
          direction,
          channel: 'PHONE',
          phoneNumber,
          outcome,
          notes,
          duration,
          disclosures,
          initiatedBy: req.user!.id,
          timestamp: new Date(),
          callTime: callTime ? new Date(callTime) : new Date(),
          timeZone: process.env.CALL_TIMEZONE || 'America/New_York',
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

      // Log activity
      await prisma.activityLog.create({
        data: {
          accountId,
          userId: req.user!.id,
          action: 'CALL_LOGGED',
          entityType: 'Communication',
          entityId: communication.id,
          changes: { communication },
        },
      });

      logger.info('Call logged', {
        accountId,
        communicationId: communication.id,
        userId: req.user?.id,
      });

      res.status(201).json({ communication });
    } catch (error) {
      next(error);
    }
  }
);

// Send email
router.post(
  '/emails',
  authenticate,
  canAccessAccount,
  auditLog,
  [
    body('accountId').isString().notEmpty(),
    body('emailAddress').isEmail(),
    body('subject').trim().notEmpty(),
    body('body').trim().notEmpty(),
  ],
  async (req: AuthRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { accountId, emailAddress, subject, body: emailBody } = req.body;

      // Validate compliance
      const compliance = await validateCommunicationCompliance(
        accountId,
        'EMAIL',
        undefined,
        emailAddress
      );

      if (!compliance.allowed) {
        throw new CustomError(compliance.reason || 'Communication not allowed', 403);
      }

      const account = await prisma.account.findUnique({
        where: { id: accountId },
      });

      if (!account) {
        throw new CustomError('Account not found', 404);
      }

      const disclosures = getRequiredDisclosures('EMAIL');

      const communication = await prisma.communication.create({
        data: {
          accountId,
          type: 'EMAIL',
          direction: 'OUTBOUND',
          channel: 'EMAIL',
          emailAddress,
          subject,
          body: emailBody,
          disclosures,
          initiatedBy: req.user!.id,
          timestamp: new Date(),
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

      // TODO: Actually send email via SMTP service
      // For now, just log it

      // Log activity
      await prisma.activityLog.create({
        data: {
          accountId,
          userId: req.user!.id,
          action: 'EMAIL_SENT',
          entityType: 'Communication',
          entityId: communication.id,
          changes: { communication },
        },
      });

      logger.info('Email sent', {
        accountId,
        communicationId: communication.id,
        userId: req.user?.id,
      });

      res.status(201).json({ communication });
    } catch (error) {
      next(error);
    }
  }
);

// Send SMS
router.post(
  '/sms',
  authenticate,
  canAccessAccount,
  auditLog,
  [
    body('accountId').isString().notEmpty(),
    body('phoneNumber').trim().notEmpty(),
    body('message').trim().notEmpty().isLength({ max: 160 }),
  ],
  async (req: AuthRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { accountId, phoneNumber, message } = req.body;

      // Validate compliance
      const compliance = await validateCommunicationCompliance(
        accountId,
        'SMS',
        phoneNumber
      );

      if (!compliance.allowed) {
        throw new CustomError(compliance.reason || 'Communication not allowed', 403);
      }

      const account = await prisma.account.findUnique({
        where: { id: accountId },
      });

      if (!account) {
        throw new CustomError('Account not found', 404);
      }

      const disclosures = getRequiredDisclosures('SMS');

      // Check for opt-out request
      const optOutRequest = message.toUpperCase().includes('STOP') ||
        message.toUpperCase().includes('UNSUBSCRIBE');

      const communication = await prisma.communication.create({
        data: {
          accountId,
          type: 'SMS',
          direction: 'OUTBOUND',
          channel: 'SMS',
          phoneNumber,
          body: message,
          disclosures,
          optOutRequest,
          initiatedBy: req.user!.id,
          timestamp: new Date(),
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

      // If opt-out requested, add to DNC list
      if (optOutRequest) {
        await prisma.doNotContact.upsert({
          where: { phone: phoneNumber },
          create: {
            phone: phoneNumber,
            reason: 'SMS opt-out request',
            source: accountId,
            notes: 'Opted out via SMS',
          },
          update: {
            reason: 'SMS opt-out request',
            notes: 'Opted out via SMS',
          },
        });

        // Update account
        await prisma.account.update({
          where: { id: accountId },
          data: {
            isCeaseAndDesist: true,
            ceaseAndDesistDate: new Date(),
            status: 'CEASE_AND_DESIST',
          },
        });
      }

      // TODO: Actually send SMS via Twilio or similar service
      // For now, just log it

      // Log activity
      await prisma.activityLog.create({
        data: {
          accountId,
          userId: req.user!.id,
          action: 'SMS_SENT',
          entityType: 'Communication',
          entityId: communication.id,
          changes: { communication, optOutRequest },
        },
      });

      logger.info('SMS sent', {
        accountId,
        communicationId: communication.id,
        userId: req.user?.id,
        optOutRequest,
      });

      res.status(201).json({ communication, optOutRequest });
    } catch (error) {
      next(error);
    }
  }
);

// Get communication by ID
router.get(
  '/:id',
  authenticate,
  async (req: AuthRequest, res, next) => {
    try {
      const { id } = req.params;

      const communication = await prisma.communication.findUnique({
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
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
            },
          },
        },
      });

      if (!communication) {
        throw new CustomError('Communication not found', 404);
      }

      // Check access
      if (req.user?.role === 'AGENT' && communication.account.assignedAgentId !== req.user.id) {
        throw new CustomError('Access denied', 403);
      }

      res.json({ communication });
    } catch (error) {
      next(error);
    }
  }
);

export default router;

