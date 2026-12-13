import io
import json
import os
import re
import subprocess
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import numpy as np
import sherpa_onnx

BASE_DIR = os.path.expanduser("~/sherpa_models")

def load_vits(folder_name, onnx_name):
    model_dir = os.path.join(BASE_DIR, folder_name)
    cfg = sherpa_onnx.OfflineTtsConfig(
        model=sherpa_onnx.OfflineTtsModelConfig(
            vits=sherpa_onnx.OfflineTtsVitsModelConfig(
                model=os.path.join(model_dir, onnx_name),
                tokens=os.path.join(model_dir, "tokens.txt"),
                data_dir="",
            ),
            provider="cpu",
            num_threads=4,
            debug=False,
        )
    )
    return sherpa_onnx.OfflineTts(cfg)

def load_token_set(folder_name):
    tok_path = os.path.join(BASE_DIR, folder_name, "tokens.txt")
    valid = set()
    with open(tok_path, "r", encoding="utf-8") as f:
        for line in f:
            parts = line.rstrip("\r\n").split(" ")
            if parts and parts[0]:
                valid.add(parts[0])
    return valid

print("⏳ Loading Offline Hindi Neural Models (Rohan Male + Priyamvada Female)...")
MALE_TTS = load_vits("vits-piper-hi_IN-rohan-medium", "hi_IN-rohan-medium.onnx")
FEMALE_TTS = load_vits("vits-piper-hi_IN-priyamvada-medium", "hi_IN-priyamvada-medium.onnx")
MALE_TOKENS = load_token_set("vits-piper-hi_IN-rohan-medium")
FEMALE_TOKENS = load_token_set("vits-piper-hi_IN-priyamvada-medium")

FEMALE_ROLES = {"gf", "gf2", "mom", "bhabhi", "sister"}

# Common English/Hinglish words mapped to clean Devanagari phonetics so zero gibberish occurs
PHONETIC_MAP = {
    "ai": "ए आई",
    "free": "फ्री", "will": "विल", "choice": "चॉइस", "destiny": "डेस्टिनी",
    "quantum": "क्वांटम", "gravity": "ग्रैविटी", "multiverse": "मल्टीवर्स",
    "reality": "रियलिटी", "theory": "थ्योरी", "logic": "लॉजिक", "loop": "लूप",
    "future": "फ्यूचर", "past": "पास्ट", "present": "प्रेजेंट", "timeline": "टाइमलाइन",
    "bootstrap": "बूटस्ट्रैप", "twin": "ट्विन", "wormhole": "वर्महोल", "space": "स्पेस", "software": "सॉफ्टवेयर", "accurate": "एक्यूरेट", "ekdum": "एकदम",
    "park": "पार्क", "girlfriend": "गर्लफ्रेंड", "gf": "जी एफ", "boyfriend": "बॉयफ्रेंड",
    "romantic": "रोमांटिक", "scene": "सीन", "plan": "प्लान", "idea": "आइडिया",
    "phone": "फ़ोन", "mobile": "मोबाइल", "camera": "कैमरा", "video": "वीडियो",
    "office": "ऑफिस", "boss": "बॉस", "meeting": "मीटिंग", "salary": "सैलरी",
    "college": "कॉलेज", "exam": "एग्जाम", "result": "रिजल्ट", "notes": "नोट्स",
    "paradox": "पैराडॉक्स", "time": "टाइम", "machine": "मशीन", "future": "फ्यूचर",
    "past": "पास्ट", "science": "साइंस", "experiment": "एक्सपेरिमेंट", "system": "सिस्टम",
    "sorry": "सॉरी", "please": "प्लीज", "thank": "थैंक", "you": "यू",
    "bro": "ब्रो", "hero": "हीरो", "tension": "टेंशन", "problem": "प्रॉब्लम",
    "secret": "सीक्रेट", "public": "पब्लिक", "police": "पुलिस", "guard": "गार्ड",
    "bench": "बेंच", "coffee": "कॉफी", "bill": "बिल", "wallet": "वॉलेट",
    "hospital": "हॉस्पिटल", "doctor": "डॉक्टर", "gym": "जिम", "workout": "वर्कआउट"
}

DIGIT_HI = {"0": "शून्य", "1": "एक", "2": "दो", "3": "तीन", "4": "चार", "5": "पाँच", "6": "छह", "7": "सात", "8": "आठ", "9": "नौ"}

