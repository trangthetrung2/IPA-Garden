# Road — Scenic Journey (beta, 09/12/2026)

Road is accessible via the existing Truck preview: tap the truck, then its equipped image. Road replaces the placeholder for Truck only. Farm and City remain unchanged. Existing truck shop, harvest and payout are unchanged.

## What is included
- Four selectable routes, CSS parallax placeholders, current equipped truck sprite if available. Replace CSS layers with your own looping art later; no new external images were imported.
- Start journey always enters AI conversation after login. Scenic-only mode removed.
- Push-to-record (tap to start / tap again to send; maximum 25 s) using mono 16 kHz PCM WAV. Gemini uses two calls per new streaming turn: audio → original transcript and spoken reply; then text-only context → Vietnamese translation and three contextual English answer suggestions with Vietnamese meanings. Legacy mode uses a single call. No IPA. Hints prioritize natural, accurate, varied answers at the selected CEFR. Repeat, Hint and Change topic popups have English phrases, a VI toggle and a microphone. Change topic keeps three options. VI displays the existing translation in place, with no extra API or external translation service. The main VI toggle persists across turns. English always stays visible. The recording meter and casual spoken correction/off-topic redirection remain unchanged.
- Azure Neural TTS primary, optional Google Neural2 fallback, browser speech fallback. Repeat is a spoken request, not a direct replay: the player reads a phrase and Gemini answers in context.
- Four drivers / accents, CEFR A1–C1, last 12 messages of context. No background microphone or session upload to Firestore.
- Available to all signed-in Firebase users, with server-side token validation; explicit voice consent via Start journey notice, without a separate checkbox. Leaving Road aborts pending requests, stops microphone/playback and clears the in-memory session. Provider retention policies still apply; do not record patient or private information.
- No rewards, economics changes or world travel yet. Background music and environmental audio deferred until assets are supplied.

## Cloudflare Pages setup (required for AI)

In Cloudflare dashboard → Workers & Pages → IPA Garden project → Settings → Variables and Secrets (Production, optionally Preview):
- GEMINI_API_KEY: secret, one Gemini API key or multiple keys separated by commas, semicolons or newlines. Alternatively use GEMINI_API_KEYS or separate secrets GEMINI_API_KEY_1, GEMINI_API_KEY_2, GEMINI_API_KEY_3. Duplicate keys are removed; temporarily only the first two distinct configured keys are used, so key 3 is inactive. Configure authorized keys for the same application/project; requests rotate among them (round robin per Worker isolate, regardless of D1). No retries using other keys on 429. Google quota is per project, not per key: rotating does not increase quota. Default model gemini-3.5-flash-lite; ROAD_GEMINI_MODEL is optional. Check current model and quota in AI Studio.
- ROAD_ALLOWED_UID is obsolete and can be removed. Every valid signed-in Firebase user can access Road; guests cannot call the AI endpoints.
- AZURE_SPEECH_KEY and AZURE_SPEECH_REGION: existing pronunciation assessment variables are reused. Optional ROAD_AZURE_SPEECH_KEY and ROAD_AZURE_SPEECH_REGION override them for Road only. If existing key variable holds multiple keys, Road uses only its first key. Use an F0 resource for free quota; do not rotate keys to evade rate limits.
- Redeploy after changes. Never put any private key in the public GitHub repository, browser, or screenshots.

Gemini and Azure Speech: Road has no app-side daily, minute, monthly, or per-user quota caps, even if ROAD_DB is configured. Provider quotas apply across users. Keep Gemini on its free tier and Azure on F0 if you do not intend to pay; paid tiers can incur charges. A single user can exhaust shared quota. D1 is not needed for Gemini or Azure. Authentication and request size limits remain enabled. On Gemini 429 the app reports quota exhaustion; on Azure TTS failure the app tries configured Google TTS, then browser speech.

## Optional Google Cloud Neural2 fallback
Only this optional paid-capable fallback requires D1. Create a Cloudflare D1 database, execute docs/road-quota.sql, bind it as ROAD_DB, and redeploy. Requires ROAD_DB, schema, explicit ROAD_GOOGLE_TTS_ENABLED=true and ROAD_GOOGLE_SERVICE_ACCOUNT (secret containing service-account JSON from your Google Cloud project with only the permissions necessary for TTS). Enable Cloud Text-to-Speech API and billing as required; use a separate dedicated project if possible. The app reserves at most 900k input characters/month, not a guarantee of zero billing if other clients use the same project. Without these settings Google is skipped and browser TTS is used. No Google Cloud credentials are committed. Avoid storing service-account keys when an appropriate short-lived credential solution is available; rotate/revoke any created key if leaked.

