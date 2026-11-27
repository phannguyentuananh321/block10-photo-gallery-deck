require('dotenv').config();
const path = require('path');

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 3000,
  appBaseUrl: process.env.APP_BASE_URL || 'http://localhost:3000',
  sessionSecret: process.env.SESSION_SECRET || 'dev-fallback-session-secret-change-in-prod-32chars',
  databaseUrl: process.env.DATABASE_URL,
  storageDriver: (process.env.STORAGE_DRIVER || 'local').toLowerCase(),
  s3: {
    endpoint: process.env.S3_ENDPOINT || 'http://localhost:8333',
    region: process.env.S3_REGION || 'us-east-1',
    bucket: process.env.S3_BUCKET || 'photo-gallery',
    accessKey: process.env.S3_ACCESS_KEY || 'any',
    secretKey: process.env.S3_SECRET_KEY || 'any',
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== 'false',
  },
  localStorageDir: path.resolve(process.cwd(), process.env.LOCAL_STORAGE_DIR || './storage_local'),
};

module.exports = env;
