const express = require('express');
const cookieParser = require('cookie-parser');

const cors = require('cors');
const mongoSanitize = require('@exortek/express-mongo-sanitize');
const rateLimiter = require('express-rate-limit');
const helmet = require('helmet');
const hpp = require('hpp');
const xss = require('xss');

const path = require('path');

const AppError = require('./utils/appError');
const globalErrorHandler = require('./controllers/errorController');

const userRouter = require('./routes/userRoutes');
const campaignRouter = require('./routes/campaignRoutes');
const adminCampaignRouter = require('./routes/adminCampaignRoutes');
const adminUserRouter = require('./routes/adminUserRoutes');
const donationRouter = require('./routes/donationRoutes');
const paymentRouter = require('./routes/paymentRoutes');
const webhookRouter = require('./routes/webhookRoutes');
const goodsDonationRouter = require('./routes/goodsDonationRoutes');
const uploadRouter = require('./routes/uploadRoutes');

const app = express();

app.use(helmet());

// Serve uploaded files as static assets
app.use(
  '/uploads',
  (req, res, next) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    next();
  },
  express.static(path.join(__dirname, 'uploads')),
);

app.use(
  cors({
    origin: 'http://localhost:8081',
    credentials: true,
  }),
);

app.set('query parser', 'extended');

// Before the rate limit: Razorpay sends all its events from a few addresses,
// and a refused event could be a payment that is never counted. The signature
// check turns everyone else away.
app.use(
  '/api/webhooks',
  express.raw({ type: 'application/json' }),
  webhookRouter,
);

const apiLimiter = rateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_MAX) || 100,
});

app.use('/api', apiLimiter);

// Stricter limits on the requests used to guess passwords or send emails.
// Each path has its own count.
const authLimiter = (options) =>
  rateLimiter({
    windowMs: 15 * 60 * 1000,
    limit: Number(process.env.AUTH_RATE_LIMIT_MAX) || 10,
    message: {
      status: 'fail',
      message: 'Too many attempts. Please wait 15 minutes and try again.',
    },
    ...options,
  });

app.post('/api/users/login', authLimiter({ skipSuccessfulRequests: true }));
app.post('/api/users/signup', authLimiter());
app.post('/api/users/forgotPassword', authLimiter());

app.use(express.json({ limit: '10kb' }));
app.use(cookieParser());

app.use(mongoSanitize());

const xssOptions = {
  whiteList: {},
};

app.use((req, res, next) => {
  const sanitize = (obj) => {
    if (!obj || typeof obj !== 'object') return;

    if (Array.isArray(obj)) {
      obj.forEach(sanitize);
      return;
    }

    Object.keys(obj).forEach((key) => {
      if (typeof obj[key] === 'string') {
        obj[key] = xss(obj[key], xssOptions);
      } else if (obj[key] && typeof obj[key] === 'object') {
        sanitize(obj[key]);
      }
    });
  };

  sanitize(req.body);
  sanitize(req.query);
  sanitize(req.params);

  next();
});

app.use(hpp());

app.get('/', (req, res) => {
  res.status(200).json({
    status: 'success',
    message: 'Utthan API running',
  });
});

app.use('/api/users', userRouter);
app.use('/api/campaign', campaignRouter);
app.use('/api/donations', donationRouter);
app.use('/api/payments', paymentRouter);
app.use('/api/admin/campaigns', adminCampaignRouter);
app.use('/api/admin/users', adminUserRouter);
app.use('/api/goods-donations', goodsDonationRouter);
app.use('/api/upload', uploadRouter);

app.all('/*splat', (req, res, next) => {
  next(new AppError(`Cannot find ${req.originalUrl} on this server!`, 404));
});

app.use(globalErrorHandler);

module.exports = app;
