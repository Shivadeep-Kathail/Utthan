const nodemailer = require('nodemailer');
const { getBrevo } = require('../config/settings');
const brevo = require('../services/brevo');

// A test inbox such as Mailtrap takes any sender. In production, EMAIL_FROM has
// to be there
const MADE_UP_SENDER = 'utthan@example.com';

/** Like in services/brevo.js, an error never has what the server wrote. */
const sendOverSmtp = async ({ to, subject, text }) => {
  const from = {
    name: 'Utthan',
    address: process.env.EMAIL_FROM?.trim() || MADE_UP_SENDER,
  };
  const transporter = nodemailer.createTransport({
    host: process.env.EMAIL_HOST,
    port: process.env.EMAIL_PORT,
    secure: false,
    auth: {
      user: process.env.EMAIL_USERNAME,
      pass: process.env.EMAIL_PASSWORD,
    },
  });
  try {
    await transporter.sendMail({ from, replyTo: from, to, subject, text });
  } catch (err) {
    const { responseCode: status, code } = err;
    const what = status ? `answered ${status}` : "didn't answer";
    throw Object.assign(new Error(`The mail server ${what} (${code}).`), {
      status,
    });
  }
};

/**
 * Send an email through Brevo, or without a key for it to the mail server in
 * EMAIL_HOST. Its errors can be logged: they never have the address, the text
 * or a link. With a `status`, the email was refused and nothing was sent.
 */
exports.sendEmail = async ({ email, subject, message }) => {
  const content = { to: email, subject, text: message };
  await (getBrevo() ? brevo.send(content) : sendOverSmtp(content));
};
