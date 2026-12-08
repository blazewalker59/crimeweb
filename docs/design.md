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
