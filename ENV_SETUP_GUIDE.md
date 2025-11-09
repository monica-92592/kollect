# Environment Variables Configuration Guide

## Step-by-Step Plan for Configuring `backend/.env`

### Overview
This guide will help you configure all required environment variables for the Kollect debt collections management system. The configuration is divided into **Required** and **Optional** sections.

---

## Step 1: Database Configuration (REQUIRED)

### Option A: Using Supabase (Recommended for Quick Setup)
If you're using Supabase, you already have the credentials. You need to get the **connection string** from Supabase.

1. Go to your Supabase project dashboard: https://supabase.com/dashboard
2. Navigate to **Settings** → **Database**
3. Find the **Connection string** section
4. Copy the **URI** connection string (it looks like: `postgresql://postgres:[YOUR-PASSWORD]@db.[PROJECT-REF].supabase.co:5432/postgres`)
5. Replace `[YOUR-PASSWORD]` with your actual database password

**In your `.env` file:**
```env
DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@db.voyflreizdaelhylazvo.supabase.co:5432/postgres?schema=public"
```

### Option B: Using Local PostgreSQL
If you're running PostgreSQL locally:

1. Ensure PostgreSQL is installed and running
2. Create a database:
   ```bash
   createdb kollect
   ```
3. Get your PostgreSQL credentials:
   - Username: Usually `postgres` or your system username
   - Password: Your PostgreSQL password
   - Host: `localhost`
   - Port: `5432` (default)

**In your `.env` file:**
```env
DATABASE_URL="postgresql://username:password@localhost:5432/kollect?schema=public"
```

**✅ Verification:**
```bash
cd backend
npm run db:generate
npm run db:migrate
```

---

## Step 2: JWT Security Configuration (REQUIRED)

### Generate a Strong JWT Secret

**Option 1: Using OpenSSL (Recommended)**
```bash
openssl rand -base64 32
```

**Option 2: Using Node.js**
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

**Option 3: Online Generator**
- Use a secure random string generator (at least 32 characters)

**In your `.env` file:**
```env
JWT_SECRET="your-generated-secret-key-here-minimum-32-characters"
JWT_EXPIRES_IN="7d"
```

**⚠️ Security Notes:**
- Never commit this to version control
- Use different secrets for development and production
- Make it at least 32 characters long
- Use a mix of letters, numbers, and special characters

---

## Step 3: Server Configuration (REQUIRED)

### Basic Server Settings

**In your `.env` file:**
```env
PORT=3001
NODE_ENV=development  # Use "production" for production
FRONTEND_URL=http://localhost:3000  # Your frontend URL
```

**Configuration Details:**
- `PORT`: Backend API port (default: 3001)
- `NODE_ENV`: Environment mode (`development`, `production`, `test`)
- `FRONTEND_URL`: Frontend application URL for CORS (update for production)

**For Production:**
```env
PORT=3001
NODE_ENV=production
FRONTEND_URL=https://yourdomain.com
```

---

## Step 4: Supabase Configuration (Already Added ✅)

