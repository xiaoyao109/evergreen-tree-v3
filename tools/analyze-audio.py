import sys, wave, numpy as np

for path in sys.argv[1:]:
    with wave.open(path, 'rb') as w:
        sr = w.getframerate()
        n = w.getnframes()
        data = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float32) / 32768.0
    hop = int(sr * 0.5)
    rms = np.array([np.sqrt(np.mean(data[i:i+hop] ** 2) + 1e-12) for i in range(0, len(data)-hop, hop)])
    db = 20 * np.log10(rms + 1e-9)
    print(f"=== {path} duration={len(data)/sr:.2f}s frames={len(rms)} ===")
    print("head 1s", round(float(20*np.log10(np.sqrt(np.mean(data[:sr]**2))+1e-9)),1),
          "tail 1s", round(float(20*np.log10(np.sqrt(np.mean(data[-sr:]**2))+1e-9)),1))
    print("db min/max/median", round(float(db.min()),1), round(float(db.max()),1), round(float(np.median(db)),1))
    quiet = np.where(db < -38)[0]
    if len(quiet):
        groups = []
        start = prev = quiet[0]
        for q in quiet[1:]:
            if q == prev + 1:
                prev = q
            else:
                groups.append((start, prev))
                start = prev = q
        groups.append((start, prev))
        print("quiet groups < -38dB (s):", [(round(a*0.5,1), round((b+1)*0.5,1)) for a,b in groups])
    else:
        print("no quiet groups < -38dB")
    # print 5s RMS profile compact
    step = 5
    for i in range(0, len(rms), int(step/0.5)):
        chunk = db[i:i+int(step/0.5)]
        print(f"{i*0.5:5.0f}-{min(len(data)/sr,(i+int(step/0.5))*0.5):5.0f}s {np.median(chunk):6.1f} dB")
