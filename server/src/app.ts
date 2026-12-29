import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env';
import authRoutes from './routes/auth.routes';
import schoolRoutes from './routes/school.routes';
import academicsRoutes from './routes/academics.routes';
import staffRoutes from './routes/staff.routes';
import studentRoutes from './routes/student.routes';
import financeRoutes from './routes/finance.routes';
import assessmentRoutes from './routes/assessment.routes';
import attendanceRoutes from './routes/attendance.routes';
import announcementRoutes from './routes/announcement.routes';
import dashboardRoutes from './routes/dashboard.routes';
import { handlePaystackWebhook } from './controllers/finance.controller';
import { errorHandler, notFound } from './middleware/error.middleware';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.CLIENT_URL.split(',').map((s) => s.trim()),
      credentials: true,
      exposedHeaders: ['Content-Disposition'],
    }),
  );
  // Raw body parser for Paystack webhook MUST come BEFORE express.json().
  app.post(
    '/api/v1/finance/paystack/webhook',
    express.raw({ type: 'application/json' }),
    handlePaystackWebhook,
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  if (env.NODE_ENV !== 'test') app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));

  app.get('/api/v1/health', (_req, res) => {
    res.json({ success: true, service: 'msingipoaos-server', time: new Date().toISOString() });
  });

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/schools', schoolRoutes);
  app.use('/api/v1/academics', academicsRoutes);
  app.use('/api/v1/staff', staffRoutes);
  app.use('/api/v1/students', studentRoutes);
  app.use('/api/v1/finance', financeRoutes);
  app.use('/api/v1/assessments', assessmentRoutes);
  app.use('/api/v1/attendance', attendanceRoutes);
  app.use('/api/v1/announcements', announcementRoutes);
  app.use('/api/v1/dashboard', dashboardRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
