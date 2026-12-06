#!/usr/bin/env python3
"""Render the music, jingles and sound effects of Evolution Run into assets/audio/ (OGG/Opus).

    python -I tools/compose_audio.py SAMPLES_DIR [--only music-board sfx-merge ...] [-v]

SAMPLES_DIR holds a `samples.json` that maps each instrument to
{"zones": [[midi_note, layer, "inst/file.flac", (loop_start, loop_end)], ...], "gain": g} and the FLAC files it names
(all CC0 recordings, see assets/audio/CREDITS.md). Needs numpy, scipy and ffmpeg (FLAC decoding, libopus encoding).
The songs are note data in this file. Each note is played from the zone nearest in pitch, resampled to the right pitch,
panned, mixed, sent through a generated reverb and a limiter. Loops have their reverb and release tails folded back
onto their start, so they join without a gap or a click. The effects mix a few recorded notes with simple synthesis
(sine blips and sweeps, filtered noise) written below.
"""
import argparse, json, os, subprocess
import numpy as np
from scipy.ndimage import minimum_filter1d, uniform_filter1d
from scipy.signal import fftconvolve, lfilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'audio')
SR = 48000
CEIL = 10 ** (-1 / 20)          # music peak ceiling, -1 dBFS
TARGET_RMS = 10 ** (-17 / 20)   # every piece of music is brought to the same RMS before the limiter
SFX_PEAK = 10 ** (-4 / 20)      # effects peak at -4 dBFS, a little under the music
PERC = {'shaker', 'conga', 'bongo', 'tambourine', 'claves', 'triangle', 'woodblock', 'kick', 'snare', 'hat'}
# instrument: (pan -1..1, level in dB of its playing parts against the lead at 0, release in seconds);
# a song's 'levels' overrides the level
INST = {
    'flute': (.05, 0, .15), 'clarinet': (-.05, -1, .15), 'marimba': (.3, -8, .5), 'pizz': (-.3, -10, .25),
    'nylon': (-.15, -10, .7), 'upright': (0, -7, .3), 'horn': (-.25, -10, .2), 'trumpet': (.2, -6, .12),
    'brassstab': (.15, -10, .1), 'strings': (-.1, -8, .5), 'harp': (-.3, -9, 1.0), 'kalimba': (.35, -6, .8), 'epiano': (-.1, -6, .9),
    'vibes': (.2, -7, 1.2), 'glock': (.3, -10, 1.5), 'bells': (.1, -12, 2.0), 'shaker': (.45, -16, 0),
    'conga': (-.4, -14, 0), 'bongo': (.3, -16, 0), 'claves': (.5, -17, 0), 'woodblock': (-.5, -18, 0),
    'tambourine': (.5, -17, 0), 'triangle': (.55, -16, 0), 'kick': (0, -14, 0),
}
CH = {'C': [0, 4, 7], 'Dm': [2, 5, 9], 'Em': [4, 7, 11], 'F': [5, 9, 0], 'G': [7, 11, 2], 'Am': [9, 0, 4], 'G7': [7, 11, 2, 5]}
PC = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}

# ---------- notation ----------

def midi(name):
    """'C4' -> 60, 'F#5' -> 78, 'Bb3' -> 58, '38' -> 38."""
    if name.isdigit():
        return int(name)
    pc = PC[name[0]] + {'#': 1, 'b': -1}.get(name[1], 0)
    return 12 * (int(name[2:] if name[1] in '#b' else name[1:]) + 1) + pc


def mel(inst, text, vel=.7, at=0.0):
    """'D5/.5 B4/.5 r/1 G3+D4/2@.9' -> events (beat, beats, inst, note, vel). '@v' sets one note's velocity."""
    ev, t = [], at
    for tok in text.split():
        v = vel
        if '@' in tok:
            tok, v = tok.split('@'); v = float(v)
        notes, d = tok.split('/'); d = float(d)
        if notes != 'r':
            ev += [(t, d, inst, midi(n), v) for n in notes.split('+')]
        t += d
    return ev


def prog(text, bar):
    """'G C Am:2 D:2' -> [(start beat, beats, chord)], a bare chord lasting one bar."""
    out, t = [], 0.0
    for tok in text.split():
        name, _, n = tok.partition(':')
        n = float(n) if n else bar
        out.append((t, n, name)); t += n
    return out


def tones(ch, lo, n):
    out, m = [], lo
    while len(out) < n:
        if m % 12 in CH[ch]:
            out.append(m)
        m += 1
    return out


