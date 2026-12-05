# 갤러리에서 👎 받은 소리 19개를 새 CC0 녹음으로 바꾼다 (2026-12-05, 3차).
# 사용: python3 -I tools/build_fix.py <받은 폴더 dl5/> <옛 파일 옮길 폴더>
#   dl5/<id>.mp3 — 출처는 CREDITS.md "3차" 표. 구간 고르는 법은 build_real.py 와 같다.
import subprocess, json, os, sys, shutil, importlib.util

S, OLD = sys.argv[1], sys.argv[2]
here = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(here, "build_real.py")).read().split("# id: (원본, 고르는 법")[0]
src = src.replace("S, OUT = sys.argv[1], sys.argv[2]", "")
g = {}
exec(src, g)  # ff · dur · start_of · peak_to 만 가져온다
ff, dur, start_of, peak_to = g["ff"], g["dur"], g["start_of"], g["peak_to"]

SFX = {  # id: (고르는 법, 길이, 피크 dB)
    "knock": ("start", 3.0, -2), "lock_click": ("start", 2.0, -2), "sword_draw": ("start", 1.0, -1),
    "gunshot": ("start", 2.0, -1), "gun_reload": ("start", 1.6, -2), "bow_shot": ("start", 1.0, -1),
    "shield_block": ("start", 0.8, -1), "explosion": ("start", 5.0, -1), "thud": ("start", 1.8, -1),
    "whisper": ("loud", 4.0, -6), "battle_cry": ("start", 1.1, -2), "kiss": ("start", 0.65, -3),
    "gulp": ("start", 0.56, -3), "cat_meow": ("start", 2.2, -2), "monster_growl": ("start", 2.0, -1),
    "notification": ("start", 0.6, -4), "paper_rustle": ("start", 1.2, -3), "siren": ("loud", 5.0, -4),
}
a = json.load(open("assets.json"))
os.makedirs(OLD, exist_ok=True)
tmp = f"{S}/_tmp.wav"
for id, (mode, d, pk) in SFX.items():
    p = f"{S}/{id}.mp3"
    for old in [a["files"]["sfx"].get(id) or []]:
        for f in [old] if isinstance(old, str) else old:
            if os.path.exists(f):
                shutil.move(f, os.path.join(OLD, os.path.basename(f)))
    t0 = start_of(p, mode, d)
    d = min(d, dur(p) - t0)
    fin, fo = (0.005 if mode == "start" else 0.03), min(0.15, d / 4)
    ff(["-ss", f"{t0:.3f}", "-t", f"{d:.3f}", "-i", p, "-ac", "1", "-ar", "44100", "-af", f"afade=t=in:d={fin},afade=t=out:st={d - fo:.3f}:d={fo:.3f}", tmp])
    peak_to(tmp, f"assets/sfx/{id}.ogg", pk, 64, 1)
    a["files"]["sfx"][id] = f"assets/sfx/{id}.ogg"
    print("sfx", id, f"{t0:.2f}+{d:.2f}")
os.remove(tmp)

# 냇물: 60초 + 3초 겹침 루프 (build_real.py 의 환경음과 같은 방식)
p, t0, L, X = f"{S}/river_stream.mp3", 5, 60, 3.0
old = a["files"]["ambience"]["river_stream"]
shutil.move(old, os.path.join(OLD, "amb_" + os.path.basename(old)))
flt = (f"[0:a]atrim={t0}:{t0 + L + X},asetpts=PTS-STARTPTS,aformat=sample_rates=44100:channel_layouts=stereo,asplit=3[a][b][c];"
       f"[a]atrim={X}:{L},asetpts=PTS-STARTPTS[body];[b]atrim={L}:{L + X},asetpts=PTS-STARTPTS,afade=t=out:d={X}[tail];"
       f"[c]atrim=0:{X},asetpts=PTS-STARTPTS,afade=t=in:d={X}[head];[tail][head]amix=inputs=2:normalize=0[seam];"
       f"[body][seam]concat=n=2:v=0:a=1,loudnorm=I=-27:TP=-3:LRA=11[o]")
ff(["-i", p, "-filter_complex", flt, "-map", "[o]", "-ar", "44100", "-c:a", "libvorbis", "-b:a", "72k", "assets/ambience/river_stream.ogg"])
a["files"]["ambience"]["river_stream"] = "assets/ambience/river_stream.ogg"
print("amb river_stream 60s")
json.dump(a, open("assets.json", "w"), indent=2, ensure_ascii=False)
open("assets.json", "a").write("\n")
