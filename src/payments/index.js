// Set PAYMENT_PROVIDER=razorpay later to switch. Default is the dummy provider.
const name = process.env.PAYMENT_PROVIDER || 'mock';
module.exports = require('./' + name);