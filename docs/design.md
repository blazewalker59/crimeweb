# Design: Broadcast

CrimeWeb has one look, **Broadcast**, chosen from three candidates (Newsroom, Case file, Broadcast). It is a clean, dark-first screen. Each program carries its own colour, the way a network carries its brand, and colour otherwise means only one thing: whether a case has been covered before.

## Principles

- **Dark first, light too.** The default is dark. Light applies when the system asks for it (`prefers-color-scheme: light`). There is no in-app toggle.
- **Colour has two jobs.** Program chips say _who_ aired an episode. The badges say _whether the case is new_. Nothing else is coloured.
- **AA everywhere.** Body and muted text are at least 4.5:1 on both page and surface, in both modes. So is every chip's text on its fill, and the unit suite checks that.
- **Fast and simple.** One self-hosted web font, Barlow Condensed 600 (OFL, latin subset), for program names, page titles and the wordmark. Everything else is the system sans. No images and no animation.

## Tokens (`src/styles.css`)

Components use semantic tokens, never raw colours. `:root` sets them for dark, and a `prefers-color-scheme: light` block overrides them for light.

| Token                      | Means                                            |
| -------------------------- | ------------------------------------------------ |
| `paper`, `surface`, `rule` | Page, panels (filters, open coverage), hairlines |
| `ink`, `ink-2`, `ink-3`    | Text: primary, secondary, muted                  |
| `link`                     | Links and focus rings                            |
| `first-*`                  | "First time covered" (green)                     |
| `before-*`                 | "Covered before" (amber)                         |
| `same-*`                   | The same program again, marked ↻ (violet)        |
| `on-air`                   | The on-air dot (red)                             |
| `--display`                | Barlow Condensed: program chips, titles, brand   |

## Program chips (`src/lib/programs.ts`)

Every program is shown as a `<Program>` chip: condensed caps on the program's own fill. The colours hint at each show's on-air palette without copying any logo: Dateline blue, 20/20 navy and gold, 48 Hours red, Snapped magenta, The First 48 burnt orange, Forensic Files teal. Spin-offs keep their family's colour in a different shade.

- Every program Latest lists (curated, episode scope) has its own entry. A unit test fails if one is missing.
- Anything else, such as a docuseries or a discovered show, gets a colour from `FALLBACK_PALETTE`, picked by a stable hash of its name. So it always looks the same.
- "Film" (each documentary film on the case page) is a neutral zinc.

**To add a program colour:** add `"Exact Source name": { bg, fg }` to `PROGRAM_COLOURS`, using the name as it appears in the catalogue. Then run `bun run test:run`, which fails if the text on the fill is below 4.5:1. Choose a fill dark enough for white text, or pair a deep fill with a light accent, as 20/20 does with gold. Chips sit on both the dark and the light page, so very dark fills need a light `fg`.

## The on-air dot

A small red dot next to the program chip marks an episode that aired **today**. "Today" means US Eastern time, where these programs' air dates live (`airToday` in `src/lib/dates.ts`). The dot is static and carries "Aired today" for screen readers (`src/components/OnAir.tsx`).

## The public landing page

Signed out, `/` is a landing page (`src/components/Landing.tsx`, the `.lp-*` block in `src/styles.css`) instead of a redirect to sign-in. Signed in, `/` is Latest as before.

- **Its own palette.** Deep black (`#0a0a0a`) and broadcast red (`#e10600`), in both colour schemes. The brand red is for fills, rules and large type; small red text uses `--lp-red-text` (`#ff4a3d`), which is AA on black, and white on the red button is 4.9:1.
- **Broadcast motifs, kept quiet.** An on-air indicator, a running timecode, a lower-third ticker of the programs watched, scanlines and a slow roll bar, a monitor frame around the sample, a "Covered before" rubber stamp, evidence-tag cards and one band of tape. Every animation stops under `prefers-reduced-motion`.
- **Sample data only.** The feed on the page is invented and says so. A signed-out request reads nothing from the case graph.
- **Link previews.** `og:*` and `twitter:*` tags are built from the request's origin (`src/lib/origin.ts`), so they are absolute on every host the Worker answers. The image is `public/og.png` (1200×630), rendered from `scripts/og-image.html`.