def bass(pr, inst, steps, lo, vel=.7):
    """steps: (beat in chord, 'r' root / '5' fifth / '8' octave, beats)."""
    ev = []
    for t, n, ch in pr:
        r = next(m for m in range(lo, lo + 12) if m % 12 == CH[ch][0])
        for b, deg, d in steps:
            if b < n:
                ev.append((t + b, d, inst, r + {'r': 0, '5': 7, '8': 12}[deg], vel))
    return ev


def comp(pr, inst, beats, lo, k, dur, vel=.5, spread=0.0):
    """Chord of k tones from lo up on each beat offset; spread (beats) rolls it upward like a strum."""
    ev = []
    for t, n, ch in pr:
        for b in beats:
            if b < n:
                ev += [(t + b + i * spread, min(dur, n - b), inst, m, vel) for i, m in enumerate(tones(ch, lo, k))]
    return ev


def arp(pr, inst, step, order, lo, k, vel=.45, dur=1.0):
    """Broken chord: indexes into the chord's k tones from lo, one every step beats."""
    ev = []
    for t, n, ch in pr:
        ts = tones(ch, lo, k)
        for i in range(int(round(n / step))):
            ev.append((t + i * step, dur, inst, ts[order[i % len(order)]], vel))
    return ev


def pad(pr, inst, lo, k, vel=.35, overlap=.25):
    return [(t, n + overlap, inst, m, vel) for t, n, ch in pr for m in tones(ch, lo, k)]


def perc(inst, pattern, bars, step, vel=.5, at=0.0):
    """pattern per bar: x/X = articulation 1 soft/loud, o/O = articulation 2, '.' = rest."""
    ev, bar = [], len(pattern) * step
    for b in range(bars):
        for i, c in enumerate(pattern):
            if c != '.':
                ev.append((at + b * bar + i * step, step, inst, 1 if c in 'xX' else 2, vel * (1.4 if c.isupper() else 1)))
    return ev


def shift(ev, at):
    return [(t + at, d, i, n, v) for t, d, i, n, v in ev]



# ---------- sampler ----------

class Sampler:
    def __init__(self, folder):
        self.dir = folder
        self.map = json.load(open(os.path.join(folder, 'samples.json'), encoding='utf-8'))
        self.cache, self.rr, self.used, self.tune = {}, {}, set(), {}

    def wave(self, rel):
        if rel not in self.cache:
            raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(self.dir, rel), '-ac', '1', '-f', 'f32le', '-'],
                                 capture_output=True, check=True).stdout
            self.cache[rel] = np.frombuffer(raw, np.float32).astype(np.float64)
        return self.cache[rel]

    def cents(self, rel, note):
        """How far a recording is from the note it is filed under, in cents, measured once from its strongest
        peak within a semitone and a half of that note's pitch. Some recorded tines and bars are 20 to 40 cents
        off, so every pitched note is corrected by this."""
        k = (rel, note)
        if k not in self.tune:
            x = self.wave(rel)[int(.1 * 44100):int(.6 * 44100)]
            if len(x) < 4096:
                self.tune[k] = 0.0
            else:
                n = 1 << 18
                sp = np.abs(np.fft.rfft((x - x.mean()) * np.hanning(len(x)), n))
                f = np.fft.rfftfreq(n, 1 / 44100)
                want = 440 * 2 ** ((note - 69) / 12)
                a, b = np.searchsorted(f, want * 2 ** (-1.5 / 12)), np.searchsorted(f, want * 2 ** (1.5 / 12))
                self.tune[k] = float(1200 * np.log2(f[a + np.argmax(sp[a:b])] / want)) if b > a else 0.0
        return self.tune[k]

    def note(self, inst, note, vel, seconds, rel):
        info = self.map[inst]
        self.used.add(inst)
        z = pick_zone(info['zones'], note, 1 if vel >= .65 else 0, self.rr)
        src, ratio = self.wave(z[2]), 2 ** ((note - z[0]) / 12) * 44100 / SR
        if inst not in PERC:
            ratio *= 2 ** (-self.cents(z[2], z[0]) / 1200)
        if inst in PERC:
            n_out = int(len(src) / ratio)
        else:
            n_out = int((seconds + rel) * SR)
            if len(z) >= 5:
                src = sustain(src, z[3], z[4], int(n_out * ratio) + 2)
            n_out = min(n_out, int((len(src) - 1) / ratio))
        y = np.interp(np.arange(n_out) * ratio, np.arange(len(src)), src)
        if inst not in PERC:
            a, b = int(seconds * SR), int(rel * SR)
            env = np.ones(n_out)
            if a < n_out:
                env[a:a + b] = np.cos(np.linspace(0, np.pi / 2, b))[:max(0, n_out - a)]
                env[a + b:] = 0
            y *= env
        k = min(64, n_out)
        y[:k] *= np.linspace(0, 1, k)     # no click where a sample starts or stops mid-wave
        y[-k:] *= np.linspace(1, 0, k)
        return y * info.get('gain', 1) * vel ** 1.2


