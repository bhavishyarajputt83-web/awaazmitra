// Exotel Voicebot applet (AgentStream) bidirectional WebSocket bot.
// Protocol: https://developer.exotel.com/docs/agentstream/websocket-protocol
// Exotel -> connected, start, media (20ms PCM16 base64), dtmf, mark, stop.
// Hum -> media (100ms chunks), mark, clear (barge-in), stop.
// Caller bolta hai -> VAD turn khatm -> STT (self-hosted, bina paid key) ->
// rule brain (ya LLM key ho to) -> TTS/prerecorded audio -> media frames.
// STT na ho to DTMF: 1 promotion, 2 urgent, 3 message, 0 band.
const persona = require('./persona');
const { newSession, fallbackReply } = require('./brain');
const { Vad, chunkPcm } = require('./audio');
const speech = require('./speech');
const { saveSummary } = require('./summary');

const DTMF_TEXT = {
  '1': 'Brand promotion collaboration ke liye call kiya hai',
  '2': 'Bahut urgent kaam hai',
  '3': 'Message chhodna hai',
  '0': 'bye dhanyavaad'
};

class VoicebotSession {
  constructor(ws, opts = {}) {
    this.ws = ws;
    this.speech = opts.speech || speech;
    this.brainReply = opts.brainReply || (async (s, t) => fallbackReply(s, t));
    this.saveSummary = opts.saveSummary || saveSummary;
    this.sampleRate = 8000;
    this.streamSid = null;
    this.session = null;
    this.vad = new Vad({
      threshold: Number(process.env.VAD_THRESHOLD || 0.02),
      silenceMs: Number(process.env.VAD_SILENCE_MS || 900)
    });
    this.speaking = false;      // bot audio baj raha hai
    this.processing = false;    // STT/brain/TTS chal raha hai
    this.turn = 0;
    this.finished = false;
    this.keepalive = setInterval(() => ws.ping?.(), 20000);
    if (this.keepalive.unref) this.keepalive.unref();
    ws.onmessage = raw => { this.handle(raw).catch(e => console.error('voicebot:', e.message)); };
    ws.onclose = () => this.finish('socket-close');
  }

  send(obj) { this.ws.send(JSON.stringify(obj)); }

  async speakPcm(pcm, label) {
    if (!pcm || !pcm.length || this.finished) return false;
    this.speaking = true;
    for (const chunk of chunkPcm(pcm, this.sampleRate)) {
      this.send({ event: 'media', stream_sid: this.streamSid || '', media: { payload: chunk.toString('base64') } });
    }
    this.send({ event: 'mark', stream_sid: this.streamSid || '', mark: { name: label || ('turn-' + (++this.turn)) } });
    return true;
  }

  async speakText(text, stageKey) {
    let pcm = null;
    try { pcm = await this.speech.synthesize(text, this.sampleRate, stageKey); }
    catch (e) { console.error('tts:', e.message); }
    if (!pcm) { console.error('voicebot: TTS/prerecorded audio nahi mila, bot chup rahega. TTS_URL ya REPLY_AUDIO_DIR set karo.'); return false; }
    return this.speakPcm(pcm, stageKey);
  }

  async handle(raw) {
    let msg; try { msg = JSON.parse(raw); } catch { return; }
    switch (msg.event) {
      case 'connected': break;
      case 'start': {
        this.streamSid = msg.stream_sid || msg.start?.stream_sid || null;
        this.sampleRate = Number(msg.start?.media_format?.sample_rate) || 8000;
        const callId = msg.start?.call_sid || ('ws-' + Date.now());
        this.session = newSession(callId, msg.start?.from);
        this.session.stage = 'askName';
        this.session.turns.push({ who: 'bot', text: persona.greetingHi });
        let pcm = null;
        try { pcm = await this.speech.greetingPcm(this.sampleRate, persona.greetingHi); }
        catch (e) { console.error('greeting:', e.message); }
        if (pcm) await this.speakPcm(pcm, 'greeting');
        else console.error('voicebot: greeting audio nahi mila. GREETING_AUDIO_URL (WAV) ya TTS_URL set karo.');
        break;
      }
      case 'media': {
        if (!this.session || this.finished || !msg.media?.payload) break;
        const pcm = Buffer.from(msg.media.payload, 'base64');
        // Barge-in: bot bol raha ho aur caller zor se bole to playback roko.
        if (this.speaking) {
          const { rms } = require('./audio');
          if (rms(pcm) >= Number(process.env.BARGE_IN_THRESHOLD || 0.08)) {
            this.send({ event: 'clear', stream_sid: this.streamSid || '' });
            this.speaking = false;
          } else break; // bot ki apni awaaz/echo turn mat banao
        }
        if (this.processing) break;
        const utterance = this.vad.push(pcm, 20);
        if (utterance) await this.handleUtterance(utterance);
        break;
      }
      case 'dtmf': {
        const digit = String(msg.dtmf?.digit || '');
        if (this.session && DTMF_TEXT[digit] && !this.processing) {
          await this.handleText(DTMF_TEXT[digit]);
        }
        break;
      }
      case 'mark': this.speaking = false; break;
      case 'stop': this.finish('exotel-stop'); break;
    }
  }

  async handleUtterance(pcm) {
    this.processing = true;
    try {
      let text = null;
      try { text = await this.speech.transcribePcm(pcm, this.sampleRate); }
      catch (e) { console.error('stt:', e.message); }
      if (!text) {
        // STT nahi / samajh nahi aaya: jhootha jawab nahi. Ek baar phir
        // bolne ko kaho (audio ho to), warna DTMF ki taraf ishara summary me.
        this.session.retries = (this.session.retries || 0) + 1;
        this.session.turns.push({ who: 'caller', text: '(awaaz suni gayi, text nahi bana)' });
        if (this.session.retries <= 1) await this.speakText(persona.retryReply, 'retry');
        else {
          await this.speakText(persona.closing, 'closing');
          this.endCall();
        }
        return;
      }
      this.session.retries = 0;
      await this.handleText(text, true);
    } finally { this.processing = false; }
  }

  async handleText(text, alreadyProcessing = false) {
    if (!alreadyProcessing) this.processing = true;
    try {
      const r = await this.brainReply(this.session, text);
      const stageKey = r.action === 'hangup' || this.session.stage === 'closing'
        ? 'closing' : this.session.stage;
      await this.speakText(r.reply, stageKey);
      if (r.action === 'hangup' || this.session.stage === 'closing') this.endCall();
    } finally { if (!alreadyProcessing) this.processing = false; }
  }

  endCall() {
    // Audio bajne ka mauka do, phir stop. Mark echo par speaking false hota
    // hai; safety timeout bhi hai.
    const wait = setInterval(() => {
      if (!this.speaking) { clearInterval(wait); this.sendStop(); }
    }, 200);
    setTimeout(() => { clearInterval(wait); this.sendStop(); }, 15000).unref?.();
  }

  sendStop() {
    if (this.finished) return;
    this.send({ event: 'stop', stream_sid: this.streamSid || '' });
    this.finish('bot-stop');
    this.ws.close();
  }

  finish(reason) {
    if (this.finished) return;
    this.finished = true;
    clearInterval(this.keepalive);
    if (this.session && this.session.turns.length) {
      this.session.endReason = reason;
      Promise.resolve(this.saveSummary(this.session)).catch(e => console.error('summary:', e.message));
    }
  }
}

module.exports = { VoicebotSession, DTMF_TEXT };
