/**
 * Made-up settings that are complete for production. Each value is easy to
 * find, so that a test can check that none of them is ever printed.
 */
module.exports = (changes = {}) => ({
  NODE_ENV: 'production',
  FRONTEND_URL: 'https://utthan.example',
  TRUST_PROXY: '1',
  DATABASE: 'mongodb+srv://site:<PASSWORD>@cluster.example/utthan?w=majority',
  DATABASE_PWD: 'made-up-database-password',
  JWT_SECRET_KEY: 'made-up-secret-that-is-long-enough',
  JWT_EXPIRY: '30d',
  JWT_COOKIE_EXPIRY: '30',
  EMAIL_FROM: 'made-up-sender@utthan.example',
  EMAIL_HOST: 'mail.example',
  EMAIL_PORT: '2525',
  EMAIL_USERNAME: 'made-up-mail-user',
  EMAIL_PASSWORD: 'made-up-mail-password',
  ADDRESS_SEARCH_CONTACT: 'made-up-contact@utthan.example',
  RAZORPAY_KEY_ID: 'rzp_test_madeup',
  RAZORPAY_KEY_SECRET: 'made-up-razorpay-secret',
  RAZORPAY_WEBHOOK_SECRET: 'made-up-webhook-secret',
  CLOUDINARY_CLOUD_NAME: 'made-up-cloud',
  CLOUDINARY_API_KEY: 'made-up-cloudinary-key',
  CLOUDINARY_API_SECRET: 'made-up-cloudinary-secret',
  CLOUDINARY_FOLDER: 'made-up-folder',
  ...changes,
});
