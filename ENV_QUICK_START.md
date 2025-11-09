# Environment Variables Quick Start Checklist

## ✅ Quick Configuration Checklist

### Step 1: Database (REQUIRED)
- [ ] **Option A: Supabase**
  - [ ] Get connection string from Supabase Dashboard → Settings → Database
  - [ ] Update `DATABASE_URL` in `.env` with your password
  - [ ] Format: `postgresql://postgres:[PASSWORD]@db.[PROJECT].supabase.co:5432/postgres`

- [ ] **Option B: Local PostgreSQL**
  - [ ] Create database: `createdb kollect`
  - [ ] Update `DATABASE_URL` with your credentials
  - [ ] Format: `postgresql://username:password@localhost:5432/kollect?schema=public`

### Step 2: JWT Secret (REQUIRED)
- [ ] Generate secret: `openssl rand -base64 32`
- [ ] Set `JWT_SECRET` in `.env` (minimum 32 characters)
- [ ] Set `JWT_EXPIRES_IN` (default: "7d")

### Step 3: Server Settings (REQUIRED)
- [ ] Set `PORT=3001`
- [ ] Set `NODE_ENV=development` (or "production")
- [ ] Set `FRONTEND_URL=http://localhost:3000`

### Step 4: Supabase (Already Done ✅)
- [x] `SUPABASE_URL` is set
- [x] `SUPABASE_ANON_KEY` is set

### Step 5: Compliance (REQUIRED)
- [ ] Set `CALL_START_HOUR=8`
- [ ] Set `CALL_END_HOUR=21`
- [ ] Set `CALL_TIMEZONE="America/New_York"`

### Step 6: File Upload (REQUIRED)
- [ ] Set `MAX_FILE_SIZE=10485760` (10MB)
- [ ] Set `UPLOAD_DIR="./uploads"`
- [ ] Create directory: `mkdir -p backend/uploads`

### Step 7: Logging (OPTIONAL)
- [ ] Set `LOG_LEVEL=info`
- [ ] Create directory: `mkdir -p backend/logs`

### Step 8: Admin User (OPTIONAL - for seed)
- [ ] Set `ADMIN_EMAIL=admin@kollect.com`
- [ ] Set `ADMIN_PASSWORD=Admin123!`

---

## 🚀 Quick Commands

### Validate Environment Variables
```bash
cd backend
npm run validate-env
```

### Test Database Connection
```bash
cd backend
npm run db:generate
npm run db:migrate
```

### Create Required Directories
```bash
mkdir -p backend/uploads backend/logs
```

### Generate JWT Secret
```bash
openssl rand -base64 32
```

---

## 📋 Minimum Required Variables

For the application to run, you MUST configure:

1. ✅ `DATABASE_URL` - Database connection string
2. ✅ `JWT_SECRET` - JWT signing secret (min 32 chars)
3. ✅ `PORT` - Server port (default: 3001)
4. ✅ `NODE_ENV` - Environment mode
5. ✅ `FRONTEND_URL` - Frontend URL for CORS

All other variables have defaults or are optional.

---

## 🔍 Validation

After configuring, run:
```bash
cd backend
npm run validate-env
```

This will check:
- ✅ All required variables are set
- ✅ Variable formats are correct
- ✅ Required directories exist
- ⚠️ Optional variables (warnings only)

---

## 📖 Full Documentation

See `ENV_SETUP_GUIDE.md` for detailed instructions and explanations.

