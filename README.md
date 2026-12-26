# AwaazMitra 📞

**Hindi/Hinglish AI call-answering bot** — jo call aap nahi uthate, wo AI uthata hai,
caller se baat karta hai, naam + kaam leta hai, aur summary aapko bhej deta hai.
Built for **Bhavishya Rajput (SHERA_KA_SYSTEM)**, open source for everyone.

> English: A self-hosted AI receptionist for forwarded calls. Exotel ExoML
> (India) + Twilio Voice webhooks, Hindi speech, rule-based brain with
> optional OpenAI-compatible LLM + transcription upgrade.

## Features
- 🇮🇳 **Exotel ExoML voicebot** (`/exotel/voicebot`) — `<Say language="hi">` +
  `<Record>` loop: bot bolta hai, caller ki baat record hokar transcribe hoti
  hai, brain jawab deta hai, phir agla Say+Record. **Yahi bolne + sunne wala
  raasta hai** (Passthru/Greeting applet sirf greeting bolta hai).
- 🔢 **Bina key ke DTMF fallback:** transcription key na ho to Hindi menu —
  1 = promotion, 2 = urgent, 3 = message. Key dete hi speech loop chal padta hai.
- 🎙️ **Transcription:** OpenAI-compatible `/audio/transcriptions`
  (Whisper-compatible), Hindi prompt ke saath (`src/transcribe.js`).
- 🤖 **LLM conversation:** OpenAI-compatible chat (`OPENAI_API_KEY` env),
  multi-turn natural Hindi/Hinglish, Devanagari jawab (Hindi TTS saaf padhta
  hai), naam → kaam → number, bye/max-turns par closing. Fraud check phir
  bhi rule-based — OTP wali call LLM tak jaati hi nahi, turant kat ti hai.
- 🧠 **Rule brain (bina key):** greeting, naam+kaam, promotion par
  **rate kabhi nahi**, OTP/bank fraud **kaat deta hai**, urgent par escalate,
  delivery par address nahi deta.
- 📞 **Twilio Voice** (`/twilio/voice`) — TwiML `Say` + `Gather` speech, `hi-IN`.
- 🔊 **Natural greeting:** `GREETING_AUDIO_URL` env me prerecorded MP3/WAV
  (ElevenLabs/Sarvam/Google se bana) do to pehli awaaz natural `<Play>` hogi.
- 🌐 **Voicebot applet resolver** (`/exotel/voicebot/resolver`) — AgentStream
  WSS bot ka dynamic URL deta hai (`VOICEBOT_WSS_URL` env).
- 📝 **Summary:** har call `data/calls.jsonl` me (recording URL ke saath) +
  optional webhook/Telegram alert.
- 🎭 **Persona:** `persona.json` edit karke naam/greeting/rules badlo.

## ⚠️ Sachchai: cost aur limits (honest section)
**Call uthane wala number, per-minute charges, LLM aur natural voice —
duniya me kahin bhi bilkul free-unlimited nahi hain.**
- **Exotel trial number shared hota hai:** apne registered number se test
  hota hai, dusre callers se PIN maanga ja sakta hai. Public use ke liye
  dedicated ExoPhone chahiye — KYC + payment lagta hai.
- **ExoML `<Gather>` sirf keypad digits leta hai**, speech nahi. Awaaz sunna
  Record + transcription se hota hai, isliye jawab me kuch second ki deri
  (turn-based) rehti hai. Bilkul realtime, beech-me-tokne wali baat ke liye
  Exotel Voicebot applet ka WebSocket (AgentStream) + realtime model chahiye,
  jo paid hai. Detail: [docs/VOICE-OPTIONS.md](docs/VOICE-OPTIONS.md)
- **Basic TTS robotic lagta hai.** Natural awaaz ke options aur kharcha:
  [docs/VOICE-OPTIONS.md](docs/VOICE-OPTIONS.md)
- **Server hosting:** Render/Railway free tier chal sakta hai, par so jata
  hai — pehli call par deri hogi. Call ke liye jaaga server chahiye.
- **LLM/transcription:** bina key ke rule brain + DTMF free hai; key ka
  apna per-use kharcha hota hai.
- Call forwarding ka charge operator plan par nirbhar hai.

## Quick start (local)
```bash
node src/server.js        # http://localhost:3000/health
npm test                  # saare tests (22)
```
Local test (bina phone ke):
```bash
# ExoML voicebot: pehli hit par greeting/menu XML
curl -X POST localhost:3000/exotel/voicebot -d "CallSid=test1&CallFrom=+910000000000"
# Caller ne kuch bola (SpeechResult test ke liye; asli call me RecordingUrl aata hai)
curl -X POST localhost:3000/exotel/voicebot -d "CallSid=test1&SpeechResult=Rahul"
# Twilio
curl -X POST localhost:3000/twilio/voice -d "CallSid=test2&From=+910000000000"
```

## Live setup — Exotel (India, recommended)
1. Server public URL par deploy karo (Render/Railway, `npm start`).
2. Env me keys do: `OPENAI_API_KEY` (LLM + transcription dono ke liye),
   chaaho to `OPENAI_BASE_URL`, `OPENAI_MODEL`, `TRANSCRIBE_MODEL`,
   `GREETING_AUDIO_URL`, `PUBLIC_BASE_URL`. **Key kabhi code/chat me mat dalo.**
3. Exotel Dashboard → ExoPhones → number → Incoming App URL:
   `https://YOUR-URL/exotel/voicebot` (POST).
4. Apne registered number se bot number dial karke test karo.
5. Apne mobile se bot number par **call forwarding** lagao — poora guide:
   [docs/CALL-FORWARDING.md](docs/CALL-FORWARDING.md)

## Live setup — Twilio
1. Twilio account + number lo, server deploy karo.
2. Number ke Voice webhook me `https://YOUR-URL/twilio/voice` (POST) lagao.
3. Natural Hindi voice ke liye `persona.json` me `voice: "Polly.Kajal"`
   (neural) try karo; default `Polly.Aditi` standard hai.

## Call forwarding (apne number → bot)
Pehle phone bajega, na uthao/busy/band ho tab bot uthayega:
| Kab forward ho | On | Off |
|---|---|---|
| Call na uthao | `*61*NUMBER#` | `##61#` |
| Busy / decline | `*67*NUMBER#` | `##67#` |
| Phone band / unreachable | `*62*NUMBER#` | `##62#` |
| Sab band karo | — | `##002#` |
Detail, test steps aur trial-number ki limit:
[docs/CALL-FORWARDING.md](docs/CALL-FORWARDING.md)

## Env variables
`.env.example` dekho — saare naam wahi hain, values khaali hain.
Asli keys sirf server ke env me rakho, kabhi commit mat karo.

## Security
- 🔐 OTP, bank detail, password **kabhi** kisi ko mat do — bot bhi nahi deta.
- `.env` kabhi commit mat karo; keys sirf server env me rakho.
- Caller ko greeting me saaf bataya jata hai ki AI assistant bol raha hai.

## License
MIT © Bhavishya Rajput
