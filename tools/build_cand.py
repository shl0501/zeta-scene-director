# 후보 비교용: 받은 후보(<폴더>/<id>_<A|B|C|D>.mp3)를 실제 쓸 형태로 바꿔 tools/cand/ 에 둔다.
# 고른 것만 assets 로 옮긴다 (tools/pick_cand.py). tools/cand 는 제출 zip 에서 뺀다.
# 사용: python3 -I tools/build_cand.py <dl6 폴더>
import json, os, sys, glob
S = sys.argv[1]
here = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(here, "build_real.py")).read().split("# id: (원본, 고르는 법")[0].replace("S, OUT = sys.argv[1], sys.argv[2]", "")
g = {}; exec(src, g)
ff, dur, start_of, peak_to = g["ff"], g["dur"], g["start_of"], g["peak_to"]
OUT = os.path.join(here, "cand"); os.makedirs(OUT, exist_ok=True)
RULE = {  # id: (고르는 법, 최대 길이, 피크 dB)
    "knock": ("start", 2.5, -1), "gun_reload": ("start", 1.2, -1), "bow_shot": ("start", 1.5, -1),
    "whisper": ("loud", 5.0, -5), "kiss": ("start", 1.5, -2), "cat_meow": ("start", 2.0, -2),
    "notification": ("start", 1.0, -3), "paper_rustle": ("start", 2.5, -3),
    "sob": ("loud", 4.0, -4),
}
SRC = {  # 출처 (모두 Freesound CC0)
 "river_stream_A": "433589 jackthemurray", "river_stream_B": "446019 BurghRecords", "river_stream_C": "642776 nicoproson",
 "knock_A": "237937 jankooiker", "knock_B": "629987 Flem0527", "knock_C": "442878 qubodup",
 "gun_reload_A": "153560 SpliceSound", "gun_reload_B": "405538 nebulasnails", "gun_reload_C": "396331 nioczkus",
 "bow_shot_A": "394180 saturdaysoundguy", "bow_shot_B": "394181 saturdaysoundguy", "bow_shot_C": "789389 modusmogulus",
 "whisper_A": "536967 dynamique", "whisper_B": "530220 Beetlemuse", "whisper_C": "392852 sebbas414",
 "kiss_A": "536335 trijohnstone", "kiss_B": "344209 Vospi", "kiss_C": "430594 Juandamb",
 "cat_meow_A": "412017 skymary", "cat_meow_B": "333916 lextrack", "cat_meow_C": "362652 TRNGLE",
 "notification_A": "235911 yfjesse", "notification_B": "380482 Jofae", "notification_C": "624598 eqylizer",
 "paper_rustle_A": "181774 keweldog", "paper_rustle_B": "43672 stijn", "paper_rustle_C": "136778 davidbain",
 # 5차: 속삭임 다시, 우는 소리
 "whisper_A": "377743 BlueSiren", "whisper_B": "513411 vero.marengere", "whisper_C": "443678 juliandmc4",
 "sob_A": "241544 Reitanna", "sob_B": "218184 mvVoiceActing", "sob_C": "449439 purplereptar", "sob_D": "196156 jmr_online",
}
tmp = f"{S}/_tmp.wav"; out = {}
for p in sorted(glob.glob(f"{S}/*_[A-D].mp3")):
    key = os.path.basename(p)[:-4]; id, v = key[:-2], key[-1]
    dst = f"{OUT}/{key}.ogg"
    if id == "river_stream":
        t0, X = 2, 3.0; L = min(60, dur(p) - t0 - X - 0.1)
        flt = (f"[0:a]atrim={t0}:{t0 + L + X},asetpts=PTS-STARTPTS,aformat=sample_rates=44100:channel_layouts=stereo,asplit=3[a][b][c];"
               f"[a]atrim={X}:{L},asetpts=PTS-STARTPTS[body];[b]atrim={L}:{L + X},asetpts=PTS-STARTPTS,afade=t=out:d={X}[tail];"
               f"[c]atrim=0:{X},asetpts=PTS-STARTPTS,afade=t=in:d={X}[head];[tail][head]amix=inputs=2:normalize=0[seam];"
               f"[body][seam]concat=n=2:v=0:a=1,loudnorm=I=-27:TP=-3:LRA=11[o]")
        ff(["-i", p, "-filter_complex", flt, "-map", "[o]", "-ar", "44100", "-c:a", "libvorbis", "-b:a", "72k", dst])
    else:
        mode, d, pk = RULE[id]
        t0 = start_of(p, mode, d); d = min(d, dur(p) - t0)
        fin, fo = (0.005 if mode == "start" else 0.03), min(0.12, d / 4)
        ff(["-ss", f"{t0:.3f}", "-t", f"{d:.3f}", "-i", p, "-ac", "1", "-ar", "44100", "-af", f"afade=t=in:d={fin},afade=t=out:st={d - fo:.3f}:d={fo:.3f}", tmp])
        peak_to(tmp, dst, pk, 64, 1)
    out.setdefault(id, {})[v] = {"file": f"tools/cand/{key}.ogg", "src": f"Freesound #{SRC[key]} (CC0)"}
    print(key, "ok")
if os.path.exists(tmp): os.remove(tmp)
json.dump(out, open(f"{OUT}/cand.json", "w"), indent=1, ensure_ascii=False)
