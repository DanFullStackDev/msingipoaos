import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { Grade } from '../models/Grade';
import { School } from '../models/School';
import { User } from '../models/User';
import {
  authHeaderFor,
  clearTestDb,
  connectTestDb,
  disconnectTestDb,
  seedSchoolContext,
} from './helpers/testHarness';

const app = createApp();

async function createSuperAdmin() {
  const passwordHash = await bcrypt.hash('SuperPass!2026', 6);
  return User.create({
    schoolId: null,
    firstName: 'Platform',
    lastName: 'Owner',
    email: 'super@msingipoaos.co.ke',
    passwordHash,
    role: 'SUPER_ADMIN',
    isActive: true,
    tokenVersion: 0,
    mustChangePassword: false,
  });
}

function extractRefreshCookie(setCookieHeader: unknown): string {
  const cookies = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : typeof setCookieHeader === 'string'
      ? [setCookieHeader]
      : [];
  const refresh = cookies.find((c) => c.startsWith('msingipoaos_refresh='));
  if (!refresh) throw new Error('Expected msingipoaos_refresh cookie in response');
  return refresh.split(';')[0];
}

describe('Super Admin & Platform Management (Phase A)', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it('enforces SUPER_ADMIN RBAC and hardened onboarding validation', async () => {
    const superAdmin = await createSuperAdmin();
    const ctx = await seedSchoolContext('rbac');

    const superHeaders = authHeaderFor(superAdmin);
    const schoolAdminHeaders = authHeaderFor(ctx.admin);

    // SCHOOL_ADMIN must be rejected from every platform route.
    expect((await request(app).get('/api/v1/schools').set(schoolAdminHeaders)).status).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/v1/schools')
          .set(schoolAdminHeaders)
          .send({
            name: 'Rogue School',
            code: 'ROG01',
            levelsOffered: ['PRIMARY'],
            admin: {
              firstName: 'Rogue',
              lastName: 'Admin',
              email: 'rogue@school.ac.ke',
              password: 'Password!123',
            },
          })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/schools/${ctx.school._id}`)
          .set(schoolAdminHeaders)
          .send({ name: 'Hijacked Name' })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/schools/${ctx.school._id}/status`)
          .set(schoolAdminHeaders)
          .send({ subscriptionStatus: 'SUSPENDED', isActive: false })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/v1/schools/${ctx.school._id}/admins/${ctx.admin._id}/reset-password`)
          .set(schoolAdminHeaders)
          .send({})
      ).status,
    ).toBe(403);

    // Reject javascript: logoUrl.
    const badLogoRes = await request(app)
      .post('/api/v1/schools')
      .set(superHeaders)
      .send({
        name: 'XSS Test Academy',
        code: 'XSS01',
        logoUrl: 'javascript:alert(1)',
        levelsOffered: ['PRIMARY'],
        admin: {
          firstName: 'Jane',
          lastName: 'Doe',
          email: 'jane@xss.ac.ke',
          password: 'Password!123',
        },
      });
    expect(badLogoRes.status).toBe(400);

    // Valid onboarding normalizes Kenyan phone numbers and sets mustChangePassword.
    const createRes = await request(app)
      .post('/api/v1/schools')
      .set(superHeaders)
      .send({
        name: 'Kesses Horizon Academy',
        code: 'KHA01',
        email: 'info@kesseshorizon.ac.ke',
        phone: '0712 345 678',
        address: 'P.O. Box 450, Eldoret',
        logoUrl: 'https://cdn.example.com/logo.png',
        levelsOffered: ['PRIMARY'],
        admin: {
          firstName: 'Mary',
          lastName: 'Kipchoge',
          email: 'director@kesseshorizon.ac.ke',
          phone: '0722 987 654',
          password: 'TempPassword!123',
        },
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.school.phone).toBe('+254712345678');
    expect(createRes.body.data.school.address).toBe('P.O. Box 450, Eldoret');
    expect(createRes.body.data.school.logoUrl).toBe('https://cdn.example.com/logo.png');
    expect(createRes.body.data.school.admins).toHaveLength(1);
    expect(createRes.body.data.school.admins[0].phone).toBe('+254722987654');
    expect(createRes.body.data.school.admins[0].mustChangePassword).toBe(true);

    // Duplicate admin email returns generic non-enumerating 409 conflict message.
    const dupRes = await request(app)
      .post('/api/v1/schools')
      .set(superHeaders)
      .send({
        name: 'Another Academy',
        code: 'ANA01',
        levelsOffered: ['PRIMARY'],
        admin: {
          firstName: 'Dup',
          lastName: 'User',
          email: 'director@kesseshorizon.ac.ke',
          password: 'TempPassword!123',
        },
      });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.message).toBe(
      'Unable to use this email address. Please use a different email or link an existing account.',
    );
  });

  it('immediately blocks active sessions on suspension and restores on reactivation', async () => {
    const superAdmin = await createSuperAdmin();
    const ctx = await seedSchoolContext('susp');
    const superHeaders = authHeaderFor(superAdmin);

    // Log in as SCHOOL_ADMIN to obtain real access token + refresh cookie.
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: ctx.admin.email,
      password: 'TestPass!2026',
    });
    expect(loginRes.status).toBe(200);
    const adminToken = loginRes.body.data.token as string;
    const refreshCookie = extractRefreshCookie(loginRes.headers['set-cookie']);

    // Suspend school.
    const suspendRes = await request(app)
      .patch(`/api/v1/schools/${ctx.school._id}/status`)
      .set(superHeaders)
      .send({
        subscriptionStatus: 'SUSPENDED',
        isActive: false,
        suspensionReason: 'Overdue subscription',
      });
    expect(suspendRes.status).toBe(200);
    expect(suspendRes.body.data.school.subscriptionStatus).toBe('SUSPENDED');
    expect(suspendRes.body.data.school.isActive).toBe(false);
    expect(suspendRes.body.data.school.suspensionReason).toBe('Overdue subscription');
    expect(suspendRes.body.data.school.suspendedAt).toBeTruthy();

    // GET /auth/me must now return 403 SCHOOL_SUSPENDED.
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set({ Authorization: `Bearer ${adminToken}` });
    expect(meRes.status).toBe(403);
    expect(meRes.body.code).toBe('SCHOOL_SUSPENDED');
    expect(meRes.body.suspensionReason).toBe('Overdue subscription');

    // Tenant routes & dashboard overview must return 403 SCHOOL_SUSPENDED.
    const studentsRes = await request(app)
      .get('/api/v1/students')
      .set({ Authorization: `Bearer ${adminToken}` });
    expect(studentsRes.status).toBe(403);
    expect(studentsRes.body.code).toBe('SCHOOL_SUSPENDED');

    const overviewRes = await request(app)
      .get('/api/v1/dashboard/overview')
      .set({ Authorization: `Bearer ${adminToken}` });
    expect(overviewRes.status).toBe(403);
    expect(overviewRes.body.code).toBe('SCHOOL_SUSPENDED');

    // POST /auth/refresh must return 401 SCHOOL_SUSPENDED and clear the cookie.
    const refreshRes = await request(app).post('/api/v1/auth/refresh').set('Cookie', [refreshCookie]);
    expect(refreshRes.status).toBe(401);
    expect(refreshRes.body.code).toBe('SCHOOL_SUSPENDED');
    expect(refreshRes.body.suspensionReason).toBe('Overdue subscription');

    // Reactivate school.
    const reactivateRes = await request(app)
      .patch(`/api/v1/schools/${ctx.school._id}/status`)
      .set(superHeaders)
      .send({
        subscriptionStatus: 'ACTIVE',
        isActive: true,
      });
    expect(reactivateRes.status).toBe(200);
    expect(reactivateRes.body.data.school.subscriptionStatus).toBe('ACTIVE');
    expect(reactivateRes.body.data.school.isActive).toBe(true);
    expect(reactivateRes.body.data.school.suspensionReason).toBeNull();
    expect(reactivateRes.body.data.school.suspendedAt).toBeNull();

    // Login & /auth/me work again.
    const reloginRes = await request(app).post('/api/v1/auth/login').send({
      email: ctx.admin.email,
      password: 'TestPass!2026',
    });
    expect(reloginRes.status).toBe(200);
    const afterMeRes = await request(app)
      .get('/api/v1/auth/me')
      .set({ Authorization: `Bearer ${reloginRes.body.data.token}` });
    expect(afterMeRes.status).toBe(200);
  });

  it('allows expanding levelsOffered and blocks removing levels with existing grades or learning areas', async () => {
    const superAdmin = await createSuperAdmin();
    const superHeaders = authHeaderFor(superAdmin);

    const onboardRes = await request(app)
      .post('/api/v1/schools')
      .set(superHeaders)
      .send({
        name: 'Greenfield Primary',
        code: 'GFP01',
        levelsOffered: ['PRIMARY'],
        admin: {
          firstName: 'Peter',
          lastName: 'Otieno',
          email: 'head@greenfield.ac.ke',
          password: 'InitialPassword!1',
        },
      });
    expect(onboardRes.status).toBe(201);
    const schoolId = onboardRes.body.data.school._id as string;

    const adminUser = await User.findOne({ email: 'head@greenfield.ac.ke' }).lean();
    expect(adminUser).toBeTruthy();

    // Seed CBE curriculum for PRIMARY (creates Grades 1-6 + learning areas).
    const seedRes = await request(app)
      .post('/api/v1/academics/seed-cbe')
      .set(authHeaderFor(adminUser!))
      .send({ includeStarterStrands: false });
    expect(seedRes.status).toBe(201);

    const primaryGradeCount = await Grade.countDocuments({ schoolId });
    expect(primaryGradeCount).toBe(6);

    // Expand to include JUNIOR_SCHOOL.
    const expandRes = await request(app)
      .patch(`/api/v1/schools/${schoolId}`)
      .set(superHeaders)
      .send({ levelsOffered: ['PRIMARY', 'JUNIOR_SCHOOL'] });
    expect(expandRes.status).toBe(200);
    expect(expandRes.body.data.school.levelsOffered).toEqual(['PRIMARY', 'JUNIOR_SCHOOL']);

    // Removing PRIMARY while Grades 1-6 and learning areas exist must fail with 409.
    const removePrimaryRes = await request(app)
      .patch(`/api/v1/schools/${schoolId}`)
      .set(superHeaders)
      .send({ levelsOffered: ['JUNIOR_SCHOOL'] });
    expect(removePrimaryRes.status).toBe(409);
    expect(removePrimaryRes.body.message).toMatch(/PRIMARY/i);

    // Removing JUNIOR_SCHOOL (no grades or learning areas yet) succeeds.
    const removeJsRes = await request(app)
      .patch(`/api/v1/schools/${schoolId}`)
      .set(superHeaders)
      .send({ levelsOffered: ['PRIMARY'] });
    expect(removeJsRes.status).toBe(200);
    expect(removeJsRes.body.data.school.levelsOffered).toEqual(['PRIMARY']);

    // Verify DB reflects updated levels.
    const persisted = await School.findById(schoolId).lean();
    expect(persisted?.levelsOffered).toEqual(['PRIMARY']);
  });

  it('resets a School Admin password, forces change on next login, and revokes existing tokens', async () => {
    const superAdmin = await createSuperAdmin();
    const ctx = await seedSchoolContext('pwreset');
    const superHeaders = authHeaderFor(superAdmin);

    // Log in as SCHOOL_ADMIN to capture existing session.
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: ctx.admin.email,
      password: 'TestPass!2026',
    });
    expect(loginRes.status).toBe(200);
    const oldAccessToken = loginRes.body.data.token as string;
    const oldRefreshCookie = extractRefreshCookie(loginRes.headers['set-cookie']);

    // Cannot target a non-SCHOOL_ADMIN user with this endpoint.
    const nonAdminRes = await request(app)
      .post(`/api/v1/schools/${ctx.school._id}/admins/${ctx.classTeacher._id}/reset-password`)
      .set(superHeaders)
      .send({});
    expect(nonAdminRes.status).toBe(404);

    // Reset School Admin password with auto-generated temp password.
    const resetRes = await request(app)
      .post(`/api/v1/schools/${ctx.school._id}/admins/${ctx.admin._id}/reset-password`)
      .set(superHeaders)
      .send({});
    expect(resetRes.status).toBe(200);
    const temporaryPassword = resetRes.body.data.temporaryPassword as string;
    expect(typeof temporaryPassword).toBe('string');
    expect(temporaryPassword.length).toBeGreaterThanOrEqual(12);
    expect(resetRes.body.data.admin._id).toBe(String(ctx.admin._id));

    // Old access token and old refresh cookie must both be invalidated via tokenVersion bump.
    const oldMeRes = await request(app)
      .get('/api/v1/auth/me')
      .set({ Authorization: `Bearer ${oldAccessToken}` });
    expect(oldMeRes.status).toBe(401);

    const oldRefreshRes = await request(app).post('/api/v1/auth/refresh').set('Cookie', [oldRefreshCookie]);
    expect(oldRefreshRes.status).toBe(401);

    // Login with the new temporary password succeeds and requires password change.
    const tempLoginRes = await request(app).post('/api/v1/auth/login').send({
      email: ctx.admin.email,
      password: temporaryPassword,
    });
    expect(tempLoginRes.status).toBe(200);
    expect(tempLoginRes.body.data.user.mustChangePassword).toBe(true);
  });
});
