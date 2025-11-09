import express from 'express';
import { PrismaClient } from '@prisma/client';
import { query, validationResult } from 'express-validator';
import { CustomError } from '../middleware/errorHandler';
import { authenticate, requireRole, AuthRequest } from '../middleware/auth';
import { logger } from '../utils/logger';

const router = express.Router();
const prisma = new PrismaClient();

// Collection performance metrics
router.get(
  '/performance',
  authenticate,
  requireRole('ADMIN', 'MANAGER'),
  [
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
    query('agentId').optional().isString(),
  ],
  async (req: AuthRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { startDate, endDate, agentId } = req.query;

      const where: any = {};
      if (startDate) {
        where.createdAt = { gte: new Date(startDate as string) };
      }
      if (endDate) {
        where.createdAt = {
          ...where.createdAt,
          lte: new Date(endDate as string),
        };
      }
      if (agentId) {
        where.assignedAgentId = agentId as string;
      }

      // Total accounts
      const totalAccounts = await prisma.account.count({ where });

      // Accounts by status
      const accountsByStatus = await prisma.account.groupBy({
        by: ['status'],
        where,
        _count: true,
      });

      // Total payments
      const paymentWhere: any = {};
      if (startDate || endDate) {
        paymentWhere.processedDate = {};
        if (startDate) {
          paymentWhere.processedDate.gte = new Date(startDate as string);
        }
        if (endDate) {
          paymentWhere.processedDate.lte = new Date(endDate as string);
        }
      }
      if (agentId) {
        paymentWhere.account = { assignedAgentId: agentId as string };
      }

      const totalPayments = await prisma.payment.aggregate({
        where: {
          ...paymentWhere,
          status: 'COMPLETED',
        },
        _sum: {
          amount: true,
        },
        _count: true,
      });

      // Total balance
      const totalBalance = await prisma.account.aggregate({
        where,
        _sum: {
          currentBalance: true,
        },
      });

      // Collection rate
      const collectionRate =
        totalAccounts > 0
          ? (Number(totalPayments._count) / totalAccounts) * 100
          : 0;

      res.json({
        metrics: {
          totalAccounts,
          accountsByStatus,
          totalPayments: {
            count: totalPayments._count,
            amount: totalPayments._sum.amount || 0,
          },
          totalBalance: totalBalance._sum.currentBalance || 0,
          collectionRate: Math.round(collectionRate * 100) / 100,
        },
        period: {
          startDate: startDate || null,
          endDate: endDate || null,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

// Agent productivity report
router.get(
  '/agent-productivity',
  authenticate,
  requireRole('ADMIN', 'MANAGER'),
  [
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
  ],
  async (req: AuthRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { startDate, endDate } = req.query;

      const dateFilter: any = {};
      if (startDate) {
        dateFilter.gte = new Date(startDate as string);
      }
      if (endDate) {
        dateFilter.lte = new Date(endDate as string);
      }

      // Get all agents
      const agents = await prisma.user.findMany({
        where: {
          role: 'AGENT',
          isActive: true,
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
        },
      });

      const productivity = await Promise.all(
        agents.map(async (agent) => {
          // Accounts assigned
          const accountWhere: any = { assignedAgentId: agent.id };
          if (Object.keys(dateFilter).length > 0) {
            accountWhere.createdAt = dateFilter;
          }

          const accountsAssigned = await prisma.account.count({
            where: accountWhere,
          });

          // Payments processed
          const paymentWhere: any = {
            account: { assignedAgentId: agent.id },
            status: 'COMPLETED',
          };
          if (Object.keys(dateFilter).length > 0) {
            paymentWhere.processedDate = dateFilter;
          }

          const payments = await prisma.payment.aggregate({
            where: paymentWhere,
            _sum: {
              amount: true,
            },
            _count: true,
          });

          // Communications
          const commWhere: any = {
            initiatedBy: agent.id,
          };
          if (Object.keys(dateFilter).length > 0) {
            commWhere.timestamp = dateFilter;
          }

          const communications = await prisma.communication.count({
            where: commWhere,
          });

          return {
            agent,
            accountsAssigned,
            paymentsProcessed: payments._count,
            paymentsAmount: payments._sum.amount || 0,
            communications,
          };
        })
      );

      res.json({
        productivity,
        period: {
          startDate: startDate || null,
          endDate: endDate || null,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

// Aging report
router.get(
  '/aging',
  authenticate,
  requireRole('ADMIN', 'MANAGER'),
  async (req: AuthRequest, res, next) => {
    try {
      const now = new Date();

      const accounts = await prisma.account.findMany({
        where: {
          status: {
            in: ['ACTIVE', 'IN_PAYMENT_PLAN', 'DISPUTED'],
          },
        },
        select: {
          id: true,
          accountNumber: true,
          debtorFirstName: true,
          debtorLastName: true,
          currentBalance: true,
          placementDate: true,
          lastPaymentDate: true,
          assignedAgent: {
            select: {
              firstName: true,
              lastName: true,
            },
          },
        },
      });

      const agingBuckets = {
        '0-30': [] as any[],
        '31-60': [] as any[],
        '61-90': [] as any[],
        '91-120': [] as any[],
        '120+': [] as any[],
      };

      let totalBalance = 0;

      accounts.forEach((account) => {
        const daysSincePlacement = Math.floor(
          (now.getTime() - account.placementDate.getTime()) /
            (1000 * 60 * 60 * 24)
        );

        const balance = Number(account.currentBalance);
        totalBalance += balance;

        const accountData = {
          ...account,
          daysSincePlacement,
          balance,
        };

        if (daysSincePlacement <= 30) {
          agingBuckets['0-30'].push(accountData);
        } else if (daysSincePlacement <= 60) {
          agingBuckets['31-60'].push(accountData);
        } else if (daysSincePlacement <= 90) {
          agingBuckets['61-90'].push(accountData);
        } else if (daysSincePlacement <= 120) {
          agingBuckets['91-120'].push(accountData);
        } else {
          agingBuckets['120+'].push(accountData);
        }
      });

      // Calculate totals by bucket
      const bucketTotals = {
        '0-30': agingBuckets['0-30'].reduce((sum, a) => sum + a.balance, 0),
        '31-60': agingBuckets['31-60'].reduce((sum, a) => sum + a.balance, 0),
        '61-90': agingBuckets['61-90'].reduce((sum, a) => sum + a.balance, 0),
        '91-120': agingBuckets['91-120'].reduce((sum, a) => sum + a.balance, 0),
        '120+': agingBuckets['120+'].reduce((sum, a) => sum + a.balance, 0),
      };

      res.json({
        agingBuckets,
        bucketTotals,
        totalBalance,
        totalAccounts: accounts.length,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Compliance audit log
router.get(
  '/compliance-audit',
  authenticate,
  requireRole('ADMIN', 'MANAGER'),
  [
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
    query('severity').optional().isIn(['INFO', 'WARNING', 'ERROR', 'CRITICAL']),
  ],
  async (req: AuthRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { startDate, endDate, severity } = req.query;

      const where: any = {};
      if (startDate) {
        where.createdAt = { gte: new Date(startDate as string) };
      }
      if (endDate) {
        where.createdAt = {
          ...where.createdAt,
          lte: new Date(endDate as string),
        };
      }
      if (severity) {
        where.severity = severity;
      }

      const auditLogs = await prisma.auditLog.findMany({
        where,
        take: 1000,
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: {
              firstName: true,
              lastName: true,
              email: true,
            },
          },
        },
      });

      res.json({ auditLogs });
    } catch (error) {
      next(error);
    }
  }
);

// Payment forecasting
router.get(
  '/payment-forecast',
  authenticate,
  requireRole('ADMIN', 'MANAGER'),
  [
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
  ],
  async (req: AuthRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { startDate, endDate } = req.query;

      const dateFilter: any = {};
      if (startDate) {
        dateFilter.gte = new Date(startDate as string);
      }
      if (endDate) {
        dateFilter.lte = new Date(endDate as string);
      } else {
        // Default to next 30 days
        const futureDate = new Date();
        futureDate.setDate(futureDate.getDate() + 30);
        dateFilter.lte = futureDate;
      }

      // Get scheduled payments
      const scheduledPayments = await prisma.payment.findMany({
        where: {
          scheduledDate: dateFilter,
          status: {
            in: ['PENDING', 'PROCESSING'],
          },
        },
        include: {
          account: {
            select: {
              accountNumber: true,
              debtorFirstName: true,
              debtorLastName: true,
            },
          },
          paymentPlan: {
            select: {
              name: true,
            },
          },
        },
        orderBy: { scheduledDate: 'asc' },
      });

      // Group by date
      const forecastByDate: Record<string, any> = {};

      scheduledPayments.forEach((payment) => {
        const date = payment.scheduledDate.toISOString().split('T')[0];
        if (!forecastByDate[date]) {
          forecastByDate[date] = {
            date,
            payments: [],
            totalAmount: 0,
            count: 0,
          };
        }
        forecastByDate[date].payments.push(payment);
        forecastByDate[date].totalAmount += Number(payment.amount);
        forecastByDate[date].count += 1;
      });

      const forecast = Object.values(forecastByDate).sort(
        (a: any, b: any) => a.date.localeCompare(b.date)
      );

      const totalForecast = scheduledPayments.reduce(
        (sum, p) => sum + Number(p.amount),
        0
      );

      res.json({
        forecast,
        totalForecast,
        totalPayments: scheduledPayments.length,
        period: {
          startDate: startDate || new Date().toISOString(),
          endDate: endDate || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;

