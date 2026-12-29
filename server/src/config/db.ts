import mongoose from 'mongoose';
import { env } from './env';
import { reconcileFinanceIndexes } from './reconcileIndexes';

export async function connectDB(): Promise<typeof mongoose> {
  mongoose.set('strictQuery', true);

  mongoose.connection.on('disconnected', () => console.warn('⚠️  MongoDB disconnected'));
  mongoose.connection.on('error', (err) => console.error('❌ MongoDB error:', err.message));

  try {
    const conn = await mongoose.connect(env.MONGO_URI, {
      serverSelectionTimeoutMS: 10_000,
    });
    console.log(`✅ MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
    await reconcileFinanceIndexes();
    return conn;
  } catch (err) {
    console.error('❌ MongoDB connection failed:', (err as Error).message);
    throw err;
  }
}

export async function disconnectDB(): Promise<void> {
  await mongoose.disconnect();
}
