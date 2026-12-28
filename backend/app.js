const express = require('express');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');
const path = require('path');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const sanitizeMiddleware = require('./utils/sanitizeMiddleware');
const AppError = require('./utils/appError');
const globalErrorHandler = require('./controllers/errorController');
const allUsersRouter = require('./routes/userRoutes');
const adminRouter = require('./routes/adminRoutes');
const productRouter = require('./routes/productRoutes');
const customerRouter = require('./routes/customerRoutes');
const b2bRouter = require('./routes/b2bRoutes');
const categoryRouter = require('./routes/categoryRoutes');
const contactRouter = require('./routes/contactRoutes');
const newsletterRouter = require('./routes/newsletterRoutes');
const settingsRouter = require('./routes/settingsRoutes');

const app = express();

// nginx proxies to this app from the same host. Without this every visitor
// appears to come from 127.0.0.1 and they all share one rate-limit bucket.
app.set('trust proxy', 'loopback');

// Security HTTP headers
app.use(helmet());

// CORS — must be before body parser so preflight OPTIONS requests are handled
const defaultOrigins = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:3000',
];
const allowedOrigins = process.env.CORS_ORIGINS
  ? process.env.CORS_ORIGINS.split(',').map((o) => o.trim())
  : defaultOrigins;

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  }),
);

// Morgan logger — concise colored format in dev, standard Apache-style in prod
app.use(morgan(process.env.NODE_ENV === 'development' ? 'dev' : 'combined'));

// Rate limiting
const limiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 300,
  message: { status: 'fail', message: 'Too many requests. Please try again in 5 minutes.' },
});
app.use('/api', limiter);

// Tighter limit on the endpoints that accept a password or OTP, or send email.
const credentialLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { status: 'fail', message: 'Too many attempts. Please try again in 15 minutes.' },
});
app.use(
  [
    '/api/v1/auth/login',
    '/api/v1/auth/forgotPassword',
    '/api/v1/auth/verifyOTP',
    '/api/v1/auth/resetPasswordAfterOTP',
    '/api/v1/b2b/login',
    '/api/v1/b2b/forgotPassword',
    '/api/v1/b2b/verifyOTP',
    '/api/v1/b2b/resetPasswordAfterOTP',
    '/api/v1/customer/send-otp',
    '/api/v1/customer/verify-otp',
  ],
  credentialLimiter,
);

// Body parser
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));
app.use(cookieParser());

// Sanitize req.body against XSS and NoSQL injection
// (express-mongo-sanitize and hpp are not compatible with Express 5 — replaced below)
app.use(sanitizeMiddleware);

// Serve product images and other static assets
app.use(express.static(path.join(__dirname, 'public')));

// Timestamp middleware
app.use((req, res, next) => {
  req.requestTime = new Date().toISOString();
  next();
});

// Routes
app.use('/api/v1/auth', allUsersRouter);
app.use('/api/v1/admin', adminRouter);
app.use('/api/v1/products', productRouter);
app.use('/api/v1/customer', customerRouter);
app.use('/api/v1/b2b', b2bRouter);
app.use('/api/v1/categories', categoryRouter);
app.use('/api/v1/contact', contactRouter);
app.use('/api/v1/newsletter', newsletterRouter);
app.use('/api/v1/settings', settingsRouter);

app.all('/{*path}', (req, res, next) => {
  next(new AppError(`Can't find ${req.originalUrl} on this server!`, 404));
});

app.use(globalErrorHandler);

module.exports = app;