You've already configured:
```env
SUPABASE_URL=https://voyflreizdaelhylazvo.supabase.co
SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

**✅ Status:** Already configured

**Optional:** If you need the service role key for admin operations:
1. Go to Supabase Dashboard → Settings → API
2. Copy the `service_role` key (keep this secret!)
3. Add to `.env`:
```env
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key-here
```

---

## Step 5: Compliance Settings (REQUIRED)

**In your `.env` file:**
```env
CALL_START_HOUR=8      # Earliest hour for calls (24-hour format)
CALL_END_HOUR=21       # Latest hour for calls (24-hour format)
CALL_TIMEZONE="America/New_York"  # Timezone for call restrictions
```

**Configuration Details:**
- `CALL_START_HOUR`: Default is 8 AM (8)
- `CALL_END_HOUR`: Default is 9 PM (21)
- `CALL_TIMEZONE`: IANA timezone string (e.g., "America/New_York", "America/Los_Angeles")

**Adjust based on your business needs and local regulations.**

---

## Step 6: File Upload Configuration (REQUIRED)

**In your `.env` file:**
```env
MAX_FILE_SIZE=10485760  # 10MB in bytes
UPLOAD_DIR="./uploads"   # Directory for file uploads
```

**Create the uploads directory:**
```bash
mkdir -p backend/uploads
```

---

## Step 7: Logging Configuration (OPTIONAL)

**In your `.env` file:**
```env
LOG_LEVEL=info  # Options: error, warn, info, verbose, debug
```

**Create the logs directory:**
```bash
mkdir -p backend/logs
```

**Log Levels:**
- `error`: Only errors
- `warn`: Warnings and errors
- `info`: Info, warnings, and errors (recommended)
- `verbose`: More detailed logging
- `debug`: Very detailed logging (development only)

---

## Step 8: Admin User Configuration (OPTIONAL - for seed script)

**In your `.env` file:**
```env
ADMIN_EMAIL=admin@kollect.com
ADMIN_PASSWORD=Admin123!
```

**⚠️ Important:**
- Change the default password after first login
- Use strong passwords in production
- These are only used by the seed script

---

## Step 9: Email Service Configuration (OPTIONAL - for future)

When you're ready to integrate email sending:

**Option A: SMTP (Generic)**
```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-app-password
```

**Option B: SendGrid**
```env
SENDGRID_API_KEY=your-sendgrid-api-key
SENDGRID_FROM_EMAIL=noreply@yourdomain.com
```

**Option C: AWS SES**
```env
AWS_SES_REGION=us-east-1
AWS_ACCESS_KEY_ID=your-access-key
AWS_SECRET_ACCESS_KEY=your-secret-key
```

---

## Step 10: SMS Service Configuration (OPTIONAL - for future)

When you're ready to integrate SMS:

**Option A: Twilio**
```env
TWILIO_ACCOUNT_SID=your-account-sid
TWILIO_AUTH_TOKEN=your-auth-token
TWILIO_PHONE_NUMBER=+1234567890
```

**Option B: AWS SNS**
```env
AWS_SNS_REGION=us-east-1
AWS_ACCESS_KEY_ID=your-access-key
AWS_SECRET_ACCESS_KEY=your-secret-key
```

---

## Step 11: Payment Processing Configuration (OPTIONAL - for future)

When you're ready to integrate payment processing:

**Option A: Stripe**
```env
STRIPE_SECRET_KEY=sk_test_your-secret-key
STRIPE_PUBLISHABLE_KEY=pk_test_your-publishable-key
STRIPE_WEBHOOK_SECRET=whsec_your-webhook-secret
```

**Option B: PayPal**
```env
PAYPAL_CLIENT_ID=your-client-id
PAYPAL_CLIENT_SECRET=your-client-secret
PAYPAL_MODE=sandbox  # or 'live' for production
```

---

## Step 12: Validation and Testing

### 1. Check Environment Variables are Loaded

Create a test script or check in your application startup:

```bash
cd backend
node -e "require('dotenv').config(); console.log('DATABASE_URL:', process.env.DATABASE_URL ? '✅ Set' : '❌ Missing'); console.log('JWT_SECRET:', process.env.JWT_SECRET ? '✅ Set' : '❌ Missing');"
```

### 2. Test Database Connection

```bash
cd backend
npm run db:generate
npm run db:migrate
```

### 3. Test Server Startup

```bash
cd backend
npm run dev
```

You should see:
```
Server running on port 3001
Environment: development
```

### 4. Test API Health Endpoint

```bash
curl http://localhost:3001/health
```

Expected response:
```json
{"status":"ok","timestamp":"2024-..."}
```

---

## Complete `.env` Template

Here's a complete template with all variables:

```env
# ============================================
# DATABASE CONFIGURATION (REQUIRED)
# ============================================
DATABASE_URL="postgresql://user:password@localhost:5432/kollect?schema=public"

# ============================================
# JWT SECURITY (REQUIRED)
# ============================================
JWT_SECRET="your-super-secret-jwt-key-change-in-production"
JWT_EXPIRES_IN="7d"

