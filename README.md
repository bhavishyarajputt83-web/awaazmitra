# Shera CallBot 🦁📞

**Hindi/Hinglish AI call-answering bot** — jo call aap nahi uthate, wo AI uthata hai,
caller se naam + kaam poochhta hai, aur summary aapko bhej deta hai.
Built for **Bhavishya Rajput (SHERA_KA_SYSTEM)**, open source for everyone.

> English: A self-hosted AI receptionist for forwarded calls. Twilio Voice + Exotel
> (India) webhooks, Hindi speech, rule-based brain with optional LLM upgrade.

## Features
- 📞 **Twilio Voice** webhook (`/twilio/voice`) — TwiML `Say` + `Gather`, Hindi `hi-IN` voice
- 🇮🇳 **Exotel** passthru/applet style endpoint (`/exotel/voice`) for Indian numbers
- 🧠 **Brain:** built-in Hindi/Hinglish rules — greeting, naam+kaam, promotion par
  **rate kabhi nahi**, OTP/bank fraud call **kaat deta hai**, urgent par escalate
- 🤖 **Optional LLM:** OpenAI-compatible API key do to natural baat-cheet (fraud check
  phir bhi rule-based rehta hai)
- 📝 **Summary:** har call `data/calls.jsonl` me + optional webhook/Telegram alert
- 🎭 **Persona:** `persona.json` edit karke apna naam/greeting/rules badlo

## ⚠️ Sachchai: cost (honest section)
**Call uthane wala number aur per-minute charges duniya me kahin bhi bilkul free nahi hain.**
Koi bhi "100% free unlimited AI call bot" bole to jhooth hai. Free options sirf itne hain:
- **Twilio trial:** signup par trial credit milta hai, trial number se test calls hoti hain
  (India number lene par documents/regulatory bundle lag sakta hai).
- **Exotel:** India ke liye virtual number + per-minute plan; trial/demo sales se milta hai.
- **Server hosting:** Render/Railway free tier par ye code chal sakta hai (sleep ho sakta hai).
- **LLM:** bina key ke rule-based brain free hai; LLM key ka apna kharcha hota hai.
- Call forwarding ka charge aapke operator plan par nirbhar hai.

## Quick start (local)
```bash
node src/server.js        # http://localhost:3000/health
npm test                  # saare tests
```
Local test (bina phone ke):
```bash
curl -X POST localhost:3000/twilio/voice -d "CallSid=test1&From=+910000000000"
curl -X POST localhost:3000/twilio/respond -d "CallSid=test1&SpeechResult=Rahul"
```

## Live setup — Twilio
1. Twilio account banao, trial number lo.
2. Is server ko public URL par deploy karo (Render/Railway free tier, `npm start`).
3. Twilio number ke Voice webhook me lagao: `https://YOUR-URL/twilio/voice` (POST).
4. Apne mobile se us number par **call forwarding** lagao (codes neeche).

## Live setup — Exotel (India)
1. Exotel account + virtual number (ExoPhone) lo.
2. App/applet flow me passthru URL lagao: `https://YOUR-URL/exotel/voice`.
3. Apne mobile se ExoPhone par call forwarding lagao.

## Call forwarding codes (Airtel / Vi, Jio app se)
Apne phone ke dialer se dial karo — `NUMBER` ki jagah bot wala number:
| Kab forward ho | On | Off |
|---|---|---|
| Call na uthao (no answer) | `*61*NUMBER#` | `##61#` |
| Busy / decline | `*67*NUMBER#` | `##67#` |
| Phone band / unreachable | `*62*NUMBER#` | `##62#` |
| Sab band karo | — | `##002#` |
Jio par MyJio app → Mobile Settings → Call Forwarding se lagta hai.

## Voice upgrade path
Basic flow provider TTS/STT (TwiML Say/Gather) se chalta hai, extra key nahi chahiye.
Aur natural awaaz chahiye to ElevenLabs/Azure TTS + media streams jodo —
`src/twiml.js` iske liye alag rakha hai.

## Security
- 🔐 OTP, bank detail, password **kabhi** kisi ko mat do — bot bhi nahi deta.
- `.env` kabhi commit mat karo; keys sirf server env me rakho.
- Caller ko batao ki AI assistant bol raha hai (greeting me pehle se hai).

## License
MIT © Bhavishya Rajput
