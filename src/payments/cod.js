// Cash on Delivery provider. Safe for production: it never marks an order "paid".
// Optional: COD_MAX=15000 makes bigger orders ask the customer to contact you for an advance.
const crypto = require('crypto');
const id = p => p + crypto.randomBytes(6).toString('hex');
module.exports = {
  name: 'cod',
  async createPayment({ amount, currency }) {
    return { provider: 'cod', paymentId: id('cod_'), amount, currency };
  },
  async confirmPayment({ method, amount }) {
    const max = Number(process.env.COD_MAX || 0);
    if (method !== 'cod') return { status: 'failed', reason: 'Only Cash on Delivery is available right now.' };
    if (max && amount > max) return { status: 'failed', reason: 'For orders above Rs ' + max + ', please contact us on WhatsApp to arrange an advance payment.' };
    return { status: 'cod', transactionId: id('cod_') };
  },
  async handleWebhook() { return { ignored: true }; }
};
