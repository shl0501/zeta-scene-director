# 합성음 자리를 실제 녹음으로 바꾼다 (2026-12-05).
# 사용: python3 -I tools/build_real.py <받은 음원 폴더 dl4/> assets
#   dl4/ 는 tools 목록(CREDITS.md 의 2차 출처)대로 받은 원본: dl4/{sfx,ambience,bgm}/<id>.<ext>
# 받은 원본은 저장소에 넣지 않는다. 결과(assets/)와 files 목록만 넣는다.
#
# 소리를 들을 수 없으니 구간은 "소리 크기 곡선"으로 고른다:
#   start  첫 소리부터 dur 초      (한 번 나는 소리: 따귀·입맞춤·셔터)
#   loud   가장 큰 dur 초 구간     (긴 녹음에서 한 번: 돌풍·기차 지나감·의자 끌기)
#   at:t   t 초부터 dur 초
# 환경음은 L 초 + 3초를 잘라 끝 3초를 앞 3초에 겹쳐(crossfade) 이음매 없이 돈다.
# BGM 은 길면 자르고, 원래 루프가 아니면 끝 3초를 줄이고 앞 0.8초를 키운다.
import subprocess, json, os, sys, array, math, glob

S, OUT = sys.argv[1], sys.argv[2]


def ff(args):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *args], check=True)


def dur(p):
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p], capture_output=True, text=True).stdout)


def env(p, hop=0.05):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", p, "-ac", "1", "-ar", "8000", "-f", "s16le", "-"], capture_output=True).stdout
    a = array.array("h", raw)
    n = int(8000 * hop)
    return [math.sqrt(sum(x * x for x in a[i:i + n]) / n) + 1e-9 for i in range(0, len(a) - n, n)], hop


def start_of(p, mode, d):
    if mode.startswith("at:"):
        return float(mode[3:])
    e, hop = env(p)
    mx = max(e)
    if mode == "start":
        for i, v in enumerate(e):
            if 20 * math.log10(v / mx) > -30:
                return max(0, i * hop - 0.02)
        return 0
    w = max(1, int(d / hop))  # loud
    best, bi, s = -1, 0, sum(e[:w])
    for i in range(len(e) - w):
        if s > best:
            best, bi = s, i
        s += e[i + w] - e[i]
    return bi * hop


def peak_to(src, dst, peak, br, ch):
    vol = subprocess.run(["ffmpeg", "-i", src, "-af", "volumedetect", "-f", "null", "-"], capture_output=True, text=True).stderr
    mx = float([l for l in vol.splitlines() if "max_volume" in l][0].split(":")[1].split()[0])
    ff(["-i", src, "-ac", str(ch), "-af", f"volume={peak - mx}dB", "-c:a", "libvorbis", "-b:a", f"{br}k", dst])


