const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const shell = (title: string, body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)}</title><style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:start center;padding:clamp(1rem,8vh,5rem) 1rem;background:#f2f2f5;color:#1d1b2e;font:400 1rem/1.5 system-ui,sans-serif}
main{width:min(26rem,100%);background:#fff;border:1px solid #d9d8e2;border-radius:14px;padding:1.5rem}
p{margin:0 0 .75rem}h1{font-size:2.2rem;line-height:1.1;margin:.2rem 0 1.25rem;font-variant-numeric:tabular-nums}.who{font-weight:700;color:#4b3fa3}.soft{color:#5b586e;font-size:.92rem}
fieldset{border:1px solid #d9d8e2;border-radius:10px;margin:0 0 1.25rem;padding:.75rem 1rem}legend{font-weight:600;padding:0 .3rem}label{display:flex;gap:.6rem;padding:.4rem 0;align-items:baseline;cursor:pointer}
button,a.b{display:block;width:100%;min-height:48px;padding:.7rem;border-radius:10px;border:1px solid #4b3fa3;background:#4b3fa3;color:#fff;font:600 1rem/1.4 system-ui,sans-serif;cursor:pointer;text-align:center;text-decoration:none}
button+button{margin-top:.6rem;background:#fff;color:#4b3fa3}:focus-visible{outline:3px solid #b9b0ff;outline-offset:2px}</style></head><body><main>${body}</main></body></html>`;

export const checkoutPage = (c: { amountCents: number; currency: string; description: string }) => {
  const amount = new Intl.NumberFormat('en-AU', { style: 'currency', currency: c.currency, currencyDisplay: 'narrowSymbol' }).format(c.amountCents / 100);
  return shell(`Pay ${amount}`, `<p class="who">Kran test payments</p><p>${escape(c.description)}</p><h1>${amount}</h1>
<p class="soft">This is a pretend payment service. No card is needed and no money moves.</p>
<form method="post"><fieldset><legend>How should Talang hear about it?</legend>
<label><input type="radio" name="notice" value="once" checked><span>Send one notice, as usual</span></label>
<label><input type="radio" name="notice" value="twice"><span>Send the notice twice. It must count once</span></label>
<label><input type="radio" name="notice" value="lost"><span>Lose the notice. Talang has to ask</span></label></fieldset>
<button name="action" value="approve">Pay ${amount}</button><button name="action" value="decline">Decline the payment</button></form>`);
};

export const messagePage = (message: string, returnUrl: string | null) =>
  shell(message, `<p class="who">Kran test payments</p><p>${escape(message)}</p>${returnUrl ? `<a class="b" href="${escape(returnUrl)}">Back to the invoice</a>` : ''}`);
