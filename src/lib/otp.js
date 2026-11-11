// Swap provider with OTP_PROVIDER. The default is a dummy that prints the code in your terminal.
const name = process.env.OTP_PROVIDER || 'mock';
module.exports = {
  name,
  async send(phone, code) {
    if (name === 'mock') { console.log(`[OTP] code for ${phone}: ${code}`); return; }
    // FUTURE: call your SMS or WhatsApp provider (MSG91, Twilio...) here.
    throw new Error('OTP provider "' + name + '" is not set up yet.');
  }
};