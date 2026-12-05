#!/bin/sh
# 총성·장전 효과음 만들기 (원본: rubberduck 100 CC0 SFX, 100 CC0 metal and wood SFX — CREDITS.md)
# 사용: tools/build_gun.sh <압축 푼 팩 폴더> <출력 폴더>
set -e
X=$1; O=$2; T=$(mktemp -d)
for i in 1 2; do
  ffmpeg -v error -y -i "$X/100-cc0-sfx/shot_0$i.ogg" -f lavfi -i "aevalsrc=0.35*sin(2*PI*75*t)*exp(-10*t)|0.35*sin(2*PI*75*t)*exp(-10*t):s=44100:d=0.5" -filter_complex "
  [0:a]aresample=44100,aformat=channel_layouts=stereo,silenceremove=start_periods=1:start_threshold=-40dB,asplit=2[d][l];
  [l]lowpass=f=300,volume=3dB[lo]; [d]volume=2dB[d2];
  [d2][lo][1:a]amix=inputs=3:normalize=0,apad=pad_dur=1.2,aecho=0.85:0.6:110|240|420:0.3|0.18|0.1,atrim=0:1.5,afade=t=out:st=1.0:d=0.5,alimiter=limit=0.89" -c:a libvorbis -q:a 4 "$T/g$i.ogg"
  m=$(ffmpeg -i "$T/g$i.ogg" -af volumedetect -f null - 2>&1 | sed -n 's/.*max_volume: \([-0-9.]*\) dB/\1/p')
  ffmpeg -v error -y -i "$T/g$i.ogg" -af "volume=$(echo "-1 - ($m)" | bc)dB" -c:a libvorbis -q:a 4 "$O/gunshot_$i.ogg"   # 피크 -1dB
done
M="$X/100-cc0-metal-and-wood-sfx"
ffmpeg -v error -y -i "$(ls "$X"/*/switch_01.ogg | head -1)" -i "$M/metal_open_01.ogg" -i "$M/metal_close_01.ogg" -filter_complex "
[0:a]aresample=44100,aformat=channel_layouts=stereo,silenceremove=start_periods=1:start_threshold=-40dB,atrim=0:0.25[a];
[1:a]aresample=44100,aformat=channel_layouts=stereo,silenceremove=start_periods=1:start_threshold=-40dB,atrim=0:0.28,afade=t=out:st=0.18:d=0.1,adelay=260|260[b];
[2:a]aresample=44100,aformat=channel_layouts=stereo,silenceremove=start_periods=1:start_threshold=-40dB,atrim=0:0.35,afade=t=out:st=0.25:d=0.1,adelay=560|560[c];
[a][b][c]amix=inputs=3:normalize=0,highpass=f=300,alimiter=limit=0.89" -c:a libvorbis -q:a 4 "$O/gun_reload.ogg"
rm -rf "$T"
