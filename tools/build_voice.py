# 목소리 효과음 (CC0) → assets/sfx. 구간을 잘라 변형 여러 개로 만든다.
# 사용: python3 -I tools/build_voice.py <받은 음원 폴더(dl2/, x2/ 를 담은)> assets
import subprocess,sys,os,json,glob
S,OUT=sys.argv[1],sys.argv[2]; DL=S+'/dl2'; X=S+'/x2'
RPG=X+'/female-rpg-voice-starter-pack/RPG Voice Starter Pack'
def ff(a): subprocess.run(['ffmpeg','-v','error','-y',*a],check=True)
def cut(src,dst,start,dur):
    tmp=dst+'.wav'; fade=min(0.25,dur/4)
    ff(['-ss',str(start),'-t',str(dur),'-i',src,'-ac','1','-ar','44100','-af',f'silenceremove=start_periods=1:start_threshold=-45dB,afade=t=out:st={dur-fade:.2f}:d={fade:.2f}',tmp])
    o=subprocess.run(['ffmpeg','-i',tmp,'-af','volumedetect','-f','null','-'],capture_output=True,text=True).stderr
    mx=float([l for l in o.splitlines() if 'max_volume' in l][0].split(':')[1].split()[0])
    ff(['-i',tmp,'-af',f'volume={-1-mx}dB','-c:a','libvorbis','-b:a','64k',dst]); os.remove(tmp)
V={ # id: [(원본, 시작, 길이)]
 'laugh':[(DL+'/do-you-remember-laughter/ogalaughter_2.ogg',0.69,0.9),(DL+'/do-you-remember-laughter/ogalaughter_2.ogg',2.80,1.4),(DL+'/do-you-remember-laughter/ogalaughter_2.ogg',5.17,1.9)],
 'giggle':[(DL+'/group-giggling/group_giggling.ogg',0,2.4)],
 'evil_laugh':[(DL+'/evil-laugh/laugh-evil-1_0.ogg',0,2.5),(DL+'/evil-cackle-laugh-1/evil_cackle_laugh_1.ogg',0,2.6)],
 'scream':[(DL+'/female-high-pitched-scream-sfx/screams_0.ogg',0,1.4),(DL+'/female-high-pitched-scream-sfx/screams_0.ogg',1.82,2.9)],
 'cough':[(DL+'/old-man-cough/old-man-cough_0.ogg',0,1.8)],
 'applause':[(DL+'/applause-in-a-large-hall-or-church/applause-clapping-church-crowd-immersive.wav',3,3.5)],
 'pain_grunt':[(f'{RPG}/Type {t}/damaged{i}.wav',0,0.6) for t in (1,2) for i in (1,2)]+[(X+'/15-vocal-male-strainhurtpainjump-sounds/slightscream-01.flac',0,0.7),(X+'/15-vocal-male-strainhurtpainjump-sounds/slightscream-05.flac',0,0.7)],
 'battle_cry':[(f'{RPG}/Type {t}/attack{i}.wav',0,0.7) for t in (1,2) for i in (1,3)],
}
files={}
for id,parts in V.items():
    out=[]
    for i,(src,st,du) in enumerate(parts):
        p=f'assets/sfx/{id}_{i+1}.ogg'; cut(src,OUT+'/'+p[7:],st,du); out.append(p)
    files[id]=out if len(out)>1 else out[0]
# 속삭임: 짧은 속삭임 조각 4개를 이어 붙여 1초 남짓 "소곤소곤"
ins=[];flt=[]
for i in range(4):
    ins+=['-i',f'{X}/dialog-vocal-samples/whisper_{i+1}.ogg']; flt.append(f'[{i}:a]aformat=channel_layouts=mono:sample_rates=44100[a{i}]')
tmp=OUT+'/sfx/whisper_tmp.wav'
ff([*ins,'-filter_complex',';'.join(flt)+';'+''.join(f'[a{i}]' for i in range(4))+'concat=n=4:v=0:a=1[m]','-map','[m]',tmp])
cut(tmp,OUT+'/sfx/whisper.ogg',0,1.6); os.remove(tmp); files['whisper']='assets/sfx/whisper.ogg'
print(json.dumps(files,ensure_ascii=False))
