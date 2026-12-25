# Design

Who it is for: the owner of a small plumbing or building business, often on a phone, outside, between jobs. The question on their mind is how much of the money in the bank they can spend.

Energy 3 on the first page and 1 inside the app. Rhythm 2. Motion 1.

## The idea

Talang is a gutter: money comes down one pipe and is led to the right place. So the interface is a pipe drawing. A black main runs along the top of every page. On the first page and the overview a branch drops from it, passes the heading, and feeds three tanks.

The drawing is also the chart. Each branch is as long as the money in it, all three on one scale. Money that should be there and isn't is drawn as a dashed length of pipe.

## Saying what it is

People who opened the first version couldn't tell what it was for, so clarity comes before everything else.

- The first page says what Talang does and for whom, then shows one payment being split. The tax and wages percentages in that example can be edited, because they are settings and not fixed rates.
- Below it: who uses Talang, each with a button that opens the demo as that person, then the order in which things are done.
- Each tank has a plain name and one line on what the money is for: tax, wages, the rest.
- The overview answers three questions in order: how much can be spent, how to try the demo, what needs doing. Every item under "What needs doing" has a button that starts it.
- A refusal says how much is missing and what to do about it.
- Labels name the thing. There are no slogans.

## Two languages

Indonesian and English live side by side in `web/src/words/`. The first visit follows the browser's language and time zone, and the switch is always on screen. Each language has its own example business, one in rupiah and one in Australian dollars. Changing the language later changes the words, never the money.

## Colour

Everything is black on white, except the money. The three colours follow the way real pipes are marked.

| | Hex | On a real pipe | In Talang |
| --- | --- | --- | --- |
| Lilac | `#a58be0` | Recycled water. Don't drink it | Tax. Not yours to spend |
| Yellow | `#ffbf1f` | Gas | Wages |
| Blue | `#1f7ae0` | Drinking water | The rest, for the business |
| Ink | `#14161f` | Black poly pipe | Text, buttons, the main |

- The three money colours are never used for anything else: no blue links, no yellow warnings.
- Lilac and yellow are too pale to stand out on white by themselves, so every filled pipe has a black outline, and every colour has its name next to it.
- Red and green only appear with words that say the same thing.
- There is one theme, a light one, because the page is read outdoors.

## Type

Funnel Display for headings and amounts, Funnel Sans for the rest. The letters narrow and widen where strokes meet, a little like pipe joints, and the figures stay clear at large sizes.

## Shape and space

- Corners are square, like cut pipe. Only the elbow where the main turns is round.
- No shadows and no cards. Space and thin lines do the grouping. A black frame means a document: the invoice.
- What exists only because this is a demo, such as switching between people or looking at the customer's page, sits in a grey strip above the product.

## Motion

Pipes change length when an amount changes, and on the first page the example fills once. Nothing else moves, and nothing moves for people who ask for less motion.
