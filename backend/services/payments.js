/**
 * What a payment does to our records, in one place.
 *
 *   created or failed → captured   the money arrived
 *   created           → failed     an attempt failed; the donor may try again
 *
 * The website and Razorpay's webhook both report the same payment, in any
 * order and often at the same moment. Only the first one to move the donation
 * to "captured" adds its amount to the campaign, so it is counted once. Only
 * that one notifies people, too.
 */
const crypto = require('crypto');
const mongoose = require('mongoose');
const Campaign = require('../models/campaignModel');
const Donation = require('../models/donationModel');
const { DRIVE } = require('../utils/needs');
const { closeIfComplete } = require('./campaignLifecycle');
const live = require('./live');
const notifications = require('./notifications');

const NOT_PAID = ['created', 'failed'];

/** Compare a signature without revealing, through timing, how much matched. */
exports.isSignatureValid = (text, signature, secret) => {
  if (typeof signature !== 'string') return false;
  const expected = Buffer.from(
    crypto.createHmac('sha256', secret).update(text).digest('hex'),
  );
  const received = Buffer.from(signature);
  return (
    expected.length === received.length &&
    crypto.timingSafeEqual(expected, received)
  );
};

/**
 * Did this amount reach the money goal of a drive that goes on, because it
 * still needs something else? The campaign's total already has it.
 */
const completesMoney = ({ type, status, amountRaised, amountNeeded }, amount) =>
  type === DRIVE &&
  status === 'active' &&
  amountRaised >= amountNeeded &&
  amountRaised - amount < amountNeeded;

/**
 * Record that the money of an order arrived.
 *
 * The donation and the campaign's total change together or not at all. The
 * campaign's state doesn't matter: money that was paid always counts, even if
 * the campaign has closed or was removed since.
 *
 * Returns the donation, or null when the order isn't ours.
 */
exports.capture = async (orderId, paymentId) => {
  const capture = await mongoose.connection.transaction(async (session) => {
    const donation = await Donation.findOneAndUpdate(
      { razorpayOrderId: orderId, status: { $in: NOT_PAID } },
      {
        $set: {
          status: 'captured',
          razorpayPaymentId: paymentId,
          paidAt: new Date(),
        },
        $unset: { failureReason: 1 },
      },
      { session, returnDocument: 'after' },
    );
    if (!donation) {
      // Already counted, or unknown
      return {
        donation: await Donation.findOne({
          razorpayOrderId: orderId,
        }).session(session),
      };
    }

    // updatedAt stays as it is: it tells moderators when the content changed.
    // Returns null when the campaign was erased
    const campaign = await Campaign.findOneAndUpdate(
      { _id: donation.campaign },
      { $inc: { amountRaised: donation.amount } },
      { session, timestamps: false, returnDocument: 'after' },
    );
    const closed = await closeIfComplete(donation.campaign, session);
    return {
      donation,
      isNew: true,
      closed,
      partReached:
        !closed && campaign && completesMoney(campaign, donation.amount)
          ? campaign
          : null,
    };
  });

  if (capture.isNew) {
    live.campaignChanged(capture.donation.campaign);
    await notifications.donationCaptured(capture.donation);
  }
  if (capture.closed) await notifications.goalReached(capture.closed);
  if (capture.partReached) {
    await notifications.partReached(capture.partReached, 'money');
  }
  return capture.donation;
};

/** Record a failed attempt, unless the donation has been paid. */
exports.recordFailure = (orderId, paymentId, reason) =>
  Donation.updateOne(
    { razorpayOrderId: orderId, status: { $in: NOT_PAID } },
    {
      status: 'failed',
      razorpayPaymentId: paymentId,
      failureReason: reason || undefined,
    },
  );
