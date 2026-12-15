# Pill Reminder App

A mobile medication reminder application built with Expo and React Native (TypeScript), with backend/server support (`server/`), client modules (`src/`), and automated tests (`__tests__/`).

## Key Features
- Medication Reminders & Scheduling: Create and manage pill schedules and reminder timing.
- Audio Alarms & Notifications: Alert users when doses are due.
- Native Google Sign-In: Account authentication flow configured via environment variables and `app.config.ts`.
- Automated Tests: Unit and integration tests under `__tests__/` (run with Jest).

## Setup & Local Development
1. Install dependencies: `npm install`
2. Configure environment variables: `cp .env.example .env` and fill in your local values
3. Start the Expo app: `npx expo start`
4. Run tests: `npm test`
