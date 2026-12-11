# Design: Broadcast

CrimeWeb has one look, **Broadcast**, chosen from three candidates (Newsroom, Case file, Broadcast): a late-night broadcast. Deep black, one broadcast red, condensed caps for anything that is "on screen", and the system sans for reading. The public landing page introduced the full set of motifs; the signed-in app uses the same palette, type and pieces, so the character carries from the front door into the daily tool.

## Principles

- **Black, in both colour schemes.** The page is `#0a0a0a` whatever the system asks for. There is no light mode and no toggle.
- **Red means something.** Broadcast red is for exactly three things: _covered before_ (the stamp, and its tags), _live_ (aired tonight, the ON AIR light), and the _primary action_ on a screen. Program chips carry each program's own colour. Everything else is ink on black.
- **Character as accents.** Stamps, tape, the monitor and the chyron are used where they mean something, not on every row: a list stays a calm, dense list with one stamp per covered-before row.
- **AA everywhere.** Body and muted text are at least 4.5:1 on black and on panels. Small red text uses `--red-text`, never the brand red. Every program chip's text is AA on its fill, and the unit suite checks that.
- **Motion is optional.** The ticker, the blinking dots, the monitor flicker, the landing page's roll bar and the scanlines all stop or disappear under `prefers-reduced-motion`.
- **Fast and simple.** One self-hosted web font, Barlow Condensed 600 (OFL, latin subset). No images in the UI; the colour bars, tape and frames are CSS.

## Tokens (`src/styles.css`)

Components use these tokens, never raw colours. Tailwind sees them as `paper`, `surface`, `surface-2`, `rule`, `ink`, `ink-2`, `ink-3`, `red`, `red-text` and `same`.

| Token                         | Value                | Means                                                      |
| ----------------------------- | -------------------- | ---------------------------------------------------------- |
| `--black`                     | `#0a0a0a`            | The page                                                   |
| `--panel`, `--panel-2`        | `#121111`, `#181616` | Cards, the open coverage record, chips                     |
| `--line`, `--line-2`          | `#2a2626`, `#5d5853` | Hairlines; outlines of neutral stamps and ghost buttons    |
| `--ink`, `--ink-2`, `--ink-3` | `#f5f2ee` …          | Text: primary, secondary, muted                            |
| `--red`                       | `#e10600`            | Fills, rules, large type, the primary button (white 4.9:1) |
| `--red-text`                  | `#ff4a3d`            | Small red text: the stamp, kickers, timecodes              |
| `--same-fg`, `--same-line`    | `#ffb3ab`, red 50%   | The same program again, marked ↻                           |
| `--display`                   | Barlow Condensed 600 | Wordmark, titles, program chips, stamps, buttons, chyron   |
| `--mono`                      | system monospace     | Timecodes, air dates, counts                               |
| `--bar-h`                     | 56px (52px < 640px)  | The sticky bar's height; day slates stick under it         |

## The pieces (`src/components/broadcast.tsx`)

Shared by the landing page and the app. Styles are the "Shared broadcast components" block of `styles.css`.

