"""Speaks a line and finds the start and end of every sound in it.

The voice is Kokoro (Apache 2.0). The sounds are then found in the recording itself by a second program, PocketSphinx,
so the mouth follows what is heard. Needs: pip install kokoro-onnx pocketsphinx soundfile scipy, ffmpeg, and Kokoro's two
files from github.com/thewh1teagle/kokoro-onnx (release model-files-v1.0).

    python line.py MODELS OUT ID VOICE SPEED "The words."
"""

import json
import re
import subprocess
import sys

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro
from pocketsphinx import Decoder
from scipy.signal import resample_poly

models, out, name, voice, speed, text = sys.argv[1:]
RATE = 24000
QUIET = 0.3

kokoro = Kokoro(f"{models}/kokoro-v1.0.onnx", f"{models}/voices-v1.0.bin")
sound, rate = kokoro.create(text, voice=voice, speed=float(speed), lang="en-us", trim=True)
assert rate == RATE
rest = np.zeros(int(RATE * QUIET), np.float32)
sound = np.concatenate([rest, sound.squeeze() * 0.9 / np.abs(sound).max(), rest, rest])
sf.write(f"{out}/{name}.wav", sound, RATE, subtype="PCM_16")
subprocess.run(
    ["ffmpeg", "-v", "error", "-y", "-i", f"{out}/{name}.wav", "-af", "atempo=0.5", "-c:a", "pcm_s16le"]
    + [f"{out}/{name}-slow.wav"],
    check=True,
)

pcm = (np.clip(resample_poly(sound, 2, 3), -1, 1) * 32767).astype("<i2").tobytes()
finder = Decoder(samprate=16000, bestpath=False, lm=None)
finder.set_align_text(re.sub("[^a-z ' ]", "", re.sub("[-.,!?]", " ", text.lower())))
for step in ("words", "sounds"):
    if step == "sounds":
        finder.set_alignment()
    finder.start_utt()
    finder.process_raw(pcm, full_utt=True)
    finder.end_utt()

words, sounds = [], []
for w in finder.get_alignment():
    if w.name.isalpha() or "'" in w.name or "(" in w.name:
        plain = re.sub(r"\(.*", "", w.name)
        if plain.isalpha() or "'" in plain:
            words.append([plain, w.start / 100, (w.start + w.duration) / 100])
    for p in w:
        a, b = p.start / 100, (p.start + p.duration) / 100
        part = sound[int(a * RATE) : int(b * RATE)]
        sounds.append([p.name, a, b, round(float(np.sqrt((part**2).mean())), 4)])
with open(f"{out}/{name}.json", "w") as f:
    json.dump({"text": text, "length": len(sound) / RATE, "words": words, "sounds": sounds}, f)
print(name, round(len(sound) / RATE, 2), " ".join(w[0] for w in words))
print(" ".join(f"{p}{a:.2f}" for p, a, _, _ in sounds))