def pick_zone(zones, note, layer, rr):
    """Nearest zone in pitch (a higher one on a tie, so it is pitched down), the asked layer if that note has it,
    and the round-robin copies of that note and layer in turn."""
    best = min({z[0] for z in zones}, key=lambda m: (abs(m - note), -m))
    same = [z for z in zones if z[0] == best]
    pick = [z for z in same if z[1] == layer] or same
    k = (id(zones), best, layer)
    rr[k] = rr.get(k, -1) + 1
    return pick[rr[k] % len(pick)]


def sustain(x, ls, le, need):
    """Extend a sample past its end by repeating its loop region, with a short crossfade at each join."""
    le, xf = min(le, len(x)), 1000
    if need <= len(x) or le - ls < 4 * xf:
        return x
    out, seg, fade = x[:le], x[ls:le], np.linspace(0, 1, xf)
    while len(out) < need:
        out = np.concatenate([out[:-xf], out[-xf:] * (1 - fade) + seg[:xf] * fade, seg[xf:]])
    return out



# ---------- mixing ----------

def impulse(t60, seconds, seed):
    rng = np.random.default_rng(seed)
    n = int(seconds * SR)
    env = np.exp(-6.9 * np.arange(n) / (t60 * SR))
    ir = rng.standard_normal((n, 2)) * env[:, None]
    ir = lfilter([.35], [1, -.65], ir, axis=0)           # darker tail
    ir = np.vstack([np.zeros((int(.018 * SR), 2)), ir])  # pre-delay
    return ir / np.sqrt((ir ** 2).sum(axis=0))


def render(sm, song):
    spb = 60 / song['bpm']
    rng = np.random.default_rng(7)
    ev = sorted(song['events'], key=lambda e: e[0])
    loop_n = int(round(song['beats'] * spb * SR)) if song['loop'] else None
    t60 = song.get('t60', 1.6)
    n = int((max(e[0] + e[1] for e in ev) * spb + 3 + t60 * 1.5) * SR)
    stems = {}
    for t, d, inst, note, vel in ev:
        pan, _, rel = INST[inst]
        v = min(1.0, vel * rng.uniform(.93, 1.05))
        y = sm.note(inst, note, v, d * spb, song.get('rel', {}).get(inst, rel))
        s = int((t * spb + rng.uniform(0, .008)) * SR)
        buf = stems.setdefault(inst, np.zeros((n, 2)))
        k = min(len(y), n - s)
        p = (pan + 1) * np.pi / 4
        buf[s:s + k, 0] += y[:k] * np.cos(p)
        buf[s:s + k, 1] += y[:k] * np.sin(p)
    for inst, buf in stems.items():
        buf *= 10 ** (song.get('levels', {}).get(inst, INST[inst][1]) / 20) / active_rms(buf)
    dry = sum(stems.values())
    ir = impulse(t60, t60 * 1.5, 11)
    wet = np.stack([fftconvolve(dry[:, c], ir[:, c])[:n] for c in range(2)], axis=1)
    out = dry + wet * song.get('wet', .18)
    if loop_n:
        tail = out[loop_n:]
        while len(tail):                     # fold everything past the loop end back onto the start
            k = min(len(tail), loop_n)
            out[:k] += tail[:k]
            tail = tail[k:]
        out = out[:loop_n]
    else:
        out = out[:int(song['dur'] * SR)]       # a jingle is cut at its length and fades over its last 0.4 s
        f = min(len(out), int(.4 * SR))
        out[-f:] *= np.linspace(1, 0, f)[:, None]
    return master(out, bool(loop_n)), {k: active_rms(v) for k, v in stems.items()}


def rms(x):
    return float(np.sqrt(np.mean(x ** 2)) + 1e-12)


