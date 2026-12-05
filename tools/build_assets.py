# 받은 CC0 음원 → 익스텐션 assets/ 로 변환·정규화.
# 사용: python3 -I tools/build_assets.py <받은 음원 폴더(dl/, x/ 를 담은)> assets
# 받은 원본은 저장소에 넣지 않는다. 결과(assets/)와 files 목록만 넣는다.
#  효과음: 앞 무음 제거(대사 타이밍), 최대 2.5초, 피크 -1dB, 모노 ogg 64k
#  환경음/BGM: 루프 길이 제한, 라우드니스 정규화, ogg 80~96k, 끝을 짧게 페이드
import subprocess,json,os,sys,glob,tempfile
S,OUT=sys.argv[1],sys.argv[2]; X=S+'/x'; DL=S+'/dl'
def g(p):
    r=sorted(glob.glob(p.replace('/*/','/**/'),recursive=True)); assert r,p; return r
def ff(args): subprocess.run(['ffmpeg','-v','error','-y',*args],check=True)

SFX={ # id: [원본들] (여러 개면 무작위로 하나)
 'door_open': g(X+'/50-rpg-sound-effects/OGG/doorOpen_[12].ogg'),
 'door_slam': g(X+'/100-cc0-metal-and-wood-sfx/*/wood_slam_0[12].ogg')+g(X+'/4-door-closes/**/door.[12].*'),
 'door_creak': g(X+'/50-rpg-sound-effects/OGG/creak[123].ogg'),
 'lock_click': g(X+'/50-rpg-sound-effects/OGG/metalLatch.ogg')+g(X+'/100-cc0-sfx/*/key_open_0[12].ogg'),
 'sword_draw': g(X+'/50-rpg-sound-effects/OGG/drawKnife[123].ogg'),
 'sword_clash': g(X+'/20-sword*/**/sword_clash.[1-6].*'),
 'sword_slash': g(X+'/20-sword*/**/sword.[1-6].*'),
 'gunshot': g(X+'/100-cc0-sfx/*/shot_0[12].ogg'),
 'shield_block': g(X+'/100-cc0-metal-and-wood-sfx/*/metal_hit_0[123].ogg'),
 'fire_spell': g(X+'/80-cc0-rpg-sfx/*/spell_fire_0[1-4].ogg'),
 'magic_cast': g(X+'/80-cc0-rpg-sfx/*/spell_0[12].ogg'),
 'punch': g(X+'/37-hitspunches/**/hit0[1-6].mp3.flac'),
 'explosion': g(X+'/100-cc0-sfx/*/explosion.ogg'),
 'glass_break': g(X+'/75-cc0-breaking*/*/bfh1_glass_breaking_0[1-4].ogg'),
 'crash': g(X+'/75-cc0-breaking*/*/bfh1_breaking_0[123].ogg')+g(X+'/100-cc0-metal-and-wood-sfx/*/wood_breaking_0[12].ogg'),
 'thud': g(X+'/100-cc0-metal-and-wood-sfx/*/wood_hit_0[1-4].ogg'),
 'cloth_rustle': g(X+'/50-rpg-sound-effects/OGG/cloth[1-4].ogg'),
 'thunder': g(X+'/100-cc0-sfx-2/*/sfx100v2_thunder_01.ogg'),
 'dragon_roar': g(X+'/80-cc0-rpg-sfx/*/creature_roar_0[123].ogg'),
 'monster_growl': g(X+'/80-cc0-rpg-sfx/*/creature_monster_0[1-4].ogg'),
 'water_splash': g(X+'/100-cc0-sfx/*/splash_0[12].ogg'),
 'bird_chirp': g(X+'/forest-bird-sounds/*/Forest Birds [1357].wav'),
 'paper_rustle': g(X+'/100-cc0-sfx/*/paper_0[1-4].ogg'),
 'book_close': g(X+'/50-rpg-sound-effects/OGG/bookClose.ogg'),
 'cup_clink': g(X+'/100-cc0-sfx/*/dishes_0[12].ogg'),
 'keys_jingle': g(X+'/100-cc0-metal-and-wood-sfx/*/keys_0[1-4].ogg'),
 'coin': g(X+'/50-rpg-sound-effects/OGG/handleCoins*.ogg')+g(X+'/80-cc0-rpg-sfx/*/item_coins_0[12].ogg'),
 'church_bell': g(X+'/100-cc0-sfx/*/bell_0[12].ogg'),
}
# 여러 번 이어 붙여 만드는 것: (원본, 반복 간격 초, 횟수, 점점 커짐)
SEQ={
 'knock': (g(X+'/100-cc0-metal-and-wood-sfx/*/wood_hit_05.ogg')[0], [0,.18,.36], False),  # 채팅창 툭툭(0/180/360ms)과 맞춤
 'steps_walk': (g(X+'/50-rpg-sound-effects/OGG/footstep0[0-3].ogg'), [0,.5,1.0,1.5], False),
 'steps_run': (g(X+'/50-rpg-sound-effects/OGG/footstep0[4-9].ogg'), [0,.26,.52,.78,1.04,1.3], False),
 'steps_approach': (g(X+'/50-rpg-sound-effects/OGG/footstep0[0-5].ogg'), [0,.55,1.1,1.6,2.1,2.55], True),
 'steps_armor': (g(X+'/footsteps-leather-cloth-armor/**/step_metal*'), [0,.5,1.0,1.5], False),
}
LOOP={ # (layer, id): (원본, 최대 길이 초, 목표 LUFS, kbps)
 ('bgm','battle'): (DL+'/battle-theme-a/battleThemeA.mp3',96,-18,96),
 ('bgm','night_calm'): (DL+'/calm-piano-1-vaporware/003_Vaporware_2.mp3',120,-20,80),
 ('bgm','romance_sweet'): (g(X+'/ice-cream-date/*/icd_repeating.mp3')[0],72,-19,80),
 ('bgm','sad'): (DL+'/emotional-piano-loop/Piano Loop.wav',28,-20,80),
 ('bgm','horror'): (g(X+'/ambient-horror-track-01/*/ambient_horror_track01.ogg')[0],48,-20,80),
 ('bgm','mystery'): (DL+'/dark-shrine-loop/qubodup-yd-DarkShrineLoop-OpenGameArt.ogg',57,-20,80),
 ('bgm','dungeon'): (DL+'/dark-shrine-loop/qubodup-yd-DarkShrineLoop-OpenGameArt.ogg',57,-21,80),
 ('bgm','peaceful'): (DL+'/beautiful-forest-orchestra/beautiful_forest_16bit_44.1khz_1.ogg',70,-19,80),
 ('bgm','comic'): (DL+'/comedy-funny-background-song/acoustic_comedy.mp3',90,-18,80),
 ('bgm','cafe_jazz'): (DL+'/bossa-nova/8bit Bossa.mp3',60,-19,80),
 ('bgm','school_life'): (DL+'/exploring-town/Exploring Town_0.ogg',120,-19,80),
 ('ambience','rain_heavy'): (DL+'/amb-rain-loop-1/amb_rain_loop_1.ogg',89,-22,80),
 ('ambience','rain_light'): (DL+'/amb-rain-loop-1/amb_rain_loop_1.ogg',89,-28,80),
 ('ambience','thunderstorm'): (DL+'/rain-long-thunder/rain-thunder.ogg',45,-21,80),
 ('ambience','crowd_hall'): (DL+'/crowd-shoutingspeaking-ambience/crowd_shouting_0.ogg',28,-26,64),
 ('ambience','forest_day'): (g(X+'/forest-bird-sounds/*/Raw/Forest 2.wav')[0],72,-26,64),
 ('ambience','fireplace'): (DL+'/fireplace-sound-loop/fire.wav',30,-24,64),
 ('ambience','river_stream'): (g(X+'/100-cc0-sfx-2/*/sfx100v2_loop_water_03.ogg')[0],10,-26,64),
}
files={'bgm':{},'ambience':{},'sfx':{}}
os.makedirs(OUT+'/sfx',exist_ok=True); os.makedirs(OUT+'/bgm',exist_ok=True); os.makedirs(OUT+'/ambience',exist_ok=True)
TRIM='silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.005'
def sfx_one(src,dst):
    # 앞 무음 제거 → 2.5초 → 끝 페이드 → 피크 정규화(2-pass 대신 dynaudnorm 없이 volume 측정)
    tmp=dst+'.tmp.wav'
    ff(['-i',src,'-ac','1','-ar','44100','-af',f'{TRIM},atrim=0:2.5,afade=t=out:st=2.3:d=0.2',tmp])
    peak=subprocess.run(['ffmpeg','-i',tmp,'-af','volumedetect','-f','null','-'],capture_output=True,text=True).stderr
    mx=float([l for l in peak.splitlines() if 'max_volume' in l][0].split(':')[1].split()[0])
    ff(['-i',tmp,'-af',f'volume={-1-mx}dB','-c:a','libvorbis','-b:a','64k',dst]); os.remove(tmp)
