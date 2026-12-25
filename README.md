# Talang

Invoices and wages for small trade businesses, in Indonesian and English. The owner sends a customer an invoice, the customer pays through a link, and Talang splits the money straight away into three tanks: tax, crew wages, and the rest for the business. The owner decides the percentages.

"Talang" is Indonesian for a roof gutter. It catches what comes down and leads it to the right place.

A portfolio project by **Vivaldi Rasyid**, built with MongoDB, Express, React and Node.js, in TypeScript. You can reach me on [LinkedIn](https://www.linkedin.com/in/mvivaldirasyid/). The business, the people and the money in it are invented.

**Live demo:** https://talangporto.vercel.app (choose **Open the demo**, no account needed)

## Run it

You need [Docker](https://www.docker.com/products/docker-desktop/).

```
docker compose up --build
```

Open http://localhost:3200 and choose **Open the demo**. There is no sign-up. Every visitor gets a private copy of an example plumbing business, deleted after a day: one in rupiah if they read Indonesian, one in Australian dollars if they read English.

Five minutes that show the most:

1. Prepare and approve pay for the crew, then try to pay it. Talang refuses, because the wages tank is short.
2. Open the overdue invoice as the customer and pay it. On the payment page, choose to send the notice **twice**, or to **lose** it.
3. Go back and watch the tanks. Now the crew can be paid.
4. Open **Status** to see what happened to that notice, and the books being added up from scratch.
5. Switch **View as** to the bookkeeper, then to someone on the crew.
6. Open **Settings** and change the tax percentage. New invoices use it, sent ones keep theirs.

To work on the code, with Node 24 or newer: `npm install`, then `npm run dev`.

| Command | What it does |
| --- | --- |
| `npm test` | All tests, against a real MongoDB (`npm run db` starts one) |
| `npm run smoke` | Walks through the story above over HTTP, against a running system |
| `npm run typecheck` | TypeScript |

## How it is put together

```mermaid
flowchart LR
  owner([Owner, bookkeeper, crew]) --> web[React app]
  customer([Customer with a link]) --> web
  web -->|JSON API| talang[Talang<br/>Express]
  talang --> db[(MongoDB<br/>talang)]
  worker[Background worker] --> db
  talang -->|create checkout, ask for result| kran[Kran<br/>pretend payment service]
  kran -->|signed notice| talang
  kran --> kdb[(MongoDB<br/>kran)]
  customer --> kran
```

| Folder | |
| --- | --- |
| `server/` | The API, the ledger and the background worker |
| `kran/` | The payment service. Its own database, and no code shared with `server/` |
| `web/` | The React app |
| `api/` | The same two programs as one function, for the online demo on Vercel |
| `shared/` | Money, dates and permissions, used by both the server and the app |

Why it looks the way it does is in [DESIGN.md](DESIGN.md).

## Decisions worth explaining

**The ledger is the truth.** Every movement of money is a double-entry record ([`server/ledger.ts`](server/ledger.ts)). Balances are stored next to it for speed and change in the same transaction. The status page adds up every entry from the beginning and compares. Entries are never edited: voiding an invoice writes the opposite entry.

**Rules about money live in more than one place, on purpose.** A tank can't go below zero because the update that takes money out only matches if there is enough. If that code were wrong, a MongoDB validator would still refuse the document. The same goes for entries that don't balance and for amounts that aren't whole cents.

**A payment is recorded once, however often it is reported.** Payment companies deliver notices late, twice, or not at all. The payment's own id is the primary key, so a second copy has nowhere to go, even if both arrive at the same moment. A background job asks Kran about any checkout that stays silent.

**Money that has arrived is always booked.** If two people pay the same invoice at once, refusing the second payment would only hide it. The extra is held in a separate account, to give back.

**Tax is worked out from the running total.** Rounding each part payment separately can lose a cent. Taking the difference between "tax so far" before and after always ends at exactly the tax on the invoice. A test tries thousands of random splits.

**Access is declared, not remembered.** Every endpoint has to name who may use it, or it doesn't compile ([`server/routes.ts`](server/routes.ts)). The tests go through that same list and try each endpoint as each role, and the API reference is made from it.

**The server sends facts, the app writes the sentences.** Refusals carry a code and the amounts, and the activity list stores what happened instead of a sentence, so the same record reads correctly in both languages. A test checks that every refusal has its Indonesian text.

**An amount is a whole number of the smallest coin.** That is a cent in dollars and one rupiah in rupiah, so the same arithmetic works for both ([`shared/money.ts`](shared/money.ts)).

**Two services, not ten.** Kran is separate because a payment company really is someone else's system, with its own data and its own failures. Splitting invoices from pay would have traded one database transaction for a distributed one, with nothing gained at this size.

**The job queue is a MongoDB collection.** Jobs are leased, retried with growing pauses, and marked as given up after five tries, with a button to restart them. It costs no extra infrastructure. With thousands of jobs a minute I would move to a real queue such as SQS.

**The model suggests, a person decides.** Reading a pasted message can use a language model. Its answer is checked against a schema, any price that isn't in the original message is flagged, and nothing is saved until someone presses the button. If the model fails or none is connected, plain rules do the reading, and the app says so.

### Limits I know about

- All payments of one business update the same few balance documents, so they queue behind each other. That is fine for a small business and wrong for a marketplace.
- Permissions are fixed per role. There are no custom roles.
- Lists load up to 300 invoices without paging.

## Putting it online

The online demo runs on Vercel, with MongoDB Atlas. Both have a free plan.

1. Import the repository in Vercel. `vercel.json` holds the build settings.
2. In the project, open **Storage** and add **MongoDB Atlas**. That sets `MONGODB_URI`, the only setting it needs. Keep `regions` in `vercel.json` next to the database: the log line `talang is up` names both.
3. Deploy again, then check it with `npm run smoke -- https://your-address`.

Vercel has no process that keeps running, so there each visit also does the background work that is due. To run the two programs separately instead, use the image and the settings in `.env.example`.

## What is tested

The tests use a real MongoDB, because transactions can't be tested against a fake. Among other things: ten copies of one payment at once, five clicks on "Pay the crew", ten transfers racing for a tank that has room for four, a crash halfway through a transaction, notices that are doubled, lost, forged or stale, a payment service that is down, a worker that dies during a job, every endpoint as every role, and one business trying to reach another's data.

CI runs them on each push. It also builds the image, starts the whole system and walks through the main story.

## What is still a demo

- **Payments are pretend.** Kran moves no money and asks for no card. A real provider would replace `server/kran-client.ts` and the webhook format. Refunds aren't built: money to give back is only held.
- **It isn't tax or payroll software.** Tax rates are settings, not the rules of any country: the examples start at 11% for Indonesia and 10% for Australia, and a business that doesn't charge tax sets 0. There is no superannuation, leave or overtime, and paying the tax office isn't recorded.
- **There are no accounts.** The demo is the only way in, so there are no passwords, invitations or password resets. Sessions, roles and separation between businesses are real.
- **Nothing is emailed.** Talang writes reminders, and you copy and send them.
- **The language model is optional and off by default.** Its code is tested against a stand-in server, not a live model.
- **It hasn't run on AWS.** The image is an ordinary container with health checks, settings from the environment and a clean shutdown, so a container service should take it. I haven't proven that here.
