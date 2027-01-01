const express = require('express');
const cookieParser = require('cookie-parser');

const cors = require('cors');
const rateLimiter = require('express-rate-limit');

const FRONTEND_URL = require('./config/frontendUrl');
const securityHeaders = require('./config/securityHeaders');
const AppError = require('./utils/appError');
const globalErrorHandler = require('./controllers/errorController');
const { getAddress, getHealth } = require('./controllers/healthController');
const checkInput = require('./middleware/checkInput');
const requestLog = require('./middleware/requestLog');
const imageStorage = require('./services/imageStorage');
const website = require('./services/website');
const { isProxy } = require('./utils/visitorAddress');

const userRouter = require('./routes/userRoutes');
const campaignRouter = require('./routes/campaignRoutes');
const adminCampaignRouter = require('./routes/adminCampaignRoutes');
const adminUserRouter = require('./routes/adminUserRoutes');
const donationRouter = require('./routes/donationRoutes');
const paymentRouter = require('./routes/paymentRoutes');
const webhookRouter = require('./routes/webhookRoutes');
const goodsDonationRouter = require('./routes/goodsDonationRoutes');
const uploadRouter = require('./routes/uploadRoutes');
const statsRouter = require('./routes/statsRoutes');
const adminStatsRouter = require('./routes/adminStatsRoutes');
const notificationRouter = require('./routes/notificationRoutes');
const aiRouter = require('./routes/aiRoutes');
const offerRouter = require('./routes/offerRoutes');
const placeRouter = require('./routes/placeRoutes');

const app = express();

app.set('trust proxy', isProxy);

// First, so that nothing is left out and every error has the ID of its request
app.use(requestLog);

// While the server stops, a browser that is still connected gets this one
// answer and then has to connect again, to the server that takes over
app.use((req, res, next) => {
  if (req.app.locals.isStopping) res.set('Connection', 'close');
  next();
});

app.use(securityHeaders);

app.use('/uploads', imageStorage.serve);

// Before the checks of what is sent to the API. A page may have an address that
// those refuse, such as /campaigns/books?give=a&give=b
app.use(website.serve);

app.use(
  cors({
    origin: FRONTEND_URL,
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

// Also before it, because the hosting service asks all the time
app.get('/api/health', getHealth);
app.get('/api/health/address', getAddress);

const apiLimiter = rateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_MAX) || 100,
  message: {
    status: 'fail',
    message: 'Too many requests. Please wait 15 minutes and try again.',
  },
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
app.post('/api/users/google', authLimiter({ skipSuccessfulRequests: true }));
app.delete(
  '/api/users/deleteMe',
  authLimiter({ skipSuccessfulRequests: true }),
);
app.post('/api/users/signup', authLimiter());
app.post('/api/users/forgotPassword', authLimiter());

app.use(express.json({ limit: '10kb' }));
app.use(cookieParser());

app.use(checkInput);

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
app.use('/api/admin/stats', adminStatsRouter);
app.use('/api/goods-donations', goodsDonationRouter);
app.use('/api/upload', uploadRouter);
app.use('/api/stats', statsRouter);
app.use('/api/notifications', notificationRouter);
app.use('/api/ai', aiRouter);
app.use('/api/offers', offerRouter);
app.use('/api/places', placeRouter);

app.all('/*splat', (req, res, next) => {
  next(new AppError(`Cannot find ${req.originalUrl} on this server!`, 404));
});

app.use(globalErrorHandler);

module.exports = app;
