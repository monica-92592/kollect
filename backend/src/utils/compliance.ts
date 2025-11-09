import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Check if account has cease-and-desist flag
 */
export async function checkCeaseAndDesist(accountId: string): Promise<boolean> {
  const account = await prisma.account.findUnique({
    where: { id: accountId },
    select: { isCeaseAndDesist: true },
  });

  return account?.isCeaseAndDesist || false;
}

/**
 * Check if phone number is on DNC list
 */
export async function checkDoNotContact(phone: string, email?: string): Promise<boolean> {
  const dnc = await prisma.doNotContact.findFirst({
    where: {
      OR: [
        { phone },
        ...(email ? [{ email }] : []),
      ],
    },
  });

  return !!dnc;
}

/**
 * Check if current time is within allowed calling hours
 * Default: 8 AM - 9 PM in account's timezone
 */
export function isWithinCallingHours(
  timezone: string = 'America/New_York',
  startHour: number = 8,
  endHour: number = 21
): boolean {
  const now = new Date();
  const localTime = new Date(now.toLocaleString('en-US', { timeZone: timezone }));
  const currentHour = localTime.getHours();

  return currentHour >= startHour && currentHour < endHour;
}

/**
 * Get required disclosures for communication type
 */
export function getRequiredDisclosures(
  type: 'EMAIL' | 'SMS' | 'CALL',
  state?: string
): string[] {
  const baseDisclosures = [
    'This is an attempt to collect a debt and any information obtained will be used for that purpose.',
    'You have the right to dispute this debt within 30 days.',
  ];

  const typeSpecific: Record<string, string[]> = {
    EMAIL: [
      ...baseDisclosures,
      'This communication is from a debt collector.',
    ],
    SMS: [
      ...baseDisclosures,
      'You may opt out of SMS communications at any time by replying STOP.',
    ],
    CALL: [
      ...baseDisclosures,
      'This call may be recorded for quality assurance purposes.',
    ],
  };

  return typeSpecific[type] || baseDisclosures;
}

/**
 * Validate communication compliance before sending
 */
export async function validateCommunicationCompliance(
  accountId: string,
  type: 'EMAIL' | 'SMS' | 'CALL',
  phone?: string,
  email?: string
): Promise<{ allowed: boolean; reason?: string }> {
  // Check cease-and-desist
  const hasCeaseDesist = await checkCeaseAndDesist(accountId);
  if (hasCeaseDesist) {
    return {
      allowed: false,
      reason: 'Account has cease-and-desist request. All communication must stop.',
    };
  }

  // Check DNC list
  if (phone || email) {
    const onDNC = await checkDoNotContact(phone || '', email);
    if (onDNC) {
      return {
        allowed: false,
        reason: 'Contact information is on do-not-contact list.',
      };
    }
  }

  // Check calling hours for calls
  if (type === 'CALL') {
    const withinHours = isWithinCallingHours();
    if (!withinHours) {
      return {
        allowed: false,
        reason: 'Current time is outside allowed calling hours (8 AM - 9 PM).',
      };
    }
  }

  return { allowed: true };
}

/**
 * Calculate account balance with interest and fees
 */
export function calculateBalance(
  originalBalance: number,
  interestRate: number | null,
  fees: number,
  payments: number,
  placementDate: Date
): number {
  let balance = originalBalance;

  // Add fees
  balance += fees;

  // Calculate interest if applicable
  if (interestRate) {
    const daysSincePlacement = Math.floor(
      (Date.now() - placementDate.getTime()) / (1000 * 60 * 60 * 24)
    );
    const interest = (balance * interestRate * daysSincePlacement) / 365;
    balance += interest;
  }

  // Subtract payments
  balance -= payments;

  return Math.max(0, balance); // Balance cannot be negative
}