| Piece                   | Class                                            | Used for                                                                                            |
| ----------------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `Brand`, `BrandMark`    | `.brand`, `.brand-mark`                          | The wordmark with the crossed-tape mark (the favicon's geometry)                                    |
| The bar                 | `.bar`                                           | The sticky top bar, on the landing page and in the app                                              |
| ON AIR light            | `.onair-light`, `.is-live`                       | In the app's bar: lit when something aired tonight (below)                                          |
| `RecDot`                | `.rec-dot`                                       | The blinking recording dot                                                                          |
| Buttons                 | `.btn`, `.btn-primary`                           | Condensed caps; red only for the screen's primary action. `.btn-lg`, `.btn-sm`                      |
| Kicker, titles          | `.kicker`, `.page-title`                         | A red rule and tracked caps above a big condensed title                                             |
| `Stamp`                 | `.stamp`                                         | **Covered before**: a tilted red rubber stamp. `size="sm"` in lists, `"lg"` on a case page          |
| `FirstStamp`            | `.first-stamp`                                   | **First time covered**: the stamp's shape, neutral                                                  |
| Coverage chips          | `.cov-chip`, `.cov-chip-same`                    | Who told it before, and when; ↻ for the same program                                                |
| Tags                    | `.tag`, `.tag-before`, `.tag-same`, `.tag-muted` | Small labels on a line of meta (first coverage, revisit, unconfirmed)                               |
| `AiredTonight`, `OnAir` | `.aired-tonight`, `.live-dot`                    | An episode that aired today                                                                         |
| `Monitor`, `Timecode`   | `.monitor`, `.timecode`                          | A framed screen with corner marks and a running timecode: the landing sample, sign-in, account, 404 |
| `Chyron`                | `.chyron`, `.ticker`                             | A lower third: a red bug and a ticker. Landing (programs watched) and Latest (just aired)           |
| `Exhibit`               | `.exhibit`                                       | An evidence tag. Landing steps, Latest's rundown, a case's coverage record, Fix's duplicate pairs   |
| `Tape`                  | `.tape`                                          | One red band of tape. Landing and the 404/error page only                                           |
| `ColourBars`            | `.bars`                                          | No signal: the 404 and error page                                                                   |
| Slate                   | `.slate`                                         | A small reversed label ("Sample", "Off air")                                                        |

## In the app

- **Latest** is the rundown: a kicker and title, a _Just aired_ chyron of the newest episodes, then the days. Each day is a sticky slate with its date as a timecode; today is a red **Tonight** bug. Each airing is a program chip, the live dot if it aired tonight, the episode title, the case line, and its stamp with the programs that told it before (↻ first). On wide screens a rail holds the rundown's tallies and the program filter; on small screens the filter is a strip of chips. A program's page is Latest filtered to it.
- **A case** is a case file: the title, a large Covered before stamp when it has been told more than once, an Exhibit A coverage record, and every telling on a time line.
- **Search**, **Fix** and the **account** use the same titles, sections, entries and buttons. Fix's duplicate pairs are two exhibits side by side.
- **States.** Loading is _Stand by_ with the recording dot. Empty is a dashed _Off air_ slate. Not found and errors are _No signal_: colour bars on a monitor and one band of tape.

## The ON AIR light

The app's bar has a studio light. It is lit, with a blinking dot, when an episode aired **today**, which means US Eastern time, where these programs' air dates live (`airToday` in `src/lib/dates.ts`). The bar reads no data: Latest records how many aired today in `sessionStorage` (a date and a number, nothing about the reader; `recordOnAir` and `useOnAir`), so the light is unlit until Latest has been seen in the tab. On small screens the light is replaced by a dot on the Latest tab. The light links to Latest.

## Program chips (`src/lib/programs.ts`)

Every program is shown as a `<Program>` chip: condensed caps on the program's own fill. The colours hint at each show's on-air palette without copying any logo: Dateline blue, 20/20 navy and gold, 48 Hours red, Snapped magenta, The First 48 burnt orange, Forensic Files teal. Spin-offs keep their family's colour in a different shade.

- Every program Latest lists (curated, episode scope) has its own entry. A unit test fails if one is missing.
- Anything else, such as a docuseries or a discovered show, gets a colour from `FALLBACK_PALETTE`, picked by a stable hash of its name. So it always looks the same.
- "Film" (each documentary film on the case page) is a neutral zinc.

**To add a program colour:** add `"Exact Source name": { bg, fg }` to `PROGRAM_COLOURS`, using the name as it appears in the catalogue. Then run `bun run test:unit`, which fails if the text on the fill is below 4.5:1. Choose a fill dark enough for white text, or pair a deep fill with a light accent, as 20/20 does with gold. Chips sit on black, so very dark fills need a light `fg`.

## Icons

The mark is two crossed strips of red crime-scene tape on black. `scripts/icons/make-icons.mjs` holds both drawings and renders everything from them:

- **Small** (`public/favicon.svg`, and the 16/32/48px `favicon.ico` and `icon-32.png`): 45° strips with bold stripes square to the pixel grid, no text, so it stays crisp in a tab.
- **Large** (`scripts/icons/crimeweb-icon.svg`, rendered to `apple-touch-icon.png` 180, `icon-192.png`, `icon-512.png`): "CRIMEWEB" printed on the top strip, text-like hatching on the one beneath. `icon-maskable-512.png` shrinks the art into the 80% safe zone.

The PNGs are committed; re-run the script when the mark changes (see its header for how). The header's `BrandMark` draws the small geometry inline. The manifest's theme and background are `#0a0a0a`.

## The public landing page

Signed out, `/` is a landing page (`src/components/Landing.tsx`; the landing block at the end of `src/styles.css`) instead of a redirect to sign-in. Signed in, `/` is Latest.

- **Sample data only.** The feed on the page is invented and says so. A signed-out request reads nothing from the case graph.
- **A little louder than the app.** A huge headline, a roll bar over the scanlines, and a flickering monitor. Everything else is the shared pieces above.
- **Link previews.** `og:*` and `twitter:*` tags are built from the request's origin (`src/lib/origin.ts`), so they are absolute on every host the Worker answers. The image is `public/og.png` (1200×630), rendered from `scripts/og-image.html`.