## Streaming and latency
Road requests `action:turn, stream:true, splitHints:true`. The Worker authenticates once. The first Gemini streaming call produces reply and transcript only, with reply ordered first. Azure starts as soon as the complete reply is received. Once the first call finishes, a second Gemini call uses only text history, transcript and the exact driver reply to generate translation and three high-quality hints, concurrently with Azure or playback. Both calls use the same selected credential (keys 1/2), no retries across keys. NDJSON events deliver core data, voice, learning data and independent learning errors. After core data and voice arrive, the player may speak again as soon as playback ends, even if hints are pending. A new turn aborts any old pending learning request; already issued provider requests may still count toward quota. No stale hints overwrite newer turns. `ROAD_SPLIT_HINTS=false` restores single-call streaming; `ROAD_STREAMING=false` restores legacy JSON. Old clients without splitHints keep one-call behavior. Reply/Audio ready timings are client wall-clock seconds; Gemini, Voice and Hint + VI durations in streaming mode are server-side and can overlap. First call failure prevents the second; learning failure does not invalidate the spoken reply. Two Gemini calls per completed split turn, one Azure primary call (existing fallback unchanged). Actual performance depends on providers and buffering.
 
## Voice troubleshooting
The Road status separates Driver is thinking, Preparing voice, Driver is speaking and Finishing hints. The latency line distinguishes time to reply, Gemini completion, voice generation and audio ready. In legacy mode the Gemini and voice durations are client request times.

Mobile cloud MP3 playback uses a native HTML audio element. If autoplay or playback fails, a speaker button lets the user retry cached audio directly from a tap (no extra provider request). Where supported, switch the audio session from recording to playback after microphone release. Browser speech fallback also reports start/error events. Gemini HTTP errors include the 1-based key index and total in the deduplicated configured key list; no key contents are exposed.

After a reply, the status displays the actual playback provider and a sanitized error code if fallback occurred. AZURE_MISSING_KEY: check the Speech key secret. AZURE_INVALID_REGION: check region syntax. AZURE_HTTP_401 or 403: verify credentials and resource permissions/region. AZURE_HTTP_400: invalid request. AZURE_HTTP_429: provider quota or throttling. AZURE_TIMEOUT or AZURE_REQUEST_ERROR: provider connection problem. AUDIO_PLAYBACK_ERROR: browser audio decoding/playback problem. VOICE_API_ERROR or VOICE_API_TIMEOUT: Road voice endpoint failed. No provider response bodies or secrets are exposed. Azure requests include the documented User-Agent header.

## Test after deployment
1. Open Truck → equipped image → Road. Verify route selection and Start journey (no Scenic only button).
2. Log in with any valid Firebase account, read the consent notice and press Start journey. Driver should speak a greeting and show subtitle.
3. Tap mic, speak, tap again; verify transcript/reply. Test incorrect English and Vietnamese speech for spoken correction. Deny mic to test error handling. Test VI (Gemini-provided translation in place, no extra request), Repeat, contextual Hint and open-ended Change topic popups, microphone level in both views, a spoken repeat request, off-topic redirection, speed, Back and reopening.
4. Verify missing/invalid/disabled authentication receives 401/403 without paid API calls; verify another valid account can also use Road; verify no key in DevTools. Verify provider quota failure is handled. Check iOS Safari and Android Chrome microphone permissions and audio playback, especially after backgrounding. ScriptProcessorNode is used for broad WAV capture compatibility but is deprecated; migrate to AudioWorklet after device validation.
5. Google fallback is disabled until explicitly enabled with D1. Browser fallback voice varies by device. Gemini 3.x uses thinkingLevel MINIMAL; if an alternate configured model does not support this, confirm current model capabilities before release.

## Docs
- https://ai.google.dev/gemini-api/docs/rate-limits
- https://ai.google.dev/gemini-api/docs/audio
- https://ai.google.dev/gemini-api/docs/structured-output
- https://learn.microsoft.com/en-us/azure/ai-services/speech-service/rest-text-to-speech
- https://cloud.google.com/text-to-speech/docs/reference/rest/v1/text/synthesize
- https://firebase.google.com/docs/reference/rest/auth/

This is a functional first implementation, not a verified live deployment. Real API calls, microphone, quota, and devices need validation after Cloudflare secrets are configured. Road source: js/road.js, css/road.css, functions/api/road.js. Future World design is in IPA_GARDEN_WORLD_FUTURE_IDEAS.md; this Road implementation supersedes the old walking/driving concept for this beta.
