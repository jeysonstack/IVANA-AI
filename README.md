# IVANA — Personal Assistant

IVANA is being built as a zero-cost, mobile-first personal assistant.

## Implemented foundation
- Responsive web interface for mobile and desktop.
- Supabase email/password sign-up and sign-in.
- Authenticated cloud sync for conversations, messages, tasks and a personal note.
- IVANA data stored in the dedicated `ivana` schema with row-level security enabled; browser access is through an authenticated Edge Function, not direct table exposure.
- Browser speech-to-text where supported.
- Basic PWA/offline shell.

## Current limitations
- The AI response engine is not connected yet. The app can securely save messages, but it does not yet generate intelligent responses.
- Speech output and custom voice are not connected.
- Account email confirmation depends on the Supabase Auth project settings.
- This project shares a Supabase project with Mavuno Highlands. IVANA uses its own schema and Edge Function; no Mavuno tables are modified by this application.
- Use a genuinely free AI provider only after checking current limits and privacy terms. No paid APIs or subscriptions without approval.

## Run locally
Serve this folder from localhost or HTTPS (for example, GitHub Pages once configured). The app uses the Supabase publishable key in the browser; this key is designed to be public. Never put a service-role or secret key in frontend files.

## Next milestones
1. Verify account creation, login, logout and per-user data isolation.
2. Connect a no-cost AI inference option, subject to free-tier limits.
3. Add speech output and improve voice interaction.
4. Add automated tests, accessibility checks and production deployment.
