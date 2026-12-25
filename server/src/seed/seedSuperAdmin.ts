import bcrypt from 'bcryptjs';
import { env } from '../config/env';
import { connectDB, disconnectDB } from '../config/db';
import { User } from '../models/User';

async function seedSuperAdmin() {
  const email = env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const password = env.SUPER_ADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error('SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD must be set in .env');
  }
  if (password.length < 8) throw new Error('SUPER_ADMIN_PASSWORD must be at least 8 characters');

  await connectDB();

  const existing = await User.findOne({ role: 'SUPER_ADMIN' }).lean();
  if (existing) {
    console.log(`ℹ️  A SUPER_ADMIN already exists (${existing.email}). Nothing to do.`);
    return;
  }
  if (await User.exists({ email })) {
    throw new Error(`A non-super-admin user with email ${email} already exists`);
  }

  await User.create({
    schoolId: null,
    firstName: 'Platform',
    lastName: 'Admin',
    email,
    passwordHash: await bcrypt.hash(password, 12),
    role: 'SUPER_ADMIN',
  });
  console.log(`✅ SUPER_ADMIN created: ${email}`);
}

seedSuperAdmin()
  .catch((err) => {
    console.error('❌ Seed failed:', (err as Error).message);
    process.exitCode = 1;
  })
  .finally(() => disconnectDB());
