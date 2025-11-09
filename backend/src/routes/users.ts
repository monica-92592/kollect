import express from 'express';
import { PrismaClient } from '@prisma/client';
import { body, query, validationResult } from 'express-validator';
import { CustomError } from '../middleware/errorHandler';
import { authenticate, requireRole, AuthRequest } from '../middleware/auth';
import { auditLog } from '../middleware/auditLog';

const router = express.Router();
const prisma = new PrismaClient();

// Get all users
router.get(
  '/',
  authenticate,
  requireRole('ADMIN', 'MANAGER'),
  async (req: AuthRequest, res, next) => {
    try {
      const { role, isActive, limit = 100 } = req.query;

      const where: any = {};
      if (role) {
        where.role = role;
      }
      if (isActive !== undefined) {
        where.isActive = isActive === 'true';
      }

      const users = await prisma.user.findMany({
        where,
        take: Number(limit),
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          role: true,
          isActive: true,
          lastLoginAt: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      });

      res.json({ users });
    } catch (error) {
      next(error);
    }
  }
);

// Get user by ID
router.get(
  '/:id',
  authenticate,
  requireRole('ADMIN', 'MANAGER'),
  async (req: AuthRequest, res, next) => {
    try {
      const { id } = req.params;

      const user = await prisma.user.findUnique({
        where: { id },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          role: true,
          isActive: true,
          lastLoginAt: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      if (!user) {
        throw new CustomError('User not found', 404);
      }

      res.json({ user });
    } catch (error) {
      next(error);
    }
  }
);

// Update user
router.put(
  '/:id',
  authenticate,
  requireRole('ADMIN', 'MANAGER'),
  auditLog,
  [
    body('firstName').optional().trim().notEmpty(),
    body('lastName').optional().trim().notEmpty(),
    body('role').optional().isIn(['ADMIN', 'MANAGER', 'AGENT', 'VIEWER']),
    body('isActive').optional().isBoolean(),
  ],
  async (req: AuthRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { id } = req.params;
      const { firstName, lastName, role, isActive } = req.body;

      const user = await prisma.user.findUnique({
        where: { id },
      });

      if (!user) {
        throw new CustomError('User not found', 404);
      }

      // Prevent changing own role or status
      if (id === req.user?.id) {
        if (role !== undefined && role !== user.role) {
          throw new CustomError('Cannot change your own role', 400);
        }
        if (isActive !== undefined && isActive !== user.isActive) {
          throw new CustomError('Cannot change your own active status', 400);
        }
      }

      const updateData: any = {};
      if (firstName !== undefined) updateData.firstName = firstName;
      if (lastName !== undefined) updateData.lastName = lastName;
      if (role !== undefined) updateData.role = role;
      if (isActive !== undefined) updateData.isActive = isActive;

      const updatedUser = await prisma.user.update({
        where: { id },
        data: updateData,
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          role: true,
          isActive: true,
          lastLoginAt: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      res.json({ user: updatedUser });
    } catch (error) {
      next(error);
    }
  }
);

// Deactivate user
router.post(
  '/:id/deactivate',
  authenticate,
  requireRole('ADMIN', 'MANAGER'),
  auditLog,
  async (req: AuthRequest, res, next) => {
    try {
      const { id } = req.params;

      if (id === req.user?.id) {
        throw new CustomError('Cannot deactivate yourself', 400);
      }

      const user = await prisma.user.findUnique({
        where: { id },
      });

      if (!user) {
        throw new CustomError('User not found', 404);
      }

      const updatedUser = await prisma.user.update({
        where: { id },
        data: { isActive: false },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          role: true,
          isActive: true,
        },
      });

      res.json({ user: updatedUser });
    } catch (error) {
      next(error);
    }
  }
);

export default router;

