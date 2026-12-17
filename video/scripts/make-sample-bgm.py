#!/usr/bin/env python3
"""合成 14.4 秒示例配乐（100 BPM，无版权素材），输出 48kHz 立体声 WAV。

用法：
    python3 scripts/make-sample-bgm.py public/assets/bgm/sample-beat.wav
"""

import array
import math
import random
import struct
import sys
import wave

SAMPLE_RATE = 48000
BPM = 100
BEAT = 60 / BPM
DURATION = 14.4
TOTAL = int(SAMPLE_RATE * DURATION)
RNG = random.Random(20261217)


def add_tone(buf, start, length, freq_start, freq_end, amp, decay, wave_fn):
    """往单声道缓冲叠加一段带指数衰减的音符"""
    i0 = int(start * SAMPLE_RATE)
    n = int(length * SAMPLE_RATE)
    phase = 0.0
    for k in range(n):
        idx = i0 + k
        if idx >= TOTAL:
            break
        p = k / max(1, n - 1)
        freq = freq_start + (freq_end - freq_start) * p
        phase += 2 * math.pi * freq / SAMPLE_RATE
        env = math.exp(-decay * k / SAMPLE_RATE) * min(1.0, k / (0.004 * SAMPLE_RATE))
        buf[idx] += wave_fn(phase) * env * amp


def sine(p):
    return math.sin(p)


def square(p):
    return 1.0 if math.sin(p) >= 0 else -1.0


def saw(p):
    x = (p / (2 * math.pi)) % 1.0
    return 2.0 * x - 1.0


def add_noise(buf, start, length, amp, decay):
    """高频噪声，用作踩镲"""
    i0 = int(start * SAMPLE_RATE)
    n = int(length * SAMPLE_RATE)
    prev = 0.0
    for k in range(n):
        idx = i0 + k
        if idx >= TOTAL:
            break
        white = RNG.uniform(-1.0, 1.0)
        high = white - prev  # 简单高通
        prev = white
        env = math.exp(-decay * k / SAMPLE_RATE)
        buf[idx] += high * env * amp


def main(out_path: str) -> None:
    mono = [0.0] * TOTAL
    beats = int(DURATION / BEAT) + 1

    # 四小节循环：A 小七和弦走向 Am - F - C - G
    chords = [
        (220.0, 261.63, 329.63),  # Am
        (174.61, 220.0, 261.63),  # F
        (261.63, 329.63, 392.0),  # C
        (196.0, 246.94, 293.66),  # G
    ]

    for b in range(beats):
        t = b * BEAT
        if t > DURATION:
            break
        beat_in_bar = b % 4

        # 底鼓：每拍一下，重拍更响
        add_tone(mono, t, 0.22, 115.0, 44.0, 0.62 if beat_in_bar == 0 else 0.48, 16.0, sine)
        # 拍手/军鼓：第 2、4 拍
        if beat_in_bar in (1, 3):
            add_noise(mono, t, 0.16, 0.22, 26.0)
        # 踩镲：反拍
        add_noise(mono, t + BEAT / 2, 0.06, 0.10, 60.0)
        # 贝斯：跟随和弦根音
        root = chords[(b // 4) % len(chords)][0] / 2
        add_tone(mono, t, BEAT * 0.9, root, root, 0.26, 2.0, square)

    # 和弦垫底，每小节（4 拍）换一次
    bar_count = int(DURATION / (BEAT * 4)) + 1
    for bar in range(bar_count):
        start = bar * BEAT * 4
        notes = chords[bar % len(chords)]
        for note in notes:
            i0 = int(start * SAMPLE_RATE)
            n = int(BEAT * 4 * SAMPLE_RATE)
            phase = 0.0
            for k in range(n):
                idx = i0 + k
                if idx >= TOTAL:
                    break
                phase += 2 * math.pi * note / SAMPLE_RATE
                env = min(1.0, k / (0.12 * SAMPLE_RATE)) * min(
                    1.0, (n - k) / (0.25 * SAMPLE_RATE)
                )
                mono[idx] += math.sin(phase) * env * 0.055

    # 八分音符琶音，提供轻快的推进感
    arp_scale = [440.0, 523.25, 659.25, 783.99, 880.0, 659.25, 523.25, 659.25]
    step = BEAT / 2
    steps = int(DURATION / step) + 1
    for s in range(steps):
        note = arp_scale[s % len(arp_scale)]
        add_tone(mono, s * step, step * 0.85, note, note, 0.075, 14.0, sine)

    # 首尾淡入淡出
    fade_in = int(0.08 * SAMPLE_RATE)
    fade_out = int(0.5 * SAMPLE_RATE)
    for k in range(fade_in):
        mono[k] *= k / fade_in
    for k in range(fade_out):
        idx = TOTAL - 1 - k
        mono[idx] *= k / fade_out

    # 峰值归一到 0.85，留出余量
    peak = max(abs(v) for v in mono) or 1.0
    gain = 0.85 / peak
    out = array.array("h")
    for v in mono:
        sample = max(-1.0, min(1.0, v * gain))
        out.append(int(sample * 32767))

    stereo = array.array("h", [0] * (TOTAL * 2))
    for i, sample in enumerate(out):
        # 轻微左右声道差异，避免完全单声道
        left = int(sample * 0.98)
        right = sample
        stereo[i * 2] = left
        stereo[i * 2 + 1] = right

    with wave.open(out_path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(stereo.tobytes())

    print(f"wrote {out_path}: {DURATION}s, {SAMPLE_RATE}Hz, stereo")


if __name__ == "__main__":
    target = sys.argv[1] if len(sys.argv) > 1 else "public/assets/bgm/sample-beat.wav"
    main(target)