def active_rms(x):
    """RMS of the 50 ms windows where the part is playing, so a part that rests half the time still gets its level."""
    w = int(.05 * SR)
    e = (x[:len(x) // w * w] ** 2).reshape(-1, w * 2).mean(axis=1)
    return float(np.sqrt(e[e > e.max() * 1e-4].mean()) + 1e-12)


def master(x, loop):
    x = x * (TARGET_RMS / rms(x))
    w = int(.01 * SR) | 1
    pad = w * 4
    ext = np.vstack([x[-pad:], x, x[:pad]]) if loop else np.pad(x, ((pad, pad), (0, 0)))
    peak = np.abs(ext).max(axis=1)
    g = np.minimum(1, CEIL * .93 / np.maximum(peak, 1e-9))   # a little headroom for the encoder
    g = uniform_filter1d(minimum_filter1d(g, w * 2 + 1), w * 2 + 1)
    return (ext * g[:, None])[pad:pad + len(x)].astype(np.float32)


def encode(x, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-',
                    '-c:a', 'libopus', '-b:a', '128k', '-map_metadata', '-1', path], input=x.tobytes(), check=True)


def check(path, loop):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'],
                         capture_output=True, check=True).stdout
    y = np.frombuffer(raw, np.float32).reshape(-1, 2)
    db = lambda v: 20 * np.log10(max(v, 1e-9))
    line = f'{os.path.relpath(path, ROOT)}: {len(y) / SR:.2f} s, peak {db(np.abs(y).max()):.1f} dBFS, rms {db(rms(y)):.1f} dBFS'
    line += f', first sample {np.abs(y[0]).max():.4f}, last {np.abs(y[-1]).max():.4f}'
    if loop:
        k = int(.05 * SR)
        line += f', seam: last 50 ms {db(rms(y[-k:])):.1f} dB / first 50 ms {db(rms(y[:k])):.1f} dB, ' \
                f'jump {np.abs(y[-1] - y[0]).max():.4f} (99% of steps inside are below {np.percentile(np.abs(np.diff(y, axis=0)), 99):.4f})'
    print(line)


def selftest():
    zones = [[55, 0, 'a'], [55, 1, 'b'], [62, 0, 'c'], [69, 0, 'd'], [69, 0, 'e']]
    rr = {}
    assert pick_zone(zones, 57, 1, rr)[2] == 'b'      # nearest is 55, layer 1 exists
    assert pick_zone(zones, 59, 0, rr)[2] == 'c'      # 59 is 3 above 55 and 3 below 62: take 62, pitched down
    assert pick_zone(zones, 70, 1, rr)[2] == 'd'      # no layer 1 at 69: fall back to layer 0
    assert pick_zone(zones, 70, 1, rr)[2] == 'e'      # round robin
    assert pick_zone(zones, 20, 0, rr)[0] == 55 and pick_zone(zones, 120, 0, rr)[0] == 69
    assert midi('C4') == 60 and midi('F#5') == 78 and midi('Bb3') == 58 and midi('A0') == 21
    assert tones('G', 60, 3) == [62, 67, 71] and tones('G7', 48, 4) == [50, 53, 55, 59]
    assert mel('flute', 'C5/.5 r/1 E5+G5/2')[-1][:2] == (1.5, 2) and len(mel('flute', 'E5+G5/1')) == 2
    x = np.sin(np.arange(10000) * .05)
    y = sustain(x, 4000, 8000, 30000)
    assert len(y) >= 30000 and np.allclose(y[:7000], x[:7000])


# ---------- music ----------

