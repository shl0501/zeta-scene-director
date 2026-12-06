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
RULE = {  # id: (고르는 법, 최대 길이, 피크 dB).  "id@female" · "id@male" 은 그 목소리 판
    # 6차: 웃음 세분 + 목소리 여/남 판
    "laugh_shy": ("loud", 2.0, -4), "laugh_bright": ("loud", 2.5, -3), "laugh_hearty": ("loud", 2.5, -3),
    "laugh_chuckle": ("start", 1.5, -3), "laugh_mock": ("loud", 2.0, -3), "laugh_group_fun": ("loud", 3.0, -3), "laugh_group_mock": ("loud", 3.0, -3), "laugh_group_giggle": ("loud", 3.0, -4), "scream": ("loud", 2.0, -2),
    "sob": ("loud", 4.0, -4), "sigh": ("start", 2.5, -3), "gasp": ("start", 1.0, -3), "battle_cry": ("loud", 1.3, -2),
}
SRC = {  # 출처 (모두 Freesound CC0). 지난 차수 후보는 CREDITS.md 에 남아 있다
 "laugh_shy@female_A": "377742 BlueSiren",
 "laugh_shy@female_B": "535257 susychristiansen",
 "laugh_bright@female_A": "468514 SamuelGremaud",
 "laugh_bright@female_B": "855464 mvVoiceActing",
 "laugh_bright@female_C": "635014 Singger",
 "laugh_hearty@female_A": "857107 sammyj23",
 "laugh_hearty@female_B": "72353 moxobna",
 "laugh_chuckle@female_A": "234950 Reitanna",
 "laugh_hearty@male_A": "536811 egomassive",
 "laugh_hearty@male_B": "670839 quavosh",
 "laugh_hearty@male_C": "720133 JotrainG",
 "laugh_chuckle@male_A": "823548 beautifuldaymonster",
 "laugh_chuckle@male_B": "393344 jhx4mp",
 "laugh_chuckle@male_C": "158471 SoundCollectah",
 "laugh_group_fun_A": "337795 mrmunk",
 "laugh_group_fun_B": "324894 deleted_user",
 "laugh_group_fun_C": "416703 FunWithSound",
 "scream@male_A": "219654 annatabernero",
 "scream@male_B": "556976 marc3122",
 "sob@male_A": "481763 craigsmith",
 "sob@male_B": "443791 ScarHand4200",
 "sigh@male_A": "519201 sandralaughs",
 "sigh@male_B": "318090 Drkvixn91",
 "sigh@female_A": "384992 threadzz",
 "sigh@female_B": "318089 Drkvixn91",
 "gasp@female_A": "509883 slamaxu",
 "gasp@female_B": "318078 Drkvixn91",
 "gasp@male_A": "509880 slamaxu",
 "gasp@male_B": "344407 jawbutch",
 "battle_cry@female_A": "439516 Volonda",
 "laugh_mock@male_A": "382906 Apheo",
 "laugh_mock@male_B": "857056 qubodup",
 "laugh_mock@male_C": "166141 deleted_user",
 "laugh_mock@female_A": "697899 akapastels",
 "laugh_mock@female_B": "343981 Reitanna",
 "laugh_mock@female_C": "511172 giordrix",
 "laugh_group_mock_A": "653919 IENBA",
 "laugh_group_mock_B": "534964 Leemuffin",
 "laugh_group_mock_C": "351600 mohawkade",
 "laugh_group_giggle_A": "870643 CHallSmith",
 "laugh_group_giggle_B": "588394 FunWithSound",
 "laugh_group_giggle_C": "767470 kikorurelas",
}
tmp = f"{S}/_tmp.wav"; out = json.load(open(f"{OUT}/cand.json")) if os.path.exists(f"{OUT}/cand.json") else {}
for p in sorted(glob.glob(f"{S}/*_[A-D].mp3")):  # 이름: <id>[@female|@male]_<A~D>.mp3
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
        mode, d, pk = RULE[id.split("@")[0]]
        t0 = start_of(p, mode, d); d = min(d, dur(p) - t0)
        fin, fo = (0.005 if mode == "start" else 0.03), min(0.12, d / 4)
        ff(["-ss", f"{t0:.3f}", "-t", f"{d:.3f}", "-i", p, "-ac", "1", "-ar", "44100", "-af", f"afade=t=in:d={fin},afade=t=out:st={d - fo:.3f}:d={fo:.3f}", tmp])
        peak_to(tmp, dst, pk, 64, 1)
    out.setdefault(id, {})[v] = {"file": f"tools/cand/{key}.ogg", "src": f"Freesound #{SRC[key]} (CC0)"}
    print(key, "ok")
if os.path.exists(tmp): os.remove(tmp)
json.dump(out, open(f"{OUT}/cand.json", "w"), indent=1, ensure_ascii=False)