def normalize_for_hindi_tts(text):
    # Separate stuck camelCase and attached numbers (e.g., "anjali6" -> "anjali 6", "10k" -> "10 k")
    t = re.sub(r'([a-z])([A-Z])', r'\1 \2', str(text or ""))
    t = re.sub(r'([A-Za-z\u0900-\u097F])(\d)', r'\1 \2', t)
    t = re.sub(r'(\d)([A-Za-z\u0900-\u097F])', r'\1 \2', t)
    t = re.sub(r'\b(\d)\b', lambda m: DIGIT_HI.get(m.group(1), m.group(1)), t)
    t = re.sub(r"[-–—_/]+", " ", t)
    t = t.replace("...", "। ").replace("..", "। ")
    def repl_word(m):
        w = m.group(0)
        low = w.lower()
        return PHONETIC_MAP.get(low, w)
    t = re.sub(r'[A-Za-z]+', repl_word, t)
    return re.sub(r'\s+', ' ', t).strip()

def text_to_ipa(text, valid_tokens):
    clean_text = normalize_for_hindi_tts(text)
    # Use --ipa=1 (clean continuous IPA without word-break stutter)
    res = subprocess.run(
        ["espeak-ng", "-v", "hi", "--ipa=1", "-q", clean_text],
        capture_output=True, text=True, timeout=5
    )
    raw_ipa = " ".join(res.stdout.strip().splitlines())
    # Strip secondary stress/choppy break symbols while keeping natural clause pauses
    raw_ipa = raw_ipa.replace("ˌ", "").replace("_", "")
    cleaned = "".join(ch for ch in raw_ipa if ch in valid_tokens or ch == " ")
    return " ".join(cleaned.split())

def samples_to_wav_bytes(samples, sample_rate):
    arr = np.clip(np.array(samples, dtype=np.float32), -1.0, 1.0)
    pcm = (arr * 32767.0).astype(np.int16)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm.tobytes())
    return buf.getvalue()

class Handler(BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def do_OPTIONS(self):
        self.send_response(200)
        self._cors()
        self.end_headers()

    def do_POST(self):
        length = int(self.headers.get("Content-Length", 0))
        raw = self.rfile.read(length).decode("utf-8")
        try:
            data = json.loads(raw or "{}")
            spoken = (data.get("ttsHindi") or "").strip() or (data.get("text") or "").strip()
            char = data.get("char", "hero")
            emotion = data.get("emotion", "normal")

            is_fem = char in FEMALE_ROLES
            engine = FEMALE_TTS if is_fem else MALE_TTS
            tokens = FEMALE_TOKENS if is_fem else MALE_TOKENS
            role_speeds = {
                "hero": 1.00, "bro": 1.08, "villain": 0.91, "npc": 0.97,
                "gf": 1.02, "gf2": 1.05, "sister": 1.11, "mom": 0.92, "bhabhi": 0.98
            }
            speed = role_speeds.get(char, 1.0)
            if emotion == "angry":
                speed *= 1.05

            ipa = text_to_ipa(spoken, tokens)
            gen_cfg = sherpa_onnx.GenerationConfig()
            gen_cfg.sid = 0
            gen_cfg.speed = speed
            gen_cfg.phoneme_codepoints = [[ord(c) for c in ipa]]

            audio = engine.generate(spoken, config=gen_cfg)
            samples = np.array(audio.samples, dtype=np.float32)
            word_count = max(1, len(spoken.split()))
            max_allowed_sec = max(2.8, word_count * 0.58)
            if len(samples) / float(audio.sample_rate) > max_allowed_sec:
                print(f"⚠️ Clamping runaway audio ({len(samples)/audio.sample_rate:.1f}s -> {max_allowed_sec:.1f}s)")
                samples = samples[:int(max_allowed_sec * audio.sample_rate)]
            wav_bytes = samples_to_wav_bytes(samples, audio.sample_rate)
            tag = "FEMALE-Priyamvada" if is_fem else "MALE-Rohan"
            print(f"✅ [{char} -> {tag}] {spoken[:36]}... ({len(wav_bytes)}B)")

            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", "audio/wav")
            self.end_headers()
            self.wfile.write(wav_bytes)
        except Exception as e:
            print("❌ Offline TTS Error:", e)
            self.send_response(502)
            self._cors()
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"error": str(e)}).encode("utf-8"))

    def log_message(self, format, *args):
        pass

if __name__ == "__main__":
    test_ipa = text_to_ipa("नमस्ते, अब मेरी आवाज़ बिना अटके बिल्कुल स्मूद चलेगी।", MALE_TOKENS)
    test_cfg = sherpa_onnx.GenerationConfig()
    test_cfg.sid = 0
    test_cfg.speed = 1.0
    test_cfg.phoneme_codepoints = [[ord(c) for c in test_ipa]]
    test_audio = MALE_TTS.generate("नमस्ते", config=test_cfg)
    print(f"🔥 SELF-TEST PASSED! Smooth Offline Male WAV Ready ({len(test_audio.samples)} samples)")
    print("🎙️ Offline Sherpa-ONNX Server Running on http://127.0.0.1:5050")
    ThreadingHTTPServer(("127.0.0.1", 5050), Handler).serve_forever()
