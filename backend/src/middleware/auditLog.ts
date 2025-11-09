import { Request, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';
import { AuthRequest } from './auth';

const prisma = new PrismaClient();

export const auditLog = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const originalSend = res.send;

  res.send = function (body) {
    // Log after response is sent
    setImmediate(async () => {
      try {
        if (req.user) {
          await prisma.auditLog.create({
            data: {
              userId: req.user.id,
              action: `${req.method} ${req.path}`,
              resource: req.path.split('/')[2] || 'unknown',
              resourceId: req.params.id || null,
              details: {
                query: req.query,
                body: sanitizeBody(req.body),
              },
              ipAddress: req.ip,
              userAgent: req.get('user-agent') || null,
              severity: res.statusCode >= 400 ? 'ERROR' : 'INFO',
            },
          });
        }
      } catch (error) {
        // Don't fail request if audit logging fails
        console.error('Audit log error:', error);
      }
    });

    return originalSend.call(this, body);
  };

  next();
};

// Remove sensitive data from audit logs
function sanitizeBody(body: any): any {
  if (!body || typeof body !== 'object') {
    return body;
  }

  const sensitiveFields = ['password', 'passwordHash', 'ssn', 'cardNumber', 'cvv'];
  const sanitized = { ...body };

  for (const field of sensitiveFields) {
    if (sanitized[field]) {
      sanitized[field] = '[REDACTED]';
    }
  }

  return sanitized;
}