def board():
    """C major, 110 BPM, 56 bars: A A2 B A C B A2. Ends on the C it starts on."""
    B = 4
    A1 = ('E5/1 G5/.5 E5/.5 C5/1 D5/1  E5/1 A5/1 G5/.5 E5/.5 C5/1  A5/1 F5/.5 A5/.5 C6/1 A5/1  G5/1.5 F5/.5 D5/1 B4/1 '
          'E5/1 G5/.5 E5/.5 C5/1 E5/1  A5/1.5 G5/.5 E5/1 C5/1  F5/.5 A5/.5 C6/1 B5/.5 G5/.5 D5/1  C6/2 G5/1 E5/1')
    A2 = ('E5/1 G5/.5 E5/.5 C5/1 D5/1  E5/1 A5/1 G5/.5 E5/.5 C5/1  A5/1 F5/.5 A5/.5 C6/1 A5/1  G5/1.5 F5/.5 D5/1 B4/1 '
          'G5/1 C6/.5 G5/.5 E6/1 D6/1  C6/1 A5/.5 C6/.5 E6/1 C6/1  F5/.5 A5/.5 C6/1 B5/.5 G5/.5 D6/1  E6/.5 C6/.5 G5/1 C6/2')
    Bm = ('C6/1.5 A5/.5 F5/1 A5/1  B5/1.5 G5/.5 D5/1 G5/1  G5/1 B5/1 E6/1 D6/1  C6/1.5 B5/.5 A5/1 E5/1 '
          'A5/.5 C6/.5 F6/1 E6/1 C6/1  D6/1.5 B5/.5 G5/1 B5/1  C6/1 E6/1 D6/1 B5/1  C6/3 r/1')
    Cm = ('F5/1 A5/1 D6/1 A5/1  G5/1 B5/1 D6/1 B5/1  E5/1 G5/1 C6/2  A5/1 C6/1 E6/1 C6/1 '
          'D6/1.5 C6/.5 A5/1 F5/1  G5/1 B5/1 D6/1 G6/1  E6/1 C6/1 G5/1 E5/1  E5/1 G5/1 C6/2')
    P = {'A': 'C Am F G C Am F:2 G:2 C', 'B': 'F G Em Am F G C:2 G:2 C', 'C': 'Dm G C Am Dm G C:2 G:2 C'}
    form = [('A', A1), ('A', A2), ('B', Bm), ('A', A1), ('C', Cm), ('B', Bm), ('A', A2)]
    ev, at = [], 0.0
    for k, (name, melody) in enumerate(form):
        pr = prog(P[name], B)
        bars = int(sum(n for _, n, _ in pr) / B)
        bridge, big = name == 'C', k in (2, 5)
        e = bass(pr, 'upright', [(0, 'r', .9), (2, '5', .9), (3.5, 'r', .4)], 40, .75)
        e += comp(pr, 'pizz', [1, 3], 62, 3, .5, .5)
        if bridge:
            e += mel('vibes', melody, .6) + arp(pr, 'marimba', 1, [0, 1, 2, 1], 60, 3, .4, 1)
            e += pad(pr, 'strings', 59, 3, .4, .5) + arp(pr, 'epiano', .5, [0, 1, 2, 1], 60, 3, .3, .9)
            e += perc('shaker', 'x.x.x.x.', bars, .5, .35) + perc('woodblock', '....x...', bars, .5, .4)
        else:
            e += mel('clarinet' if name == 'B' else 'flute', melody, .7)
            e += perc('shaker', 'XoxoXoxo', bars, .5, .45) + perc('claves', '..x...x.', bars, .5, .5)
            e += perc('conga', 'x.o.x.xo', bars, .5, .5) + perc('kick', 'X...x...', bars, .5, .35)
        if name == 'A' and k in (1, 6):
            e += arp(pr, 'epiano', .5, [0, 1, 2, 1, 2, 1, 2, 1], 60, 3, .35, .9)
            e += mel('glock', 'C7/.5 G6/.5 E7/1', .35, 28)
        if big:
            e += arp(pr, 'marimba', .5, [0, 1, 2, 3, 2, 1, 2, 3], 67, 4, .4, .5)
            e += perc('tambourine', '..x...x.', bars, .5, .45)
            e += mel('glock', 'G6/.5 C7/.5 E7/.5 G7/1.5', .35, 28)
        ev += shift(e, at)
        at += bars * B
    return dict(bpm=110, beats=at, loop=True, events=ev, t60=1.6,
                levels={'flute': 0, 'clarinet': -1, 'vibes': -3, 'strings': -10, 'epiano': -7, 'glock': -11})


def map_music():
    """C major, 64 BPM, 24 bars (90 s): a slow harp bed, vibes, strings and a gentle flute. Ends on the C it starts on."""
    B = 4
    pr = prog('C:8 Am:8 F:8 G:8 C:8 Em:8 F:8 Dm:8 Am:8 F:8 G:8 C:8', B)
    ev = pad(pr, 'strings', 59, 3, .3, .5) + bass(pr, 'upright', [(0, 'r', 7)], 36, .4)
    ev += arp(pr, 'harp', 1, [0, 1, 2, 3, 4, 3, 2, 1], 48, 5, .38, 2)
    ev += comp(pr, 'vibes', [0, 4], 60, 3, 3.5, .35, spread=.08)
    flute = ['r/8', 'r/8', 'A5/3 C6/1 A5/2 G5/2', 'B5/3 G5/1 D5/2 B4/2', 'E5/3 G5/1 C6/4', 'B5/3 G5/1 E5/2 G5/2',
             'A5/2 C6/2 F6/3 E6/1', 'D6/3 A5/1 F5/2 A5/2', 'C6/3 A5/1 E5/2 A5/2', 'A5/4 C6/2 A5/2', 'B5/3 D6/1 G6/4',
             'G5/3 E5/1 C5/4']
    for i, m in enumerate(flute):
        ev += mel('flute', m, .5, i * 8)
    for at, m in ((32, 'G5/1 C6/1 E6/2'), (48, 'A5/1 C6/1 F6/2'), (72, 'E6/1 G6/1 C7/2')):
        ev += mel('epiano', m, .4, at)
    ev += mel('glock', 'E7/4', .3, 16) + mel('glock', 'C7/4', .3, 56) + mel('bells', 'C6/4', .3, 40)
    return dict(bpm=64, beats=96, loop=True, events=ev, t60=3.0, wet=.32,
                levels={'harp': -5, 'strings': -9, 'vibes': -8, 'epiano': -6, 'upright': -10, 'glock': -12},
                rel={'strings': 1.2, 'flute': .5})


