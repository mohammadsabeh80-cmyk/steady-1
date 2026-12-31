# Steady

An installable, offline phone app that helps a family monitor a child with autism: a daily record, weekly and monthly reviews, trends, and a PDF for clinic visits. All data stays on the phone.

## Run it

```bash
npm install
```
```bash
npm run dev
```

| Command | What it does |
|---|---|
| `npm test` | Logic tests: every sign, WHO growth z-scores, backup, reminders |
| `npm run build` | Type check and production build in `dist/` |
| `npm run test:e2e` | Builds, then drives the app on an emulated phone (needs Playwright and Chromium) |

## Put it on a phone

An installable web app must be served over HTTPS. `dist/` is plain static files, so any static host works. With GitHub: push to `main`, then choose **Settings > Pages > Source: GitHub Actions**; `.github/workflows/deploy.yml` tests and publishes it. The host only ever serves the app's files and receives no records.

- **Android (Chrome):** open the address, then Install.
- **iPhone (Safari):** open the address, Share, Add to Home Screen. Do this *before* recording: the installed app and Safari keep separate storage.

Keep the address stable. Records belong to the web address, so moving the app means backing up at the old one and restoring at the new one.

## How the specification maps to the app

| Specification | Where |
|---|---|
| Daily follow-up, nine areas | `src/screens/today.tsx`, `src/screens/log.tsx` |
| ABC model and meltdown timer | `EventForm` in `src/screens/log.tsx` |
| Weekly follow-up, eight areas | `Week` in `src/screens/reviews.tsx` |
| Monthly follow-up, seven areas | `Month` in `src/screens/reviews.tsx` |
| Signs that need attention | `src/lib/alerts.ts` |
| Periodic scales | `Scale` in `src/screens/reviews.tsx` |

## Decisions for a clinician to confirm

The specification leaves these limits open. They are starting values, not validated clinical cut-offs. The first three can be changed in Settings; all are in `defaultSettings` (`src/lib/model.ts`) or `src/lib/alerts.ts`.

| Sign | Specification | Value used |
|---|---|---|
| Slow to fall asleep | over 30 to 60 min | over 30 min, worded more strongly over 60 |
| Repeated waking | not given | 3 or more a night |
| Constipation | 3 days or more | 3 days, counted only from days recorded as zero |
| More frequent meltdowns | "increase" | 7 days against the 7 before: at least 2 more and 25% higher, with 4 recorded days in each |
| More severe meltdowns | "increase" | average intensity up by 2 points |
| Drop in communication | "clear drop" | 40% lower than the 7 days before |
| Slipping therapy goal | "loss of skill" | 10 percentage points in a week |
| Crossing percentiles | "crossing" | shift of 0.67 z-scores within 6 months |
| High caregiver stress | not given | 8 of 10 or more |
| Baseline | not given | first 14 days of records, or dates the family chooses |

The advice shown with each sign was written for this app and has not been clinically reviewed. Have a clinician check `src/lib/alerts.ts` before families use it.

## Limits

- **Reminders** go through the phone's calendar, because a web app without a server cannot ring reliably while closed.
- **Access:** anyone who can unlock the phone can open the app. Records are not encrypted on the device beyond the phone's own encryption; backups can be, with a password.
- **Scales:** ABC, SRS-2 and Vineland-3 are copyrighted. The app stores scores and due dates, never the questions.
- **Regulation:** software that flags health signs may count as a medical device in some countries. Check before distributing it.

## Sources

Growth tables: WHO Child Growth Standards and WHO Reference 2007, from WHO's `anthro` and `anthroplus` repositories, converted by `scripts/build-growth-data.mjs`. Font: Atkinson Hyperlegible Next (SIL OFL). Icons: Lucide (ISC).
