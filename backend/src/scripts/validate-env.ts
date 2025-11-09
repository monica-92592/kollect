import dotenv from 'dotenv';
import { existsSync } from 'fs';
import { join } from 'path';

dotenv.config();

interface EnvVar {
  name: string;
  required: boolean;
  description: string;
  validator?: (value: string) => boolean;
  errorMessage?: string;
}

const envVars: EnvVar[] = [
  {
    name: 'DATABASE_URL',
    required: true,
    description: 'PostgreSQL database connection string',
    validator: (value) => value.startsWith('postgresql://'),
    errorMessage: 'Must start with postgresql://',
  },
  {
    name: 'JWT_SECRET',
    required: true,
    description: 'JWT secret key for token signing',
    validator: (value) => value.length >= 32,
    errorMessage: 'Must be at least 32 characters long',
  },
  {
    name: 'JWT_EXPIRES_IN',
    required: false,
    description: 'JWT token expiration time',
  },
  {
    name: 'PORT',
    required: false,
    description: 'Server port (default: 3001)',
  },
  {
    name: 'NODE_ENV',
    required: false,
    description: 'Environment mode (development, production, test)',
    validator: (value) => ['development', 'production', 'test'].includes(value),
    errorMessage: 'Must be development, production, or test',
  },
  {
    name: 'FRONTEND_URL',
    required: false,
    description: 'Frontend URL for CORS',
  },
  {
    name: 'SUPABASE_URL',
    required: false,
    description: 'Supabase project URL',
    validator: (value) => value.startsWith('https://'),
    errorMessage: 'Must be a valid HTTPS URL',
  },
  {
    name: 'SUPABASE_ANON_KEY',
    required: false,
    description: 'Supabase anonymous key',
  },
  {
    name: 'CALL_START_HOUR',
    required: false,
    description: 'Earliest hour for calls (0-23)',
    validator: (value) => {
      const hour = parseInt(value);
      return !isNaN(hour) && hour >= 0 && hour <= 23;
    },
    errorMessage: 'Must be a number between 0 and 23',
  },
  {
    name: 'CALL_END_HOUR',
    required: false,
    description: 'Latest hour for calls (0-23)',
    validator: (value) => {
      const hour = parseInt(value);
      return !isNaN(hour) && hour >= 0 && hour <= 23;
    },
    errorMessage: 'Must be a number between 0 and 23',
  },
  {
    name: 'CALL_TIMEZONE',
    required: false,
    description: 'Timezone for call restrictions',
  },
  {
    name: 'MAX_FILE_SIZE',
    required: false,
    description: 'Maximum file upload size in bytes',
  },
  {
    name: 'UPLOAD_DIR',
    required: false,
    description: 'Directory for file uploads',
  },
  {
    name: 'LOG_LEVEL',
    required: false,
    description: 'Logging level',
    validator: (value) =>
      ['error', 'warn', 'info', 'verbose', 'debug'].includes(value),
    errorMessage: 'Must be error, warn, info, verbose, or debug',
  },
];

function validateEnv() {
  console.log('🔍 Validating environment variables...\n');

  const envPath = join(process.cwd(), '.env');
  if (!existsSync(envPath)) {
    console.error('❌ .env file not found at:', envPath);
    console.log('💡 Create a .env file in the backend directory');
    process.exit(1);
  }

  console.log('✅ .env file found\n');

  let hasErrors = false;
  let hasWarnings = false;

  for (const envVar of envVars) {
    const value = process.env[envVar.name];

    if (envVar.required && !value) {
      console.error(`❌ ${envVar.name}: REQUIRED but not set`);
      console.log(`   ${envVar.description}\n`);
      hasErrors = true;
      continue;
    }

    if (!value) {
      console.warn(`⚠️  ${envVar.name}: Not set (optional)`);
      console.log(`   ${envVar.description}\n`);
      hasWarnings = true;
      continue;
    }

    if (envVar.validator && !envVar.validator(value)) {
      console.error(`❌ ${envVar.name}: Invalid value`);
      console.log(`   ${envVar.errorMessage || 'Validation failed'}`);
      console.log(`   Current value: ${value.substring(0, 50)}${value.length > 50 ? '...' : ''}\n`);
      hasErrors = true;
      continue;
    }

    // Mask sensitive values
    const displayValue =
      envVar.name.includes('SECRET') ||
      envVar.name.includes('PASSWORD') ||
      envVar.name.includes('KEY') ||
      envVar.name.includes('TOKEN')
        ? '***' + value.slice(-4)
        : value;

    console.log(`✅ ${envVar.name}: ${displayValue}`);
    console.log(`   ${envVar.description}\n`);
  }

  // Check for directories
  console.log('📁 Checking required directories...\n');

  const uploadDir = process.env.UPLOAD_DIR || './uploads';
  if (!existsSync(uploadDir)) {
    console.warn(`⚠️  Upload directory not found: ${uploadDir}`);
    console.log('   Run: mkdir -p backend/uploads\n');
    hasWarnings = true;
  } else {
    console.log(`✅ Upload directory exists: ${uploadDir}\n`);
  }

  const logsDir = './logs';
  if (!existsSync(logsDir)) {
    console.warn(`⚠️  Logs directory not found: ${logsDir}`);
    console.log('   Run: mkdir -p backend/logs\n');
    hasWarnings = true;
  } else {
    console.log(`✅ Logs directory exists: ${logsDir}\n`);
  }

  // Summary
  console.log('📊 Summary:\n');
  if (hasErrors) {
    console.error('❌ Validation failed: Some required variables are missing or invalid');
    process.exit(1);
  } else if (hasWarnings) {
    console.warn('⚠️  Validation passed with warnings: Some optional variables are not set');
    console.log('💡 This is okay for development, but review the warnings above\n');
  } else {
    console.log('✅ All environment variables are properly configured!\n');
  }
}

validateEnv();

