# Kollect - Debt Collections Management System

A professional debt collections management application built for collections agencies and financial institutions. This system helps manage debt recovery workflows while maintaining strict compliance with debt collection regulations (FDCPA, TCPA, and other relevant laws).

## Features

### Core Functionality

- **Debtor Account Management**: Track and manage debtor accounts with payment history, contact information, and account status
- **Communication Tools**: Log calls, send emails and SMS with compliance tracking and required disclosures
- **Payment Processing**: Create payment plans, process one-time and recurring payments, track payment methods
- **Compliance Features**: Automatic cease-and-desist handling, time-of-day call restrictions, dispute management, validation letters
- **Reporting & Analytics**: Collection performance metrics, agent productivity reports, aging reports, compliance audit logs

### Security & Compliance

- Role-based access control (RBAC) with four user roles: Admin, Manager, Agent, Viewer
- Comprehensive audit logging for all system activities
- Automatic compliance checks before communications
- Do-not-contact (DNC) list management
- Required disclosure tracking for all communications

## Tech Stack

### Backend
- **Node.js** with **Express** and **TypeScript**
- **PostgreSQL** database with **Prisma** ORM
- **JWT** authentication
- **Winston** logging
- **Helmet** and rate limiting for security

### Frontend
- **React** with **TypeScript**
- **Vite** for build tooling
- **React Router** for routing
- **TanStack Query** for data fetching
- **Tailwind CSS** for styling
- **Lucide React** for icons

## Getting Started

### Prerequisites

- Node.js 18+ and npm
- PostgreSQL 14+
- Git

### Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd kollect
   ```

2. **Install dependencies**
   ```bash
   npm run install:all
   ```

3. **Set up the database**
   
   Create a PostgreSQL database:
   ```bash
   createdb kollect
   ```

   Copy the environment example file:
   ```bash
   cp backend/.env.example backend/.env
   ```

   Update `backend/.env` with your database credentials:
   ```env
   DATABASE_URL="postgresql://user:password@localhost:5432/kollect?schema=public"
   JWT_SECRET="your-super-secret-jwt-key-change-in-production"
   ```

4. **Run database migrations**
   ```bash
   cd backend
   npm run db:generate
   npm run db:migrate
   ```

5. **Create logs directory**
   ```bash
   mkdir -p backend/logs
   ```

6. **Start the development servers**

   From the root directory:
   ```bash
   npm run dev
   ```

   Or start them separately:
   ```bash
   # Terminal 1 - Backend
   cd backend
   npm run dev

   # Terminal 2 - Frontend
   cd frontend
   npm run dev
   ```

7. **Access the application**
   - Frontend: http://localhost:3000
   - Backend API: http://localhost:3001

### Creating the First Admin User

Run the seed script to create the initial admin user:

```bash
cd backend
npm run seed
```

This will create an admin user with:
- Email: `admin@kollect.com` (or set `ADMIN_EMAIL` env variable)
- Password: `Admin123!` (or set `ADMIN_PASSWORD` env variable)

⚠️ **Important**: Change the default password after first login!

Alternatively, you can create a user manually via Prisma Studio:

```bash
cd backend
npm run db:studio
```

## Project Structure

```
kollect/
├── backend/
│   ├── src/
│   │   ├── routes/          # API route handlers
│   │   ├── middleware/      # Auth, error handling, audit logging
│   │   ├── utils/           # Utility functions (compliance, logger)
│   │   └── index.ts         # Express app entry point
│   ├── prisma/
│   │   └── schema.prisma    # Database schema
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── components/      # React components
│   │   ├── pages/           # Page components
│   │   ├── hooks/           # Custom React hooks
│   │   ├── lib/             # API client and utilities
│   │   └── App.tsx          # Main app component
│   └── package.json
└── package.json             # Root workspace config
```

## API Endpoints

### Authentication
- `POST /api/auth/login` - User login
- `POST /api/auth/register` - Register new user (admin only)
- `GET /api/auth/me` - Get current user
- `POST /api/auth/change-password` - Change password

### Accounts
- `GET /api/accounts` - List accounts with filters
- `GET /api/accounts/:id` - Get account details
- `POST /api/accounts` - Create new account
- `PUT /api/accounts/:id` - Update account
- `POST /api/accounts/:id/cease-and-desist` - Set cease-and-desist flag
- `POST /api/accounts/:id/disputes` - Create dispute

### Communications
- `GET /api/communications/account/:accountId` - Get communications for account
- `POST /api/communications/calls` - Log a call
- `POST /api/communications/emails` - Send email
- `POST /api/communications/sms` - Send SMS

### Payments
- `GET /api/payments/account/:accountId` - Get payments for account
- `POST /api/payments` - Create payment
- `PUT /api/payments/:id/status` - Update payment status
- `POST /api/payments/plans` - Create payment plan
- `GET /api/payments/plans/:id` - Get payment plan

### Compliance
- `GET /api/compliance/dnc` - Get DNC list
- `POST /api/compliance/dnc` - Add to DNC list
- `DELETE /api/compliance/dnc/:id` - Remove from DNC list
- `GET /api/compliance/disputes` - Get disputes
- `PUT /api/compliance/disputes/:id` - Update dispute
- `POST /api/compliance/validation-letters` - Create validation letter

### Reports
- `GET /api/reports/performance` - Collection performance metrics
- `GET /api/reports/agent-productivity` - Agent productivity report
- `GET /api/reports/aging` - Aging report
- `GET /api/reports/compliance-audit` - Compliance audit log
- `GET /api/reports/payment-forecast` - Payment forecasting

## User Roles

- **ADMIN**: Full system access, can manage users and all accounts
- **MANAGER**: Can view all accounts, manage agents, access reports
- **AGENT**: Can only access assigned accounts, log communications, process payments
- **VIEWER**: Read-only access to assigned accounts

## Compliance Features

### Automatic Compliance Checks

The system automatically checks compliance before allowing communications:

- **Cease-and-Desist**: Blocks all communications if account has cease-and-desist flag
- **Do-Not-Contact List**: Checks phone/email against DNC list
- **Calling Hours**: Enforces time-of-day restrictions (default: 8 AM - 9 PM)
- **Required Disclosures**: Automatically includes required disclosures in communications

### Compliance Tracking

- All communications are logged with timestamps and disclosures
- Disputes are tracked with status and resolution
- Validation letters are tracked with sent/received dates
- Comprehensive audit logs for all system activities

## Development

### Database Migrations

```bash
cd backend
npm run db:migrate      # Create and apply migration
npm run db:generate     # Generate Prisma client
npm run db:studio       # Open Prisma Studio
```

### Building for Production

```bash
# Build both frontend and backend
npm run build

# Start production server
cd backend
npm start
```

## Security Considerations

⚠️ **Important**: This is a production-ready foundation, but you should:

1. **Encrypt sensitive data**: SSN and payment information should be encrypted at rest
2. **Use HTTPS**: Always use HTTPS in production
3. **Secure JWT secret**: Use a strong, randomly generated JWT secret
4. **Database security**: Use strong database passwords and restrict access
5. **Rate limiting**: Adjust rate limits based on your needs
6. **Input validation**: All user inputs are validated, but review for your specific needs
7. **Payment processing**: Integrate with a PCI-compliant payment processor (Stripe, etc.)
8. **Email/SMS**: Integrate with compliant email and SMS services

## License

[Your License Here]

## Support

For questions or issues, please [create an issue](link-to-issues) or contact the development team.

