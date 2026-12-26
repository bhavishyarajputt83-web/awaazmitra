// Persona with code-level Hindi defaults.
// persona.json me koi field missing/empty ho (purana deploy, galat edit)
// to bot kabhi "undefined" nahi bolega — ye defaults chalenge.
const filePersona = require('../persona.json');

const DEFAULTS = {
  ownerName: 'Bhavishya Rajput',
  brand: 'SHERA_KA_SYSTEM',
  instagram: '@shera_ka_system',
  assistantName: 'AwaazMitra',
  language: 'hi-IN',
  voice: 'Polly.Aditi',
  exotelVoice: 'woman',
  exotelLanguage: 'hi',
  greeting: 'Namaste, main Bhavishya Rajput ka AI assistant bol raha hoon. Bhavishya abhi call nahi utha pa rahe hain. Aapka naam aur kaam bata dijiye, main un tak message pahuncha dunga.',
  greetingHi: 'नमस्ते, मैं भाविष्य राजपूत का एआई असिस्टेंट बोल रहा हूँ। भाविष्य अभी कॉल नहीं उठा पा रहे हैं। आप अपना नाम और काम बता दीजिए, मैं उन तक संदेश पहुँचा दूँगा। आपका नाम क्या है?',
  dtmfMenu: 'नमस्ते, मैं भाविष्य राजपूत का एआई असिस्टेंट हूँ। प्रमोशन के लिए एक दबाएँ, ज़रूरी काम के लिए दो दबाएँ, संदेश छोड़ने के लिए तीन दबाएँ।',
  askName: 'Aapka naam kya hai?',
  askWork: 'Dhanyavaad. Aapka kaam kya hai, kis baare mein baat karni hai?',
  promotionReply: 'Promotion ya collaboration ke liye dhanyavaad. Rate aur details Bhavishya khud batayenge. Aap apna brand ka naam aur contact number bata dijiye, main message pahuncha dunga.',
  fraudReply: 'Maaf kijiye, hum phone par OTP, bank ya paiso ki koi jaankari nahi dete. Ye call band ki ja rahi hai.',
  urgentReply: 'Samajh gaya, ye urgent hai. Main Bhavishya ko turant alert bhej raha hoon. Aap apna naam aur number bata dijiye.',
  deliveryReply: 'Delivery ke liye dhanyavaad. Address main phone par nahi de sakta. Aap apna naam aur number bata dijiye, Bhavishya aapko call back karenge.',
  closing: 'धन्यवाद, आपका संदेश भाविष्य तक पहुँचा दिया जाएगा। नमस्ते।',
  fallbackReply: 'Samajh gaya. Aap apna naam aur number bata dijiye, Bhavishya aapko call back karenge.',
  noInputReply: 'आवाज़ नहीं आई। कृपया दोबारा कॉल करें। नमस्ते।',
  retryReply: 'माफ़ कीजिए, आवाज़ साफ़ नहीं आई। कृपया एक बार फिर से बोलिए।',
  rules: ['Rate kabhi mat bolo', 'OTP/bank detail kabhi mat do', 'Address mat do', 'Urgent par escalate karo']
};

const persona = { ...DEFAULTS };
for (const [k, v] of Object.entries(filePersona || {})) {
  if (v !== undefined && v !== null && v !== '') persona[k] = v;
}

module.exports = persona;
module.exports.DEFAULTS = DEFAULTS;
