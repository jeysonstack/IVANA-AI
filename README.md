# IVANA — Personal Assistant

IVANA is being built as a zero-cost, mobile-first personal assistant.

## Implemented foundation
- Responsive web interface for mobile and desktop.
- Public guest chat opens without registration; guest messages stay in temporary page memory and are not sent to Supabase.
- Optional owner email/password sign-up and sign-in.
- Authenticated cloud sync for the owner's conversations, messages, tasks and personal note; owner-only sections are hidden from guests.
- Guest chat and the owner workspace use separate application state; signing out clears the visible owner data from the page.
- IVANA data stored in the dedicated `ivana` schema with row-level security enabled; browser access is through an authenticated Edge Function, not direct table exposure.
- Browser speech-to-text where supported.
- Basic PWA/offline shell.

## Current limitations
- Optional on-device AI chat is integrated using WebLLM and the Qwen2.5 0.5B instruct model. It requires a WebGPU-capable browser/device and a substantial one-time model download; performance and availability vary by device. The model is loaded only after the user taps “Enable on-device AI”. Inference runs in the browser; chat messages are not sent to an AI inference server.
- Speech output and custom voice are not connected.
- Account email confirmation depends on the Supabase Auth project settings.
- This project shares a Supabase project with Mavuno Highlands. IVANA uses its own schema and Edge Function; no Mavuno tables are modified by this application.
- Use a genuinely free AI provider only after checking current limits and privacy terms. No paid APIs or subscriptions without approval.

## Run locally
Serve this folder from localhost or HTTPS (for example, GitHub Pages once configured). The app uses the Supabase publishable key in the browser; this key is designed to be public. Never put a service-role or secret key in frontend files.

## Next milestones
1. Verify guest chat, owner sign-in, account creation, logout and per-user data isolation on the deployed site.
2. Test on-device model loading and chat on a WebGPU-capable phone and desktop.
3. Add automated tests, accessibility checks and production hardening.
4. Plan a separate, permission-limited Mavuno integration only after IVANA is stable.
