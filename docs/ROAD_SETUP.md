# Road — Scenic Journey (beta, 09/12/2026)

Road is accessible via the existing Truck preview: tap the truck, then its equipped image. Road replaces the placeholder for Truck only. Farm and City remain unchanged. Existing truck shop, harvest and payout are unchanged.

## What is included
- Four selectable routes, CSS parallax placeholders, current equipped truck sprite if available. Replace CSS layers with your own looping art later; no new external images were imported.
- Scenic-only mode without login or AI requests.
- Push-to-record (tap to start / tap again to send; maximum 25 s) using mono 16 kHz PCM WAV; Gemini processes the recording and returns transcript, short reply and optional grammar feedback in one request. No separate STT API. Typed answer fallback, change topic, CC, replay and speech speed.
- Azure Neural TTS primary, optional Google Neural2 fallback, browser speech fallback. Replay uses the current audio held in memory, not another API call.
- Four drivers / accents, CEFR A1–C1, last 12 messages of context. No background microphone or session upload to Firestore.
- Owner-only beta with Firebase token validation; separate explicit voice consent. Leaving Road aborts pending requests, stops microphone/playback and clears the in-memory session. Provider retention policies still apply; do not record patient or private information.
- No rewards, economics changes or world travel yet. Background music and environmental audio deferred until assets are supplied.

## Cloudflare Pages setup (required for AI)

In Cloudflare dashboard → Workers & Pages → IPA Garden project → Settings → Variables and Secrets (Production, optionally Preview):
- GEMINI_API_KEY: secret, your Gemini API key. Default model gemini-3.5-flash-lite; ROAD_GEMINI_MODEL is optional. Check current model access and free quota in AI Studio. Provider model names and limits can change.
- ROAD_ALLOWED_UID: your Firebase Authentication UID (Firebase console → Authentication → Users; copy UID, **not** email). Comma-separated UIDs are supported. Without this, AI endpoint rejects everyone.
- AZURE_SPEECH_KEY and AZURE_SPEECH_REGION: existing pronunciation assessment variables are reused. Optional ROAD_AZURE_SPEECH_KEY and ROAD_AZURE_SPEECH_REGION override them for Road only. If existing key variable holds multiple keys, Road uses only its first key. Use an F0 resource for free quota; do not rotate keys to evade rate limits.
- Redeploy after changes. Never put any private key in the public GitHub repository, browser, or screenshots.

Optional but strongly recommended: create a Cloudflare D1 database, execute docs/road-quota.sql, bind it to the Pages project as ROAD_DB and redeploy. Server reserves up to 450 Gemini requests per Pacific day, 12/minute and 450k Azure characters per UTC month for Road, shared by all allowed UIDs. Failed requests count conservatively. Without D1, only provider quotas and UID allowlist apply; there is **no persistent app-side budget cap**. If a provider is billed, D1 limits do not cover other apps or provider usage. Keep Gemini free-tier and Azure F0 unless you intentionally accept charges.

## Optional Google Cloud Neural2 fallback
Requires ROAD_DB, schema, explicit ROAD_GOOGLE_TTS_ENABLED=true and ROAD_GOOGLE_SERVICE_ACCOUNT (secret containing service-account JSON from your Google Cloud project with only the permissions necessary for TTS). Enable Cloud Text-to-Speech API and billing as required; use a separate dedicated project if possible. The app reserves at most 900k input characters/month, not a guarantee of zero billing if other clients use the same project. Without these settings Google is skipped and browser TTS is used. No Google Cloud credentials are committed. Avoid storing service-account keys when an appropriate short-lived credential solution is available; rotate/revoke any created key if leaked.

## Test after deployment
1. Open Truck → equipped image → Road → Scenic only. Verify all routes animate and return to existing location modal.
2. Log in with allowed UID, check consent, Start journey. Driver should speak a greeting and show subtitle.
3. Tap mic, speak, tap again; verify transcript/reply. Deny mic to test typed fallback. Test replay, new topic, speed, back and reopening.
4. Verify disallowed UID or no UID receives 403/503 without paid API calls; verify no key in DevTools. Verify provider quota failure is handled. Check iOS Safari and Android Chrome microphone permissions and audio playback, especially after backgrounding. ScriptProcessorNode is used for broad WAV capture compatibility but is deprecated; migrate to AudioWorklet after device validation.
5. Google fallback is disabled until explicitly enabled with D1. Browser fallback voice varies by device. Gemini 3.x uses thinkingLevel MINIMAL; if an alternate configured model does not support this, confirm current model capabilities before release.

## Docs
- https://ai.google.dev/gemini-api/docs/audio
- https://ai.google.dev/gemini-api/docs/structured-output
- https://learn.microsoft.com/en-us/azure/ai-services/speech-service/rest-text-to-speech
- https://cloud.google.com/text-to-speech/docs/reference/rest/v1/text/synthesize
- https://firebase.google.com/docs/reference/rest/auth/

This is a functional first implementation, not a verified live deployment. Real API calls, microphone, quota, and devices need validation after Cloudflare secrets are configured. Road source: js/road.js, css/road.css, functions/api/road.js. Future World design is in IPA_GARDEN_WORLD_FUTURE_IDEAS.md; this Road implementation supersedes the old walking/driving concept for this beta.
