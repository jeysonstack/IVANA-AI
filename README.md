# IVANA — Personal Assistant

IVANA is being built as a zero-cost, mobile-first personal assistant.

## Current prototype
- Responsive web interface for mobile and desktop.
- Chat workspace with local browser storage (not yet connected to an AI model).
- Task list saved on this device.
- Private notes area saved on this device.
- Optional browser speech-to-text input where supported.
- Basic PWA/offline shell.

## Important status
This is the first foundation, not a finished AI assistant. No live AI model, user accounts, cloud sync, or custom voice is connected yet. Chat messages and notes are stored in the current browser's local storage. Clearing browser data can remove them. Avoid entering passwords or sensitive information.

## Zero-cost direction
Use open-source code and free tiers only. Do not add paid APIs, subscriptions, hosting plans, or usage-based services without explicit approval. The Supabase project currently linked to the account contains Mavuno Highlands tables and functions, so it must not be used for IVANA. Connect a separate IVANA-only Supabase project before adding cloud authentication or sync.

## Run locally
Open `index.html` in a browser, or serve this folder with any local static web server. For install/offline features, use HTTPS hosting or localhost.

## Next milestones
1. Connect a separate IVANA-only Supabase project with appropriate row-level security.
2. Add authentication and cloud-synced conversations/tasks.
3. Add an AI provider only after confirming a genuinely free option and its limits.
4. Improve voice input and add speech output using supported device/browser features.
5. Test installability, accessibility, and mobile layouts.
