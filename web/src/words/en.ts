import type { Words } from './id.ts';

type Tank = 'tank_tax' | 'tank_wages' | 'tank_free';
const tanks: Record<Tank, string> = { tank_tax: 'the tax money', tank_wages: 'the wages money', tank_free: 'the rest' };
const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

export const en: Words = {
  loading: 'Loading', retry: 'Try again', cancel: 'Cancel', skip: 'Skip to content', menu: 'Menu', mainNav: 'Main', language: 'Language',
  hours: (h, m) => `${h} h${m ? ` ${m} min` : ''}`,
  copied: 'Copied', copyFailed: 'Couldn’t copy',
  badAmount: (example) => `Write an amount like ${example}.`,
  tanks: {
    tax: { name: 'Tax', what: 'Set aside for the tax office', need: (m) => `Should hold ${m}` },
    wages: { name: 'Wages', what: 'Set aside to pay the crew', need: (m) => `Should hold ${m}` },
    free: { name: 'The rest', what: 'Belongs to the business', need: (m) => m },
  },
  status: { draft: 'Draft', sent: 'Not paid yet', part_paid: 'Part paid', paid: 'Paid', void: 'Cancelled', approved: 'Approved', run_paid: 'Paid' },
  late: (n) => `${days(n)} late`,

  home: {
    title: 'Invoices and wages for trade businesses',
    h1: 'Invoices and wages for trade businesses',
    lede: 'For owners of a small plumbing, electrical or building business with a few people on the crew. Send customers an invoice, and each payment is split straight away: tax, crew wages, and the rest for the business.',
    open: 'Open the demo', opening: 'Preparing the demo', resume: 'Continue the demo', note: 'No sign-up. The business in it is an example.',
    pays: 'A customer pays', taxInput: 'Tax, %', wagesInput: 'Wages, %', badPercent: (most) => `0 to ${most}`,
    rolesTitle: 'Who uses Talang',
    roles: {
      owner: { name: 'Business owner', does: 'Sends invoices, sees how much can be spent, and pays the crew.' },
      bookkeeper: { name: 'Bookkeeper', does: 'Writes invoices and prepares pay. The owner still approves it.' },
      crew: { name: 'Crew member', does: 'Logs hours and sees their own payslips.' },
      customer: { name: 'Customer', does: 'Opens the invoice link and pays, without an account.' },
    },
    enter: 'Open', enterAs: (role) => `Open as ${role.toLowerCase()}`,
    stepsTitle: 'How it is used, in order',
    steps: [
      ['The owner or bookkeeper', 'writes an invoice and sends its link to the customer.'],
      ['The customer', 'opens the link and pays all or part of it.'],
      ['Talang', 'splits the money into tax, wages and the rest.'],
      ['The crew', 'log their hours.'],
      ['The owner', 'pays the crew from the wages money. If there isn’t enough, Talang refuses and shows how much is missing.'],
    ],
    taxTitle: 'How much tax is it?',
    tax: [
      'You fill that in under Settings and can change it any time. This example uses 10%, the GST rate in Australia. If you aren’t registered for GST, set it to 0.',
      'The part for wages is also up to you. This example keeps 40% of the price before tax.',
      'Talang only sets the money apart. Paying the tax office is still up to you.',
    ],
  },
  footer: { maker: 'Talang is made by', api: 'API reference', fine: 'A portfolio project. The business, the people and the money are invented. This is not tax advice.' },

  shell: {
    demo: (name) => `${name}, an example business`, as: 'View as', leave: 'Leave demo',
    nav: { overview: 'Overview', hours: 'Hours and pay', invoices: 'Invoices', pay: 'Crew pay', books: 'Books', status: 'Status', settings: 'Settings' },
  },

  overview: {
    safe: (m) => `${m} can be spent`,
    lede: (paid, owed) => `${paid} came in over the last 30 days.${owed ? ` Customers still owe ${owed}.` : ''}`,
    wagesShort: (m) => `The wages money is ${m} short, so that much of the rest can’t be spent yet. It fills up when a customer pays.`,
    taxShort: (m) => `The tax money is ${m} short of the tax already collected.`,
    held: (m) => `${m} came in that no invoice was waiting for. It’s kept apart to give back.`,
    move: 'Move money',
    guideTitle: 'How to try this demo',
    guide: {
      pay: (customer) => `Pay the invoice for ${customer}, as the customer.`, payNone: 'Write an invoice, send it, and pay it as the customer.', payAction: 'Open the payment page',
      back: 'Come back here. Tax, wages and the rest have gone up.',
      crew: 'Prepare the pay, approve it, and pay the crew.', crewAction: 'Open crew pay',
      role: 'Change “View as” at the top to someone on the crew and log hours.',
      hide: 'Close these steps', show: 'How to try this demo',
    },
    todoTitle: 'What needs doing', todoNone: 'Nothing. Every invoice is sent and all pay is paid.',
    todo: {
      late: (n) => (n === 1 ? '1 invoice is past its due date' : `${n} invoices are past their due date`), lateAction: 'Send a reminder',
      draft: (customer) => `The invoice for ${customer} hasn’t been sent`, draftAction: 'Check and send',
      hours: 'Crew hours aren’t in a pay run yet', hoursAction: 'Prepare pay',
      runDraft: (n) => `Pay run ${n} is waiting for the owner’s approval`, runDraftAction: { owner: 'Check it', other: 'View' },
      runApproved: (n) => `Pay run ${n} is approved, not paid yet`, runApprovedAction: { owner: 'Pay the crew', other: 'View' },
    },
    waiting: 'Waiting for customers to pay', waitingNone: 'Every invoice is paid.', waitingNew: 'Write a new invoice',
    due: (day) => `Due ${day}`, wasDue: (day) => `Was due ${day}`,
    lately: 'Recently',
    from: 'From', to: 'To', holds: (name, m) => `${name}, holds ${m}`, sameTank: 'Choose somewhere else.', amount: 'Amount',
  },
  did: (e, money) => {
    switch (e.what) {
      case 'draft_written': return 'wrote a draft invoice';
      case 'invoice_sent': return `sent invoice ${e.number} for ${money(e.cents)}`;
      case 'invoice_voided': return `cancelled invoice ${e.number}`;
      case 'payment': return `paid ${money(e.cents)} on invoice ${e.number}${e.excessCents ? `. ${money(e.excessCents)} too much is kept to give back` : ''}`;
      case 'reminder_written': return `wrote a reminder for invoice ${e.number}, ${days(e.days)} late`;
      case 'run_prepared': return `prepared pay run ${e.number}`;
      case 'run_approved': return `approved pay run ${e.number}`;
      case 'run_paid': return `paid the crew ${money(e.cents)}`;
      case 'money_moved': return `moved ${money(e.cents)} from ${tanks[e.from as Tank]} to ${tanks[e.to as Tank]}`;
    }
  },

  invoices: {
    title: 'Invoices', add: 'New invoice', show: 'Show',
    filters: { all: 'All', waiting: 'Not paid yet', late: 'Late', drafts: 'Drafts', paid: 'Paid' },
    search: 'Search by customer or number',
    due: (day) => `Due ${day}`, notSent: 'Not sent', none: 'No invoices yet. Choose “New invoice”.', noneHere: 'Nothing matches.',
  },
  invoice: {
    title: (n) => `Invoice ${n}`, draftTitle: 'Draft invoice', all: 'All invoices',
    description: 'Description', qty: 'Qty', each: 'Each', amount: 'Amount', subtotal: 'Subtotal', tax: (p) => `Tax, ${p}`, total: 'Total', paidSoFar: 'Paid so far', left: 'Left to pay',
    customer: 'Customer', sent: 'Sent', due: 'Due', time: 'Time to pay', timeDays: (n) => `${days(n)} after sending`,
    reminder: 'A reminder is ready', copyMessage: 'Copy message', youSend: 'Paste it into a message or email. Talang doesn’t send it.',
    history: 'History', send: 'Send invoice', edit: 'Edit draft', del: 'Delete draft', openPage: 'Open the payment page', copyLink: 'Copy customer link', void: 'Cancel invoice',
    linkHelp: 'Send this link to the customer. In the demo, open it yourself and pay as the customer.',
    went: 'The money went to', willGo: 'When it’s paid, the money goes to', payments: 'Payments',
    voidTitle: (n) => `Cancel invoice ${n}?`, voidText: 'The customer will see that it was cancelled, and the sale is taken back out of the books. The number isn’t used again.', keep: 'Keep it',
    delTitle: 'Delete this draft?', delText: 'It hasn’t been sent, and it can’t be brought back.',
  },
  editor: {
    newTitle: 'New invoice', editTitle: 'Edit draft', sentTitle: 'This invoice was already sent', sentText: 'A sent invoice can’t be changed. Cancel it and write a new one.', back: 'Back to the invoice',
    customer: 'Customer', choose: 'Choose a customer', chooseError: 'Choose a customer first.', someoneNew: 'New customer',
    name: 'Customer’s name', nameError: 'Add a name.', email: 'Email (optional)',
    lines: 'Work and materials', description: 'Description', qty: 'Quantity', price: 'Price each', removeLine: (n) => `Remove line ${n}`, remove: 'Remove', check: 'This price isn’t in the message. Check it.',
    linesError: 'Every line needs a description, a quantity and a price.', addLine: 'Add a line',
    days: 'Days to pay', daysError: 'Use a number from 0 to 120.', note: 'Note to the customer (optional)',
    saveSend: 'Save and send', save: 'Save draft', noEmail: 'Sending gives the invoice a number and a link. You send that link to the customer yourself.',
    paste: 'Fill in from a message', pasteLabel: 'Paste what you wrote to the customer', example: 'Use an example', fill: 'Fill in the invoice', reading: 'Reading',
    found: (n, model) => `Found ${n} ${n === 1 ? 'line' : 'lines'}, read by ${model ? 'a language model' : 'simple rules, not AI'}. Check them before you send.`,
    foundNone: 'No prices found in that message. Fill the lines in below.',
  },
  examples: {
    IDR: 'Halo Kafe Kenanga, pekerjaan sudah selesai. 3 jam ongkos tukang @85.000, 2 stop kran 24.500 per buah, dan kran wastafel baru 310.000. Mohon dibayar dalam 7 hari.',
    AUD: 'Hi Bellbird cafe, all done today. 3 hours labour at $85/hr, 2 x isolation valve $24.50 each and a new mixer tap for $310. Please pay within 7 days.',
  },

  customer: {
    strip: 'This is the page the customer sees.', stripBack: 'Back to the app',
    missing: 'This invoice isn’t here', missingText: 'Check that you have the whole link, or ask the business to send it again.',
    title: (n) => `Invoice ${n}`, titleNone: 'Invoice', paid: 'Paid, thank you', void: 'This invoice was cancelled', toPay: (m) => `${m} to pay`,
    about: (n, customer) => `Invoice ${n} for ${customer}`, due: (d) => `due ${d}`, sent: (d) => `sent ${d}`,
    nothing: 'There’s nothing to pay.', made: 'Made with Talang, a portfolio project', by: 'by', fine: 'The business is invented and no real money moves.',
    how: 'How much to pay', all: (m) => `All of it, ${m}`, part: 'Part of it', amount: 'Amount', only: (m) => `Only ${m} is left to pay.`, least: (m) => `The smallest payment is ${m}.`,
    opening: 'Opening the payment page', pay: (m) => `Pay ${m}`,
    close: 'Close', failed: 'The payment didn’t go through. Nothing was charged.', received: (m) => `${m} received.`,
    confirming: 'Confirming your payment.', slow: 'This is taking longer than usual. Don’t pay again: your payment will show here once it’s confirmed.',
  },

  hoursPage: {
    title: 'Hours and pay', earned: (m) => `You’ve earned about ${m}`, none: 'All your hours are paid',
    earnedText: (h, rate) => `For ${h} at ${rate} an hour. It’s paid with the next pay run.`, noneText: 'Log your next day below.',
    log: 'Log hours', day: 'Day', hours: 'Hours', hoursError: (example) => `Write hours like ${example}.`, note: 'What you worked on (optional)', save: 'Log hours',
    payslips: 'Payslips', upTo: (d) => `Up to ${d}`, line: (h, rate) => `${h} at ${rate}`, withheld: 'Tax held back', net: 'Take-home', slipsNone: 'Your first payslip shows up after the first pay run is paid.',
    list: 'Your hours', listNone: 'No hours logged yet.', locked: 'In a pay run', remove: 'Remove', removeLabel: (h, d) => `Remove ${h} on ${d}`,
  },
  pay: {
    title: 'Crew pay', holds: (m) => `The wages money holds ${m}.`,
    name: 'Name', hours: 'Hours', rate: 'Per hour', gross: 'Earned', withheld: 'Tax held back', net: 'Take-home', total: 'Total',
    unpaid: 'Hours not paid yet', upTo: 'Include hours up to', prepare: 'Prepare pay run', unpaidNone: 'None. New hours show up here when the crew log them.',
    runs: 'Pay runs', runsNone: 'No pay runs yet.', run: (n) => `Pay run ${n}`, runInfo: (d, n) => `Hours up to ${d}, ${n} ${n === 1 ? 'person' : 'people'}`,
  },
  run: {
    all: 'All crew pay', by: (d, who) => `Hours up to ${d}, prepared by ${who}`, approvedBy: (who) => `, approved by ${who}`, paidAt: (at) => `, paid ${at}`,
    takes: (need, have) => `Paid from the wages money: needs ${need}, holds ${have}.`, parts: (net, tax) => `${net} goes to the crew and ${tax} to the tax money.`,
    short: 'Wait for a customer to pay, or', shortLink: 'move money to Wages', shortEnd: 'The pay run stays approved.',
    approve: 'Approve', pay: 'Pay the crew', discard: 'Delete this pay run', ownerOnly: { draft: 'Waiting for the owner to approve it.', approved: 'Waiting for the owner to pay it.' },
  },
  books: {
    title: 'Books', lede: 'All money that came in, went out or moved. Entries are never changed; a mistake is corrected with a new one.',
    has: 'What the business has', owes: 'What it owes', earned: 'Earned and spent', entries: 'Entries', account: 'Account', debit: 'Debit', credit: 'Credit', older: 'Show older entries',
    accounts: {
      tank_tax: 'Tax money', tank_wages: 'Wages money', tank_free: 'The rest', held: 'Kept to give back', receivable: 'Owed by customers',
      tax_owed: 'Tax owed', wages_owed: 'Wages owed', customer_credit: 'Owed back to customers', sales: 'Sales', wages_expense: 'Wages cost',
    },
    kinds: { invoice_sent: 'Invoice sent', invoice_void: 'Invoice cancelled', payment: 'Invoice payment', payrun_approved: 'Pay approved', payrun_paid: 'Crew paid', move: 'Money moved' },
  },
  settings: {
    title: 'Settings', tax: 'Sales tax, %', taxHint: { IDR: 'This example uses Indonesian VAT, 11%. Set 0 if you don’t charge it. Sent invoices don’t change.', AUD: 'This example uses Australian GST, 10%. Not registered for GST? Set 0. Sent invoices don’t change.' },
    wages: 'Part for wages, %', wagesHint: 'Taken from each payment after the tax. Match it to what your crew costs.', range: (most) => `Use a number from 0 to ${most}.`,
    preview: (m) => `An invoice for ${m} of work would be split into`,
    reminders: 'Write reminders for late invoices', remindersHint: 'After 1, 7 and 14 days. You copy and send them yourself.', save: 'Save settings', saved: 'Saved',
  },
  statusPage: {
    title: 'Status', good: 'Everything is working', bad: 'Something needs attention', lede: 'Checked again every five seconds.',
    booksOk: 'The books add up', booksBad: 'The books don’t add up', booksText: (n, m) => `${n} entries added up from scratch: ${m} on both sides, and every balance matches.`, booksWrong: (names) => `These balances don’t match their entries: ${names}.`,
    dbOk: 'Database answers', dbBad: 'Database isn’t answering', kranOk: 'Payment service answers', kranBad: 'Payment service isn’t answering', kranText: 'Customers can’t pay right now. Payments already made are recorded once it’s back.',
    readerModel: 'Messages are read by a language model', readerRules: 'Messages are read by simple rules', readerModelText: 'If it fails, simple rules take over.', readerRulesText: 'No language model is connected.',
    notices: 'Notices from the payment service', noticesNone: 'None yet. Pay an invoice as the customer and its notice shows up here.',
    outcomes: { recorded: 'Recorded', already_recorded: 'Already recorded', mismatch: 'Wrong amount, not recorded', unknown_checkout: 'Unknown, not recorded' },
    arrived: (n) => (n === 1 ? 'Arrived once' : `Arrived ${n} times, counted once`),
    jobs: 'Background tasks', kinds: { 'checkout.check': 'Check how a payment ended', 'reminders.scan': 'Look for late invoices', 'demo.cleanup': 'Clean up old demos' },
    states: { waiting: 'Waiting', running: 'Running', done: 'Done', dead: 'Gave up' }, next: (at) => `Next at ${at}`, last: (e) => `. Last problem: ${e}`, attempt: (n) => `, try ${n} of 5`,
  },
  reference: { title: 'API reference', start: 'Start', lede: 'Made from the same list the server runs on. Money is in the currency’s smallest coin, quantities in hundredths and rates in hundredths of a percent.', also: 'Open in OpenAPI format' },
  notFound: { title: 'Page not found', h1: 'There’s no page here', text: 'The address may be mistyped, or the demo it belonged to has expired.', home: 'Go to the start' },

  errors: {
    offline: () => 'Talang can’t be reached. Check your connection and try again.',
    unexpected: () => 'Talang isn’t answering properly. Try again in a minute.',
    too_large: (d, money) => `An invoice can be at most ${money(d.mostCents)}.`,
    tank_short: (d, money) => `Not enough: ${tanks[d.account as Tank] ?? 'it'} is ${money(d.shortCents)} short. Nothing was moved.`,
    too_much: (d, money) => `Only ${money(d.remainingCents)} is left to pay.`, too_little: (d, money) => `The smallest payment is ${money(d.leastCents)}.`,
  },
};