def results():
    """A happy end-of-game tune, 6 s, ending on a held C chord."""
    pr = prog('C F G C', 4)
    ev = mel('flute', 'E5/.5 G5/.5 C6/1 B5/.5 A5/.5 G5/1 F5/.5 A5/.5 D6/1 C6/.5 B5/.5 G5/1 C6/4', .75)
    ev += mel('marimba', 'E5/.5 G5/.5 C6/1 B5/.5 A5/.5 G5/1 F5/.5 A5/.5 D6/1 C6/.5 B5/.5 G5/1', .5)
    ev += bass(pr[:3], 'upright', [(0, 'r', .9), (2, '5', .9)], 40, .75) + bass(pr[3:], 'upright', [(0, 'r', 4)], 36, .75)
    ev += comp(pr[:3], 'pizz', [1, 3], 62, 3, .5, .5)
    ev += shift(pad(pr[3:], 'strings', 59, 3, .5, .5), 8) + shift(pad(pr[3:], 'horn', 50, 2, .4, .5), 8)
    ev += shift(comp(pr[3:], 'marimba', [0], 55, 4, 4, .5, .04), 8)
    ev += mel('glock', 'G6/.25 C7/.25 E7/.25 G7/2', .5, 8.25) + mel('bells', 'C5/3', .4, 8) + mel('triangle', '1/1', .5, 8)
    return dict(bpm=120, beats=12, loop=False, dur=6.0, events=ev, t60=1.6, wet=.2,
                levels={'flute': 0, 'marimba': -8, 'strings': -8, 'glock': -8, 'horn': -9},
                rel={'flute': .8, 'strings': 1.5, 'horn': 1.5, 'marimba': 1.5, 'bells': 2})


def new_era():
    """'You evolved!': a rising run, a bright vibes and flute call and a sparkle, 5 s. No brass: the game ducks the
    music under it, but a held trumpet still sounded harsh against the song."""
    run = ' '.join(f'{n}/.25' for n in 'C5 D5 E5 F5 G5 A5 B5 C6'.split())
    ev = mel('marimba', run, .7) + mel('flute', run, .6) + mel('glock', run.replace('5', '6').replace('C6/.25', 'C7/.25'), .45)
    ev += mel('flute', 'G5/.5 C6/.5 E6/3', .8, 2) + mel('vibes', 'G5/.5 C6/.5 E6/3', .6, 2)
    ev += mel('marimba', 'C5+E5+G5/.5', .6, 2) + mel('marimba', 'C5+E5+G5/.5', .5, 2.5)
    ev += shift(pad(prog('C:6', 6), 'strings', 59, 3, .5, 0), 2)
    ev += mel('upright', 'C2/2', .8, 2) + mel('glock', 'G6/.125 C7/.125 E7/.125 G7/.125 C8/1', .5, 4.5)
    ev += mel('bells', 'C6/2', .4, 4.5) + mel('triangle', '1/1', .55, 4.5) + mel('tambourine', '1/1', .5, 2)
    return dict(bpm=120, beats=10, loop=False, dur=5.0, events=ev, t60=1.6, wet=.2,
                levels={'flute': 0, 'vibes': -3, 'marimba': -6, 'glock': -7, 'strings': -9, 'upright': -8},
                rel={'flute': .8, 'vibes': 1.5, 'strings': 1.2, 'glock': 1.5})


MUSIC = {'music-board': board, 'music-map': map_music, 'jingle-results': results, 'jingle-new-era': new_era}


# ---------- effects ----------

