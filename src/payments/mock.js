const crypto = require('crypto');
const wait = ms => new Promise(r => setTimeout(r, ms));

module.exports = {
  name: 'mock',

  // Step 1: tell the provider an order exists. Real providers return an order/intent id here.
  async createPayment({ orderId, amount, currency }) {
    return { provider: 'mock', paymentId: 'pay_' + crypto.randomBytes(6).toString('hex'), amount, currency };
  },

  // Step 2: charge it. Real providers do this on their own page, then you verify the result.
  async confirmPayment({ method, card, upi }) {
    await wait(1200); // pretend to talk to a bank
    const txn = 'txn_' + crypto.randomBytes(5).toString('hex');

    if (method === 'cod') return { status: 'cod', transactionId: txn };

    if (method === 'card') {
      const n = String(card?.number || '').replace(/\s/g, '');
      if (n === '4242424242424242') return { status: 'paid', transactionId: txn };
      if (n === '4000000000000002') return { status: 'failed', reason: 'Your card was declined. Try another card.' };
      return { status: 'failed', reason: 'Unknown test card. Use 4242 4242 4242 4242.' };
    }

    if (method === 'upi') {
      const id = String(upi || '').trim();
      if (!/^[\w.-]+@[\w]+$/.test(id)) return { status: 'failed', reason: 'Enter a valid UPI ID like name@upi.' };
      if (id.startsWith('fail')) return { status: 'failed', reason: 'UPI payment was declined by the bank.' };
      return { status: 'paid', transactionId: txn };
    }

    return { status: 'failed', reason: 'Choose a payment method.' };
  },

  // Real providers call your server when a payment succeeds. Nothing to do for the mock.
  async handleWebhook() { return { ignored: true }; }
};