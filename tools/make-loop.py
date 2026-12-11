import wave, sys, math
import numpy as np

def read_wav(path):
    with wave.open(path, 'rb') as w:
        sr = w.getframerate()
        ch = w.getnchannels()
        width = w.getsampwidth()
        assert width == 2, 'expect 16-bit wav'
        raw = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)
    data = raw.reshape(-1, ch).astype(np.float32) / 32768.0
    return data, sr

def write_wav(path, data, sr):
    pcm = np.clip(data, -1, 1)
    pcm = (pcm * 32767).astype(np.int16)
    with wave.open(path, 'wb') as w:
        w.setnchannels(pcm.shape[1])
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm.tobytes())

def loop_segment(data, sr, start, end, xfade):
    seg = data[int(start*sr):int(end*sr)]
    n = int(xfade*sr)
    head = seg[:n]
    tail = seg[-n:]
    body = seg[n:]
    t = np.linspace(0, 1, n, endpoint=False).reshape(-1, 1)
    fade_out = np.cos(t * math.pi / 2)
    fade_in = np.sin(t * math.pi / 2)
    mixed = tail * fade_out + head * fade_in
    out = np.concatenate([body[:-n], mixed], axis=0)
    peak = float(np.max(np.abs(out)))
    if peak > 0.94:
        out = out * (0.94 / peak)
    return out

if __name__ == '__main__':
    src, dst, start, end, xfade = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4]), float(sys.argv[5])
    data, sr = read_wav(src)
    out = loop_segment(data, sr, start, end, xfade)
    write_wav(dst, out, sr)
    print(f'{dst}: {len(out)/sr:.2f}s sr={sr} ch={out.shape[1]} peak={np.max(np.abs(out)):.3f}')