# id: (원본, 고르는 법, 길이 초, 피크 dB)  피크를 낮춘 것은 배경처럼 깔리는 소리
SFX = {
    "steps_heels": ("steps_heels.mp3", "start", 3.0, -1),
    "bow_shot": ("bow_shot.mp3", "start", 1.1, -1),
    "lightning_spell": ("lightning_spell.mp3", "loud", 3.5, -1),
    "magic_shimmer": ("magic_shimmer.mp3", "start", 2.3, -2),
    "slap": ("slap.mp3", "start", 0.6, -1),
    "body_fall": ("body_fall.mp3", "start", 1.5, -1),
    "sigh": ("sigh.mp3", "start", 2.6, -3),
    "gasp": ("gasp.mp3", "start", 0.7, -3),
    "cheer": ("cheer.mp3", "start", 3.5, -2),
    "clear_throat": ("clear_throat.mp3", "start", 1.0, -3),
    "crowd_murmur": ("crowd_murmur.mp3", "at:20", 4.5, -8),
    "heartbeat": ("heartbeat.mp3", "start", 3.6, -2),
    "heartbeat_fast": ("heartbeat_fast.mp3", "at:6", 3.0, -2),
    "kiss": ("kiss.mp3", "start", 0.4, -3),
    "gulp": ("gulp.mp3", "loud", 1.2, -3),
    "finger_snap": ("finger_snap.mp3", "start", 0.5, -1),
    "wind_gust": ("wind_gust.mp3", "loud", 3.2, -4),
    "crow": ("crow.mp3", "start", 2.8, -2),
    "dog_bark": ("dog_bark.mp3", "start", 2.2, -2),
    "cat_meow": ("cat_meow.mp3", "start", 1.8, -2),
    "horse_neigh": ("horse_neigh.mp3", "start", 1.7, -2),
    "phone_ring": ("phone_ring.mp3", "start", 2.0, -3),
    "phone_vibrate": ("phone_vibrate.mp3", "start", 2.2, -3),
    "notification": ("notification.mp3", "start", 0.4, -4),
    "school_bell": ("school_bell.mp3", "start", 3.0, -4),
    "clock_tick": ("clock_tick.mp3", "start", 3.0, -5),
    "clock_chime": ("clock_chime.mp3", "start", 6.0, -3),
    "pour_drink": ("pour_drink.mp3", "start", 3.0, -3),
    "chair_scrape": ("chair_scrape.mp3", "loud", 1.4, -3),
    "camera_shutter": ("camera_shutter.mp3", "start", 0.44, -2),
    "typing": ("typing.mp3", "at:2", 3.0, -5),
    "car_engine": ("car_engine.mp3", "start", 4.0, -3),
    "car_brake": ("car_brake.mp3", "start", 2.2, -2),
    "train": ("train.mp3", "loud", 5.0, -3),
    "horse_gallop": ("horse_gallop.mp3", "start", 3.0, -2),
    "siren": ("siren.mp3", "loud", 4.0, -4),
    "carriage": ("carriage.ogg", "loud", 4.0, -3),
    "wolf_howl": ("wolf_howl.ogg", "start", 5.0, -2),
    "sob": ("sob.ogg", "start", 3.0, -2),
    "summon": ("summon.wav", "start", 3.0, -2),
    "teleport": ("teleport.wav", "start", 1.6, -2),
    "barrier": ("barrier.wav", "start", 2.5, -2),
    "heal": ("heal_x/Cure1.wav", "start", 1.8, -2),
    "ice_spell": ("ice_spell_x/ice.wav", "start", 1.2, -2),
}

# id: (원본, 시작 초, 루프 길이 초, 목표 LUFS)
AMB = {
    "wind": ("wind.ogg", 10, 60, -26),
    "blizzard": ("blizzard.mp3", 5, 60, -24),
    "night_insects": ("night_insects.mp3", 20, 60, -28),
    "ocean_waves": ("ocean_waves.ogg", 5, 60, -24),
    "city_street": ("city_street.mp3", 5, 60, -27),
    "classroom": ("classroom.ogg", 3, 60, -28),
    "cafe_chatter": ("cafe_chatter.ogg", 10, 60, -28),
    "tavern": ("tavern.ogg", 10, 60, -27),
    "cave_drip": ("cave_drip.ogg", 60, 60, -28),
    "battlefield": ("battlefield.ogg", 0, 11, -26),
    "festival_crowd": ("festival_crowd.ogg", 3, 60, -26),
    "train_ride": ("train_ride.ogg", 70, 60, -25),
    "library_quiet": ("library_quiet.mp3", 20, 60, -32),
    "castle_echo": ("castle_echo.ogg", 10, 60, -29),
}