def blip(f0, f1, dur, decay, a=.004):
    """A sine that glides from f0 to f1 Hz (a bubble), with a touch of second harmonic."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    ph = 2 * np.pi * np.cumsum(f0 * (f1 / f0) ** (t / dur)) / SR
    return (np.sin(ph) + .15 * np.sin(2 * ph)) * np.minimum(1, t / a) * np.exp(-t / decay)


def swoosh(f0, f1, dur, q=.7, shape=3):
    """Band-passed noise whose centre glides from f0 to f1 Hz, with a smooth rise and fall (a whoosh)."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = 2 * np.sin(np.pi * np.minimum(f0 * (f1 / f0) ** (t / dur), SR / 6) / SR)
    x = np.random.default_rng(3).standard_normal(n)
    y, lp, bp = np.empty(n), 0.0, 0.0
    for i in range(n):                              # state-variable filter
        lp += f[i] * bp
        bp += f[i] * (x[i] - lp - q * bp)
        y[i] = bp
    return y / np.abs(y).max() * np.sin(np.pi * t / dur) ** shape


def thud(dur=.3):
    n = int(dur * SR)
    t = np.arange(n) / SR
    return blip(110, 45, dur, .07) + .3 * lfilter([.1], [1, -.9], np.random.default_rng(5).standard_normal(n)) * np.exp(-t / .02)


class Bus:
    def __init__(self, sm, dur):
        self.sm, self.dur, self.buf = sm, dur, np.zeros((int(dur * SR) + SR, 2))

    def add(self, y, at=0.0, g=1.0, pan=0.0):
        s = int(at * SR)
        y = y[:len(self.buf) - s] * g
        p = (pan + 1) * np.pi / 4
        self.buf[s:s + len(y), 0] += y * np.cos(p)
        self.buf[s:s + len(y), 1] += y * np.sin(p)

    def note(self, inst, name, at, vel=.6, d=.25, rel=.5, g=1.0, pan=0.0):
        self.add(self.sm.note(inst, midi(name), vel, d, rel), at, g, pan)


def sfx_place(b):
    b.add(blip(140, 380, .1, .04), 0, .8); b.add(swoosh(600, 250, .12, .9, 1), 0, .25)
    b.note('marimba', 'C4', .02, .4, .1, .25, .5)

def sfx_merge(b):
    for i, (f0, f1) in enumerate(((400, 700), (600, 1000), (900, 1500))):
        b.add(blip(f0, f1, .07, .03), i * .06, .6)
    b.note('marimba', 'G5', .1, .6, .15, .4, .9); b.note('glock', 'C7', .17, .5, .2, .6, .5)

def sfx_combo(b):
    for i, (f0, f1) in enumerate(((700, 1200), (1000, 1700), (1400, 2300))):
        b.add(blip(f0, f1, .06, .025), i * .05, .45)
    for i, n in enumerate('C6 E6 G6 C7'.split()):
        b.note('kalimba' if i < 2 else 'glock', n, .08 + i * .06, .6, .15, .5, .8, pan=-.2 + .13 * i)
    b.note('bells', 'C6', .3, .35, .2, .7, .4)

def sfx_button(b):
    b.note('claves', '1', 0, .45, .05, 0, 1.0); b.add(blip(1500, 1100, .04, .012), 0, .3)

def sfx_window(b):
    b.add(swoosh(300, 1800, .25, .8, 1.5), 0, .7); b.add(blip(450, 800, .1, .04), .13, .5)
    b.note('marimba', 'G5', .16, .35, .1, .3, .5)

def sfx_collect(b):
    for i, n in enumerate('C6 E6 G6'.split()):
        b.note('marimba' if i < 2 else 'kalimba', n, i * .07, .65, .12, .35, 1.0, pan=-.2 + .2 * i)
    b.note('glock', 'C7', .21, .5, .2, .7, .6)

def sfx_grow(b):
    for i, n in enumerate('C5 D5 E5 G5 A5'.split()):
        b.note('vibes' if i % 2 else 'marimba', n, .08 + i * .17, .5, .2, .4, .8)
        b.add(blip(300 + i * 90, 520 + i * 130, .08, .035), i * .17, .4)
    b.add(swoosh(250, 1200, .9, .9, 1), 0, .3); b.note('glock', 'C7', .8, .4, .2, .5, .5)

def sfx_grown(b):
    for i, n in enumerate('C6 E6 G6 C7'.split()):
        b.note('vibes' if i < 3 else 'glock', n, i * .1, .6, .3, 1.0, .9, pan=-.3 + .2 * i)
    b.note('bells', 'C6', .35, .45, .4, 1.2, .6); b.note('harp', 'C5', 0, .5, .6, 1.0, .6)

