const razorpay = require('../config/razorpay.config');

const Campaign = require('../models/campaignModel');
const Donation = require('../models/donationModel');
const AppError = require('../utils/appError');
const { asksFor } = require('../utils/needs');
const payments = require('../services/payments');
const formatRupees = require('../utils/formatRupees');
const log = require('../utils/log');

const isText = (value) => typeof value === 'string' && value.length > 0;

/** Create the order at Razorpay, turning its errors into ours. */
const createRazorpayOrder = async (order) => {
  try {
    return await razorpay.orders.create(order);
  } catch (err) {
    // Razorpay's own status must not reach the website. A 401 about our key,
    // for example, would look like the donor's session had ended.
    const { code, description = err.message } = err.error ?? {};
    const answer = [err.statusCode ?? 'no answer', code].join(' ');
    log.error(`Razorpay order failed (${answer.trim()}): ${description}`);
    if (err.statusCode === 400 && /amount/i.test(err.error?.description)) {
      throw new AppError(
        'Razorpay cannot take this amount in one payment. Please try a smaller amount.',
        400,
      );
    }
    throw new AppError(
      'The payment could not be started. Please try again in a moment.',
      502,
    );
  }
};

exports.createOrder = async (req, res, next) => {
  const { campaign, amount } = req.body ?? {};

  if (!Number.isSafeInteger(amount) || amount < 1) {
    return next(
      new AppError('Please give a whole number of rupees, at least ₹1.', 400),
    );
  }

  const campaignDoc = await Campaign.findById(campaign);
  if (!campaignDoc || campaignDoc.isDeleted) {
    return next(new AppError('Campaign not found.', 404));
  }
  if (!asksFor(campaignDoc, 'money')) {
    return next(
      new AppError('Campaign does not accept monetary donations.', 400),
    );
  }
  if (campaignDoc.status !== 'active') {
    return next(new AppError('Campaign is not active.', 400));
  }
  if (campaignDoc.creator.equals(req.user.id)) {
    return next(new AppError('You cannot donate to your own campaign.', 400));
  }

  // Checked here because it is too late once the donor has paid. Rounded up
  // so that older goals with a fraction can still be reached.
  const remaining = Math.ceil(
    campaignDoc.amountNeeded - campaignDoc.amountRaised,
  );
  if (amount > remaining) {
    return next(
      new AppError(
        remaining > 0
          ? `This campaign only needs ${formatRupees(remaining)} more.`
          : 'This campaign has already reached its goal.',
        400,
      ),
    );
  }

  const order = await createRazorpayOrder({
    amount: amount * 100,
    currency: 'INR',
    receipt: `${campaignDoc._id.toString().slice(-8)}-${Date.now()}`,
    // Take the money as soon as the bank approves it, whatever the Dashboard
    // is set to. Payments that are only approved are refunded after a while.
    payment: {
      capture: 'automatic',
      capture_options: {
        automatic_expiry_period: 12,
        manual_expiry_period: 7200,
        refund_speed: 'normal',
      },
    },
    notes: {
      campaignId: campaignDoc._id.toString(),
      donorId: req.user.id,
    },
  });

  const donation = await Donation.create({
    donor: req.user.id,
    campaign: campaignDoc._id,
    amount,
    razorpayOrderId: order.id,
    status: 'created',
    // Stored, because the key can be another one later
    isTest: !process.env.RAZORPAY_KEY_ID?.startsWith('rzp_live_'),
  });
  res.status(201).json({
    status: 'success',
    data: {
      order,
      donationId: donation.id,
    },
  });
};

/** The donor's browser reports a finished payment. */
exports.verifyPayment = async (req, res, next) => {
  const { order_id, payment_id, signature } = req.body ?? {};

  // The signature proves that this order was paid. We chose the order's
  // amount ourselves, so it doesn't have to be checked again here.
  if (
    !isText(order_id) ||
    !isText(payment_id) ||
    !payments.isSignatureValid(
      `${order_id}|${payment_id}`,
      signature,
      process.env.RAZORPAY_KEY_SECRET,
    )
  ) {
    return next(new AppError('Invalid payment signature.', 400));
  }

  const donation = await payments.capture(order_id, payment_id);
  if (!donation) {
    return next(new AppError('Donation not found.', 404));
  }

  res.status(200).json({
    status: 'success',
    message: 'Payment verified successfully.',
    data: {
      donation,
    },
  });
};

/** Does the reported payment cover the donation we recorded? */
const isPaidInFull = (donation, payment) =>
  payment.currency === donation.currency &&
  payment.amount >= Math.round(donation.amount * 100);

const parseJson = (buffer) => {
  try {
    return JSON.parse(buffer.toString('utf8'));
  } catch {
    return null;
  }
};

/**
 * Razorpay reports a payment itself, in case the browser never does.
 *
 * Razorpay sends an event again for 24 hours after any answer other than a
 * 2xx, then switches the webhook off. So anything that sending it again can't
 * fix gets a 200, and only malformed calls get a 400.
 */
exports.webhook = async (req, res, next) => {
  // The signature is made from the raw bytes, so the body isn't parsed yet
  if (
    !Buffer.isBuffer(req.body) ||
    !payments.isSignatureValid(
      req.body,
      req.get('X-Razorpay-Signature'),
      process.env.RAZORPAY_WEBHOOK_SECRET,
    )
  ) {
    return next(new AppError('Invalid webhook signature.', 400));
  }

  const body = parseJson(req.body);
  if (!isText(body?.event)) {
    return next(new AppError('Invalid webhook payload.', 400));
  }

  const ignore = (message) =>
    res.status(200).json({ status: 'ignored', message });

  if (!['payment.captured', 'payment.failed'].includes(body.event)) {
    return ignore('Event not handled.');
  }

  const payment = body.payload?.payment?.entity;
  if (!isText(payment?.id) || !isText(payment.order_id)) {
    return next(new AppError('Missing payment or order ID.', 400));
  }

  const donation = await Donation.findOne({
    razorpayOrderId: payment.order_id,
  });
  if (!donation) return ignore('Donation not found.');

  if (body.event === 'payment.failed') {
    await payments.recordFailure(
      payment.order_id,
      payment.id,
      payment.error_description,
    );
  } else if (isPaidInFull(donation, payment)) {
    await payments.capture(payment.order_id, payment.id);
  } else {
    // Razorpay's website finds it, and the donation, with this ID
    log.error(
      `Payment ${payment.id} does not match its donation: ` +
        `${payment.amount} ${payment.currency}. It was not counted.`,
    );
    return ignore('The amount does not match the donation.');
  }

  res.status(200).json({
    status: 'success',
    message: 'Webhook processed successfully.',
  });
};