# id: (원본, 최대 길이, 원래 루프인가, 목표 LUFS)
BGM = {
    "festival": ("festival.mp3", 150, True, -19),
    "adventure": ("adventure.ogg", 150, True, -19),
    "mystic": ("mystic.mp3", 150, False, -20),
    "epic": ("epic.mp3", 150, False, -18),
    "royal_court": ("royal_court.ogg", 150, False, -19),
    "sacred": ("sacred.mp3", 150, False, -20),
    "boss_battle": ("boss_battle.mp3", 150, True, -18),
    "chase": ("chase.mp3", 150, True, -18),
    "suspense": ("suspense.mp3", 150, False, -20),
    "villain": ("villain_x/Encounter of Misdeeds - MP3.mp3", 150, False, -19),
    "romance_tense": ("romance_tense.mp3", 150, False, -20),
    "farewell": ("farewell.ogg", 150, False, -20),
    "nostalgic": ("nostalgic_x/Memories of a Lost Autumn MP3.mp3", 150, False, -20),
    "despair": ("despair.mp3", 150, False, -21),
    "victory": ("victory.mp3", 150, False, -18),
}

files = {"bgm": {}, "ambience": {}, "sfx": {}}
for k in files:
    os.makedirs(f"{OUT}/{k}", exist_ok=True)
tmp = f"{S}/_tmp.wav"

for id, (src, mode, d, pk) in SFX.items():
    p = f"{S}/sfx/{src}"
    t0 = start_of(p, mode, d)
    d = min(d, dur(p) - t0)
    fin = 0.005 if mode == "start" else 0.03
    fo = min(0.15, d / 4)
    ff(["-ss", f"{t0:.3f}", "-t", f"{d:.3f}", "-i", p, "-ac", "1", "-ar", "44100", "-af", f"afade=t=in:d={fin},afade=t=out:st={d - fo:.3f}:d={fo:.3f}", tmp])
    peak_to(tmp, f"{OUT}/sfx/{id}.ogg", pk, 64, 1)
    files["sfx"][id] = f"assets/sfx/{id}.ogg"
    print("sfx", id, f"{t0:.2f}+{d:.2f}")

X = 3.0  # 이음매 겹침
for id, (src, t0, L, lufs) in AMB.items():
    p = f"{S}/ambience/{src}"
    L = min(L, dur(p) - t0 - X - 0.1)
    # [t0+X, t0+L) 몸통 + (끝 X초 줄이며 ⊕ 앞 X초 키우며)
    flt = (
        f"[0:a]atrim={t0}:{t0 + L + X},asetpts=PTS-STARTPTS,aformat=sample_rates=44100:channel_layouts=stereo,asplit=3[a][b][c];"
        f"[a]atrim={X}:{L},asetpts=PTS-STARTPTS[body];"
        f"[b]atrim={L}:{L + X},asetpts=PTS-STARTPTS,afade=t=out:d={X}[tail];"
        f"[c]atrim=0:{X},asetpts=PTS-STARTPTS,afade=t=in:d={X}[head];"
        f"[tail][head]amix=inputs=2:normalize=0[seam];"
        f"[body][seam]concat=n=2:v=0:a=1,loudnorm=I={lufs}:TP=-3:LRA=11[o]"
    )
    ff(["-i", p, "-filter_complex", flt, "-map", "[o]", "-ar", "44100", "-c:a", "libvorbis", "-b:a", "72k", f"{OUT}/ambience/{id}.ogg"])
    files["ambience"][id] = f"assets/ambience/{id}.ogg"
    print("amb", id, f"{L:.0f}s")

for id, (src, mx, looped, lufs) in BGM.items():
    p = f"{S}/bgm/{src}"
    d = min(mx, dur(p))
    fx = f"atrim=0:{d},loudnorm=I={lufs}:TP=-2:LRA=11"
    if not looped or d < dur(p) - 1:
        fx += f",afade=t=in:d=0.8,afade=t=out:st={d - 3:.2f}:d=3"
    ff(["-i", p, "-ac", "2", "-ar", "44100", "-af", fx, "-c:a", "libvorbis", "-b:a", "96k", f"{OUT}/bgm/{id}.ogg"])
    files["bgm"][id] = f"assets/bgm/{id}.ogg"
    print("bgm", id, f"{d:.0f}s")

os.remove(tmp)
json.dump(files, open(f"{S}/files_real.json", "w"), indent=1, ensure_ascii=False)
print({k: len(v) for k, v in files.items()})