def sfx_error(b):
    b.add(blip(300, 240, .16, .06, .008), 0, .8); b.add(blip(250, 190, .2, .08, .008), .15, .8)

def sfx_meteor(b):
    b.add(swoosh(3000, 350, .62, .8, 1.2), 0, .9); b.add(thud(), .62, 1.0)
    b.note('woodblock', '1', .62, .4, .05, 0, .5)

def sfx_mutation(b):
    for i, n in enumerate('C6 D6 E6 G6 A6 C7 D7 E7 G7 A7'.split()):
        b.note('glock' if i % 2 else 'vibes', n, i * .07, .45 + i * .02, .2, .5, .7, pan=np.sin(i * 1.7) * .5)
    b.add(blip(600, 2400, .7, .5, .05), 0, .25); b.note('bells', 'C7', .65, .4, .2, .8, .6)

def sfx_unlock(b):
    b.add(blip(300, 1200, .06, .03), 0, .7); b.note('marimba', 'C5', .03, .6, .1, .3, .7)
    for i, n in enumerate('E6 G6 C7'.split()):
        b.note('glock', n, .1 + i * .06, .55, .2, .6, .8, pan=-.2 + .2 * i)
    b.note('bells', 'C6', .1, .4, .2, .8, .5)

def sfx_buy(b):
    b.note('triangle', '1', 0, .6, .1, 0, .7); b.note('marimba', 'G5', .03, .6, .1, .3, .8)
    b.note('marimba', 'C6', .13, .65, .12, .4, .9); b.note('glock', 'E7', .13, .5, .2, .7, .5)
    b.note('kalimba', 'G6', .22, .5, .15, .5, .6)

def sfx_pocket(b):
    b.add(swoosh(2500, 1800, .03, .6, 1), 0, .7); b.add(blip(260, 150, .08, .03), 0, .7)
    b.note('woodblock', '1', .005, .45, .05, 0, .5)


SFX = {'sfx-place': (sfx_place, .3), 'sfx-merge': (sfx_merge, .55), 'sfx-combo': (sfx_combo, .7), 'sfx-button': (sfx_button, .15),
       'sfx-window': (sfx_window, .4), 'sfx-collect': (sfx_collect, .6), 'sfx-grow': (sfx_grow, 1.0), 'sfx-grown': (sfx_grown, 1.5),
       'sfx-error': (sfx_error, .4), 'sfx-meteor': (sfx_meteor, 1.0), 'sfx-mutation': (sfx_mutation, 1.1),
       'sfx-unlock': (sfx_unlock, .75), 'sfx-buy': (sfx_buy, .65), 'sfx-pocket': (sfx_pocket, .22)}


def render_sfx(sm, make, dur, trim=1.0):
    b = Bus(sm, dur)
    make(b)
    ir = impulse(.6, .8, 13)                                  # a small room, the same for every effect
    wet = np.stack([fftconvolve(b.buf[:, c], ir[:, c])[:len(b.buf)] for c in range(2)], axis=1)
    x = (b.buf + .12 * wet)[:int(dur * SR)]
    f = int(min(.06, dur / 4) * SR)
    x[-f:] *= np.linspace(1, 0, f)[:, None]
    k = int(.002 * SR)
    x[:k] *= np.linspace(0, 1, k)[:, None]                    # clean start
    return (x * SFX_PEAK / np.abs(x).max() * trim).astype(np.float32)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('samples', help='folder with samples.json and the FLAC files')
    ap.add_argument('--only', nargs='*', help='file names without .ogg, e.g. music-board sfx-merge')
    ap.add_argument('-v', action='store_true', help='print the level of each instrument')
    a = ap.parse_args()
    selftest()
    sm = Sampler(a.samples)
    for name in list(MUSIC) + list(SFX):
        if a.only and name not in a.only:
            continue
        sm.used.clear()
        if name in MUSIC:
            song = MUSIC[name]()
            x, stems = render(sm, song)
            loop = song['loop']
            if a.v:
                top = max(stems.values())
                print(f'{name}: ' + ', '.join(f'{k} {20 * np.log10(v / top):.0f}' for k, v in sorted(stems.items(), key=lambda kv: -kv[1])))
        else:
            make, dur = SFX[name]
            x, loop = render_sfx(sm, make, dur, .6 if name == 'sfx-error' else 1.0), False  # a steady tone sounds louder than its peak
        path = os.path.join(OUT, name + '.ogg')
        encode(x, path)
        check(path, loop)
        print('   instruments:', ', '.join(sorted(sm.used)) or 'none (synthesis only)')


if __name__ == '__main__':
    main()
