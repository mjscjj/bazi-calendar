# Nature portraits — US edition

Each of the 60 existing day pillars keeps its identifier, order and calculation. The presentation follows five elements → ten yin/yang families → six distinct portraits per family. Yin/yang are complementary expressions, not genders, rankings or measured personality traits. Portrait descriptions are creative reflection prompts.

| Element | Yang family | Yin family |
| --- | --- | --- |
| Wood | Tree | Vine |
| Fire | Sun | Candlelight |
| Earth | Mountain | Garden |
| Metal | Steel | Jewel |
| Water | Ocean | Rain & Dew |

The birthday reveal presents the actual calculated portrait, a plain-English family explanation, daily preview and existing actions. Below, six family members can be compared without changing the user’s identity or birth information. All 60 are browsable by element in the atlas. Today shows the user’s portrait separately from the selected day’s portrait and preserves scores, daily suggestions, date navigation, hours and existing actions.

`public/us/content.json` is the content source. `natureArt` replaces the old US reference to Chinese pillar illustrations. Browser images, generated share cards, link metadata and wallpaper read this path. All 60 WebP images retain native 1536 × 1024 dimensions; no contact-sheet crops or embedded text. Built-in image generation produced one independent watercolor illustration per role. Generation prompts for the added Wood, Fire, Metal and Water portraits are in `nature-portraits-prompts.json`; Earth uses the previously approved mountain/garden set.

Run `npm test` for API/engine coverage and the 60-image mapping check. Run `test/e2e/nature.mjs` with `PLAYWRIGHT_MODULE` and `CHROME` to verify desktop/mobile birthday reveal, comparison, share preview, Today, day switching, hours, every portrait, all family filters and dark mode. This targeted check uses guest calculation endpoints and intercepts analytics; it does not register accounts, send messages or modify user records.

This change belongs only to `us-mvp`. Deploy with the US deployment script; do not merge the branches, modify Chinese assets or migrate live data.


## Fixed identity and changing calendar

Today pairs a fixed birth portrait/core nature with the selected calendar day, with explicit fixed/daily labels. The relationship heading and explanation use the engine's `ssG` (day stem relative to the user's Day Master); the score still reflects the full birth chart. The birth portrait is the full day pillar, while the core family is its day stem. Browsing dates changes only the calendar side and the personal reading. `content.json` owns the ten relationship explanations and action-oriented summaries. The compact Today card shows small birth/day avatars and a brief summary; full portrait names, the fixed-identity reminder and detailed relationship explanation appear in Why. Run `test/e2e/day-identity.mjs` to check these distinctions against real guest calculations at desktop, mobile and 320px widths, including dark mode.

The expanded Why view diagrams the five-element relationship, shows the chart’s actual supportive/demanding lists and renders every scored reason without truncation. The engine supplies base, raw subtotal, limits and final score in `breakdown`; the UI never recalculates scoring weights. Full-cycle arrows are optional, and traditional names are collapsed.

The role panel explains the selected engine `ssG` through element direction and stem polarity. `content.json` owns the ten English roles and five same/opposite-polarity groups. The diagram places two native Yin/Yang role buttons on every element node, mapped from the user’s Day Master. Day highlighting persists while users explore other roles; the detail panel changes without changing the score. The diagram replaces the separate long atlas. A 100-stem-pair test checks all mappings against the engine.

Why opens with a single-day story: fixed user nature, selected calendar nature, their relationship and the day’s theme. The polarity explanation is under “Why [traditional role]?”; the complete interactive map is collapsed under “Explore other roles”. Exploring never replaces the day story or changes the score.

## Today page: tea-cup energy and lucky-color card

- The week strip shows each day's energy as a watercolor tea cup instead of a colored bar: **Full cup** (levels 4–5), **Half cup** (level 3), **Refill** (levels 1–2). The mapping, names and art paths live in `public/us/content.json` → `energyCups`; art is in `public/us/art/energy/`. Weather-style icons were rejected because they read as the real forecast.
- The day card is tinted with the day's first lucky color (`--luck`). `content.json` → `luckyColors` gives English names for every hex in `content/outfit.json`; add a name there whenever a color is added.
- Card order: lucky color → day portrait → you → relationship → day (Ten God role) → theme and Why → "What it means for you" (theme + energy → score and advice) → best moments (best / go-easy hours and the hour band, which uses the same three cup tones). Scores and level rules are unchanged.
- Header: the top-right chip is "You · <portrait name>" and opens You (your energy card); Today no longer repeats a "You" card or the 0/60 ring. Collecting a painting shows a one-time toast ("New painting collected · <name> · n of 60"); progress lives in You → collection. On phones a guest's Sign in moves into the "Keep your days" card so the chip fits; Settings keeps Sign in too.
- Day card (Dec 2026 revision): it reads as one chain — **Today × You** (the day's portrait → your portrait, plus one plain line such as "Water shapes your Fire · Structure") → **score + today's focus** (the ring shows only the number; the focus title, level word and week rank sit beside it, then one advice line and do / go-gently). Element names (Yang Water, Yin Fire), the role meaning and what the score means are folded under "Why this score and focus?" together with the full ledger. The day portrait is a small circle; the large painting lives on the portrait page.
- Why panel (Dec 2026): (1) "Today’s <element> brings <role> to your <element>" — portrait names first (e.g. Open Ocean, Silver Candlelight), the element relation as one plain line, yin/yang glossed as bold/gentle; a folded five-row table shows the reader's ten relationships in plain English. (2) "Why <score> today" groups every engine rule by source — today’s elements, today × your birth chart, this month, this year, your 10-year cycle, lucky markers — each a collapsible subtotal; subtotals add up to the score. The US edition uses one plain-English role vocabulary (`relationshipRoles.short`) everywhere; traditional Ten God names appear only in the How it works glossary.
