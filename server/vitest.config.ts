import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/__tests__/**/*.test.ts'],
    globalSetup: ['./src/__tests__/helpers/globalSetup.ts'],
    fileParallelism: false,
    hookTimeout: 180_000,
    testTimeout: 30_000,
    env: {
      NODE_ENV: 'test',
      PORT: '5099',
      MONGO_URI: 'mongodb://127.0.0.1:27017/msingipoaos-test',
      JWT_SECRET: 'integration-test-jwt-secret-key-min-16-chars',
      JWT_ACCESS_EXPIRES_IN: '15m',
      JWT_REFRESH_SECRET: 'integration-test-refresh-secret-key-min-16',
      JWT_REFRESH_EXPIRES_IN: '7d',
      CLIENT_URL: 'http://localhost:3000',
      PAYSTACK_SECRET_KEY: 'sk_test_msingipoaos_integration',
      PAYSTACK_WEBHOOK_SECRET: 'whsec_test_msingipoaos_webhook',
      PAYSTACK_CALLBACK_URL: 'http://localhost:3000/dashboard/finance/verify',
    },
  },
});
