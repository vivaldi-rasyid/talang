const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const shell = (title: string, body: string, lang: PageLang) => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)}</title><style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:start center;padding:clamp(1rem,8vh,5rem) 1rem;background:#dfe7e1;color:#16211b;font:400 1rem/1.5 system-ui,sans-serif}
main{width:min(26rem,100%);background:#fff;border:1px solid #b9c7bd;border-radius:0;padding:1.5rem}
p{margin:0 0 .75rem}h1{font-size:2.2rem;line-height:1.1;margin:.2rem 0 1.25rem;font-variant-numeric:tabular-nums}.who{font-weight:700;color:#0c5a3c}.soft{color:#4c5c52;font-size:.92rem}
fieldset{border:1px solid #b9c7bd;border-radius:0;margin:0 0 1.25rem;padding:.75rem 1rem}legend{font-weight:600;padding:0 .3rem}label{display:flex;gap:.6rem;padding:.4rem 0;align-items:baseline;cursor:pointer}
button,a.b{display:block;width:100%;min-height:48px;padding:.7rem;border-radius:0;border:1px solid #0c5a3c;background:#0c5a3c;color:#fff;font:600 1rem/1.4 system-ui,sans-serif;cursor:pointer;text-align:center;text-decoration:none}
button+button{margin-top:.6rem;background:#fff;color:#0c5a3c}:focus-visible{outline:3px solid #e0a800;outline-offset:2px}</style></head><body><main>${body}</main></body></html>`;

export type PageLang = 'id' | 'en';
export const pageWords = {
  id: {
    who: 'Kran, layanan pembayaran bohongan', soft: 'Tidak perlu kartu dan tidak ada uang yang berpindah.', pay: (amount: string) => `Bayar ${amount}`, decline: 'Tolak pembayaran',
    legend: 'Cara Kran memberi tahu Talang', once: 'Sekali, seperti biasa', twice: 'Dua kali. Talang harus mencatatnya sekali saja', lost: 'Tidak memberi tahu. Talang harus bertanya sendiri',
    back: 'Kembali ke tagihan', missing: 'Halaman pembayaran ini tidak ada.', alreadyPaid: 'Ini sudah dibayar.', closed: 'Halaman pembayaran ini sudah ditutup.',
  },
  en: {
    who: 'Kran, a pretend payment service', soft: 'No card is needed and no money moves.', pay: (amount: string) => `Pay ${amount}`, decline: 'Decline the payment',
    legend: 'How Kran tells Talang', once: 'Once, as usual', twice: 'Twice. Talang must count it once', lost: 'Not at all. Talang has to ask',
    back: 'Back to the invoice', missing: 'This payment page doesn’t exist.', alreadyPaid: 'This was already paid.', closed: 'This payment page is closed.',
  },
};

/** Amounts come in the smallest coin. Rupiah has none smaller than itself. */
const money = (cents: number, currency: string) => (currency === 'IDR'
  ? new Intl.NumberFormat('id-ID', { style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(cents)
  : new Intl.NumberFormat('en-AU', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(cents / 100));

export const checkoutPage = (c: { amountCents: number; currency: string; description: string }, lang: PageLang) => {
  const w = pageWords[lang];
  const amount = money(c.amountCents, c.currency);
  return shell(w.pay(amount), `<p class="who">${w.who}</p><p>${escape(c.description)}</p><h1>${amount}</h1>
<p class="soft">${w.soft}</p>
<form method="post"><fieldset><legend>${w.legend}</legend>
<label><input type="radio" name="notice" value="once" checked><span>${w.once}</span></label>
<label><input type="radio" name="notice" value="twice"><span>${w.twice}</span></label>
<label><input type="radio" name="notice" value="lost"><span>${w.lost}</span></label></fieldset>
<button name="action" value="approve">${w.pay(amount)}</button><button name="action" value="decline">${w.decline}</button></form>`, lang);
};

export const messagePage = (message: string, returnUrl: string | null, lang: PageLang) =>
  shell(message, `<p class="who">${pageWords[lang].who}</p><p>${escape(message)}</p>${returnUrl ? `<a class="b" href="${escape(returnUrl)}">${pageWords[lang].back}</a>` : ''}`, lang);