# ============================================
# SERVER CONFIGURATION (REQUIRED)
# ============================================
PORT=3001
NODE_ENV=development
FRONTEND_URL=http://localhost:3000

# ============================================
# SUPABASE (REQUIRED if using Supabase)
# ============================================
SUPABASE_URL=https://voyflreizdaelhylazvo.supabase.co
SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZveWZscmVpemRhZWxoeWxhenZvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjI2OTYwOTksImV4cCI6MjA3ODI3MjA5OX0.o9AG8EelumjPTXbItuEpXIDtYbZX4oAXHvHwY6atLWM

# ============================================
# COMPLIANCE SETTINGS (REQUIRED)
# ============================================
CALL_START_HOUR=8
CALL_END_HOUR=21
CALL_TIMEZONE="America/New_York"

# ============================================
# FILE UPLOAD (REQUIRED)
# ============================================
MAX_FILE_SIZE=10485760
UPLOAD_DIR="./uploads"

# ============================================
# LOGGING (OPTIONAL)
# ============================================
LOG_LEVEL=info

# ============================================
# ADMIN USER (OPTIONAL - for seed script)
# ============================================
ADMIN_EMAIL=admin@kollect.com
ADMIN_PASSWORD=Admin123!

# ============================================
# EMAIL SERVICE (OPTIONAL - for future)
# ============================================
SMTP_HOST=""
SMTP_PORT=587
SMTP_USER=""
SMTP_PASS=""

# ============================================
# SMS SERVICE (OPTIONAL - for future)
# ============================================
TWILIO_ACCOUNT_SID=""
TWILIO_AUTH_TOKEN=""
TWILIO_PHONE_NUMBER=""

# ============================================
# PAYMENT PROCESSING (OPTIONAL - for future)
# ============================================
STRIPE_SECRET_KEY=""
STRIPE_PUBLISHABLE_KEY=""
```

---

## Security Best Practices

### ✅ DO:
- Keep `.env` in `.gitignore` (already done)
- Use strong, unique secrets for production
- Rotate secrets periodically
- Use different values for development and production
- Never commit `.env` to version control
- Use environment variable management tools in production (AWS Secrets Manager, Azure Key Vault, etc.)

### ❌ DON'T:
- Commit `.env` files to git
- Share secrets in chat/email
- Use the same secrets across environments
- Use weak passwords or predictable secrets
- Hardcode secrets in source code

---

## Quick Start Checklist

- [ ] Step 1: Configure `DATABASE_URL` (Supabase or local PostgreSQL)
- [ ] Step 2: Generate and set `JWT_SECRET`
- [ ] Step 3: Set `PORT`, `NODE_ENV`, and `FRONTEND_URL`
- [ ] Step 4: Verify Supabase credentials (already done ✅)
- [ ] Step 5: Configure compliance settings
- [ ] Step 6: Set file upload configuration
- [ ] Step 7: (Optional) Configure logging
- [ ] Step 8: (Optional) Set admin user credentials
- [ ] Step 9-11: (Optional) Configure email/SMS/payments when ready
- [ ] Step 12: Validate configuration and test

---

## Troubleshooting

### Database Connection Issues
- Verify PostgreSQL is running
- Check database credentials
- Ensure database exists
- Verify network connectivity

### JWT Errors
- Ensure `JWT_SECRET` is set and not empty
- Check secret length (minimum 32 characters)
- Verify secret is the same across restarts

### CORS Issues
- Verify `FRONTEND_URL` matches your frontend URL
- Check for trailing slashes
- Ensure protocol matches (http vs https)

---

## Next Steps

After configuring environment variables:

1. **Run database migrations:**
   ```bash
   cd backend
   npm run db:migrate
   ```

2. **Seed initial admin user:**
   ```bash
   npm run seed
   ```

3. **Start the development server:**
   ```bash
   npm run dev
   ```

4. **Test the API:**
   ```bash
   curl http://localhost:3001/health
   ```

---

## Need Help?

If you encounter issues:
1. Check the logs in `backend/logs/`
2. Verify all required variables are set
3. Test database connection separately
4. Review error messages for specific variable names

