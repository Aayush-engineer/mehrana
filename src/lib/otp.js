// OTP_PROVIDER=mock (prints the code, development only) or msg91.
// msg91 needs MSG91_AUTHKEY and MSG91_TEMPLATE_ID (a DLT-approved OTP template).
const name = process.env.OTP_PROVIDER || 'mock';
module.exports = {
  name,
  async send(phone, code) {
    if (name === 'mock') { console.log(`[OTP] code for ${phone}: ${code}`); return; }
    if (name === 'msg91') {
      const key = process.env.MSG91_AUTHKEY, tpl = process.env.MSG91_TEMPLATE_ID;
      if (!key || !tpl) throw new Error('MSG91_AUTHKEY and MSG91_TEMPLATE_ID are not set');
      const url = 'https://control.msg91.com/api/v5/otp?' + new URLSearchParams({ template_id: tpl, mobile: '91' + phone, otp: code, otp_expiry: '5' });
      const r = await fetch(url, { method: 'POST', headers: { authkey: key, 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(8000) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.type === 'error') throw new Error('MSG91 error: ' + (j.message || r.status)); // never log the code
      return;
    }
    throw new Error('OTP provider "' + name + '" is not set up.');
  }
};
