(() => {
  const panel = document.querySelector('#checkout');
  const status = document.querySelector('#pay-status');
  const pay = document.querySelector('#pay');
  const check = document.querySelector('#check');
  const csrf = document.querySelector('#payment-csrf').value;
  const url = '/api/mobile/postings/' + panel.dataset.ref + '/';
  let sdk;
  function loadCheckout() {
    if (window.Razorpay) return Promise.resolve();
    if (!sdk) sdk = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = resolve;
      script.onerror = () => {
        sdk = null;
        reject(Error('Razorpay could not load. Check your connection and retry.'));
      };
      document.head.append(script);
    });
    return sdk;
  }
  function busy(value) {
    pay.disabled = check.disabled = value;
    panel.setAttribute('aria-busy', String(value));
  }
  async function call(action, fields = {}) {
    const response = await fetch(url + action, {
      method:'POST', body:new URLSearchParams({...fields,csrf_token:csrf}),
      headers:{Accept:'application/json'}, credentials:'same-origin', cache:'no-store'
    });
    const result = await response.json();
    if (!response.ok) throw Error(result.error || 'Please retry.');
    return result;
  }
  async function update(action, receipt) {
    busy(true);
    status.textContent = action === 'start' ? 'Opening Razorpay…' : 'Checking with Razorpay…';
    try {
      if (action === 'start') await loadCheckout();
      const result = await call(action, receipt);
      if (result.state === 'published' && result.id) {
        status.textContent = 'Payment confirmed. Opening your job…';
        window.location.replace('/job-posting?listing=' + result.id + '#job-' + result.id);
        return;
      }
      if (action === 'start' && result.gateway) {
        let handled = false;
        const finish = (action, receipt) => {
          if (handled) return;
          handled = true;
          update(action, receipt);
        };
        const checkout = new window.Razorpay({
          ...result.gateway,
          handler: ({razorpay_payment_id, razorpay_order_id, razorpay_signature}) =>
            finish('verify', {razorpay_payment_id, razorpay_order_id, razorpay_signature}),
          modal: {ondismiss: () => finish('check')}
        });
        checkout.open();
        return;
      }
      status.textContent = 'Payment is unconfirmed. If you paid, wait a moment and check again before retrying.';
    } catch (err) {
      status.textContent = err.name === 'Error' ? err.message :
        'The connection was interrupted. Your draft is saved. Check payment status before retrying.';
    }
    busy(false);
  }
  pay.onclick = () => update('start');
  check.onclick = () => update('check');
  if (panel.dataset.state === 'pending') update('check');
  else busy(false);
})();