for id,srcs in SFX.items():
    out=[]
    for i,s in enumerate(srcs[:4]):
        p=f'assets/sfx/{id}_{i+1}.ogg'; sfx_one(s,OUT+'/'+p[7:]); out.append(p)
    files['sfx'][id]=out if len(out)>1 else out[0]
for id,(srcs,times,cresc) in SEQ.items():
    srcs=[srcs] if isinstance(srcs,str) else srcs
    with tempfile.TemporaryDirectory() as td:
        ins=[];flt=[]
        for i,t in enumerate(times):
            s=srcs[i%len(srcs)]; ins+=['-i',s]
            vol=(0.45+0.55*i/(len(times)-1)) if cresc else 1
            flt.append(f'[{i}:a]aformat=channel_layouts=mono:sample_rates=44100,{TRIM},volume={vol},adelay={int(t*1000)}[a{i}]')
        flt.append(''.join(f'[a{i}]' for i in range(len(times)))+f'amix=inputs={len(times)}:normalize=0[m]')
        w=td+'/m.wav'; ff([*ins,'-filter_complex',';'.join(flt),'-map','[m]',w])
        p=f'assets/sfx/{id}.ogg'; sfx_one(w,OUT+'/'+p[7:]); files['sfx'][id]=p
for (layer,id),(src,mx,lufs,kb) in LOOP.items():
    p=f'assets/{layer}/{id}.ogg'
    ff(['-i',src,'-ac','2','-ar','44100','-af',f'atrim=0:{mx},loudnorm=I={lufs}:TP=-2:LRA=11,afade=t=in:d=0.05','-c:a','libvorbis','-b:a',f'{kb}k',OUT+'/'+p[7:]])
    files[layer][id]=p
json.dump(files,open(S+'/files.json','w'),indent=1,ensure_ascii=False)
print({k:len(v) for k,v in files.items()})
