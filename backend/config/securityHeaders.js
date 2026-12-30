/**
 * What the browser may do on our pages. It refuses everything that isn't
 * listed here, also when somebody finds a way to put it on a page.
 *
 * Only matters where this server also delivers the website, see
 * services/website.js.
 */
const helmet = require('helmet');
const FRONTEND_URL = require('./frontendUrl');
const { getCloudinary } = require('./settings');

const SELF = "'self'";
const isEncrypted = FRONTEND_URL.startsWith('https:');

// Razorpay has no official list. If the payment window stays empty, the console
// of the browser names the address that is missing here
const RAZORPAY = 'https://api.razorpay.com';
const RAZORPAY_SCRIPT = 'https://checkout.razorpay.com';
const RAZORPAY_REPORTS = 'https://lumberjack.razorpay.com';
// https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid
const GOOGLE = 'https://accounts.google.com/gsi/';
// Only our own space there, because everybody can have one
const PHOTOS = getCloudinary()
  ? [`https://res.cloudinary.com/${getCloudinary().cloud}/`]
  : [];

module.exports = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: [SELF],
      baseUri: [SELF],
      objectSrc: ["'none'"],
      frameAncestors: [SELF],
      scriptSrc: [SELF, RAZORPAY_SCRIPT, `${GOOGLE}client`],
      scriptSrcAttr: ["'none'"],
      // Our messages, Google and Razorpay add styles of their own
      styleSrc: [SELF, "'unsafe-inline'", `${GOOGLE}style`],
      // data: for the icons of the map, blob: for a photo before its upload
      imgSrc: [
        SELF,
        'data:',
        'blob:',
        'https://tile.openstreetmap.org',
        ...PHOTOS,
      ],
      connectSrc: [
        SELF,
        // The live connection. Older versions of Safari don't count it as ours
        FRONTEND_URL.replace(/^http/, 'ws'),
        RAZORPAY,
        RAZORPAY_SCRIPT,
        RAZORPAY_REPORTS,
        GOOGLE,
        'https://nominatim.openstreetmap.org',
      ],
      frameSrc: [RAZORPAY, GOOGLE],
      formAction: [SELF, RAZORPAY],
      // Not on your own computer, where Safari would look for https and fail
      ...(isEncrypted && { upgradeInsecureRequests: [] }),
    },
  },
  // Google's login opens in a window that has to answer ours
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  // OpenStreetMap only gives its map to websites that say who they are. Others
  // get our address, but not which page somebody is on
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
});
