# Pill Reminder (Native iOS & Android App)

An offline-first, privacy-focused native mobile app built with **React Native (Expo)** and **TypeScript** for everyday medications, vitamins, and family care. Designed for older and vision-impaired users with large typography, high-contrast colors, generous touch targets, and clear labels.

## Core Capabilities

- **100% Offline-First Encrypted Local Storage (`src/storage/`)**:
  - Stores medications, schedules, dose logs, refill counts, privacy preferences, and optional Google profile in on-device SQLite (`expo-sqlite`).
  - Sensitive records are encrypted with **AES-256-GCM** (`@noble/ciphers`) using a 256-bit key provisioned and stored in hardware-backed iOS Keychain / Android Keystore (`expo-secure-store`).
  - Displays a persistent **"100% Offline Ready • Encrypted On-Device"** status banner.
- **Flexible Scheduling & Auto-Missed Detection (`src/services/scheduler.ts`, `src/services/doseEngine.ts`)**:
  - Supports **Daily**, **Specific Days of the Week**, and **Every X Hours** schedules.
  - Large one-tap **TAKEN**, **Snooze**, and **SKIPPED** actions.
  - Automatically marks pending/snoozed doses as **MISSED** when their grace window passes.
- **Loud Persistent Alarms & DND Bypass (`src/services/notifications.ts`)**:
  - Configures an Android `MAX`-importance alarm channel (`bypassDnd: true`, `ALARM` audio attributes, vibration pattern) and interactive notification actions (**Taken**, **Snooze 10m**, **Skip**).
  - Sets `interruptionLevel: 'timeSensitive'` on iOS.
  - Includes a guided **Alerts & Do-Not-Disturb** screen with one-tap deep links into Android DND Access, Exact Alarms, and Notification settings.
- **Refill Tracking**:
  - Automatically subtracts `pillsPerDose` when a dose is marked **TAKEN**, alerts when `totalPills <= lowStockThreshold`, and offers one-tap **+30 Pills** refill logging.
- **Doctor Report (`src/screens/HistoryAndReportScreen.tsx`, `src/services/reportService.ts`)**:
  - Shows adherence rate (`%`), Taken/Missed/Skipped counts, current medications, and recent history for 7/14/30 days or all time.
  - Supports native **Share Text Summary** and **Export PDF**.
- **Optional Google OAuth Sign-In (`src/config/oauth.ts`, `src/services/googleAuth.ts`, `server/`)**:
  - Core reminders, dose logs, refills, and reports work 100% offline without signing in.
  - Mobile client uses only the public OAuth Client ID (`13504827014-gdn9ek14fgld87pp3ad8m7jh3q2f0hq4.apps.googleusercontent.com`) with PKCE.

## Running the Mobile App

```bash
npm install
npx expo prebuild
npx expo run:android   # or: npx expo run:ios
```

To run automated tests and TypeScript typechecking:

```bash
npm run typecheck
npm test
```

## Google OAuth Secret Security (`server/`)

**Never place the Google Client Secret inside mobile app code or `EXPO_PUBLIC_*` environment variables.**

1. Copy `server/.env.example` to `server/.env` (which is `.gitignore`d).
2. Set `GOOGLE_CLIENT_SECRET` in `server/.env`.
   - **Important:** If a Client Secret (such as `GOCSPX-...`) was ever shared in chat, logs, or tickets, **rotate/reset it in Google Cloud Console** (`APIs & Services -> Credentials -> OAuth 2.0 Client IDs -> Reset Secret`) before deploying to production.
3. Run the optional backend token-exchange server:
   ```bash
   cd server
   npm install
   npm run build
   npm start
   ```
4. Point the mobile app to your backend via `EXPO_PUBLIC_OAUTH_BACKEND_URL` (e.g., `https://your-server.example.com`). If omitted, the app uses public PKCE flow without touching any client secret.
