# 장소 배경 2차 (2026-12-08): Uncle Mugen 팩에서 12개 장소를 더 넣는다. CREDITS.md "장소 배경 이미지 2차" 참고.
# 사용: python3 -I tools/build_bg2.py <팩을 푼 폴더 x/>   → assets/bg/*.webp, assets.json·catalog.json 갱신
# 원본 팩은 저장소에 넣지 않는다. 1600×900 으로 가운데를 잘라 webp 로 줄인다 (1차와 같은 방식).
import json, os, subprocess, sys

X = sys.argv[1]
P1, P2, MB = f"{X}/pack1/pack1", f"{X}/pack2/pack2", f"{X}/modernBG/modernBG"
# id: (설명(jev 가 읽는다), 그라데이션, 틴트, 입자, {시간대: 원본})
SCENES = {
    "bar_pub": ("현대식 바, 술집, 클럽 라운지, 칵테일 바, 헌팅포차 같은 술자리",
                "radial-gradient(ellipse at 50% 40%, #5a2a2a 0%, #241014 60%, #0c0406 100%)", "rgba(30,10,14,.70)", "motes",
                {"night": f"{P2}/Bar Photos/DSC_0186.webp"}),
    "oriental_village": ("동양풍 옛 마을, 무협·사극의 객잔 거리, 기와집과 마당",
                         "linear-gradient(180deg, #6a5a44 0%, #3a2e22 60%, #16110c 100%)", "rgba(34,26,16,.70)", "motes",
                         {"day": f"{P1}/Assorted/oriental_day.webp", "night": f"{P1}/Assorted/oriental_night.webp"}),
    "subway_train": ("지하철·전철·기차 안, 열차 객실",
                     "linear-gradient(180deg, #3a4a6a 0%, #1e2638 60%, #0c1018 100%)", "rgba(16,20,32,.70)", None,
                     {"day": f"{P1}/Assorted/train_one.webp"}),
    "train_station": ("기차역 승강장, 지하철역, 플랫폼",
                      "linear-gradient(180deg, #5a6878 0%, #2c3440 60%, #12161c 100%)", "rgba(20,24,30,.70)", None,
                      {"day": f"{P1}/Assorted/train_station_morning copy.webp", "dusk": f"{P1}/Assorted/train_station_almost_dusk copy.webp",
                       "night": f"{P1}/Assorted/train_station_night copy.webp"}),
    "prison": ("감옥, 유치장, 독방, 갇힌 방",
               "linear-gradient(180deg, #46504e 0%, #222826 60%, #0c0e0e 100%)", "rgba(16,20,20,.76)", None,
               {"day": f"{P1}/Assorted/holding_cell.webp"}),
    "kitchen": ("집 부엌, 주방, 식탁에서 요리하는 곳",
                "linear-gradient(180deg, #6a5e50 0%, #342e28 60%, #141210 100%)", "rgba(30,26,22,.70)", None,
                {"day": f"{P1}/Assorted/kitchen_day.webp", "night": f"{P1}/Assorted/kitchen_night.webp"}),
    "mansion": ("대저택, 부잣집, 재벌가 저택과 정원",
                "linear-gradient(180deg, #5a6a7a 0%, #2c3440 60%, #10141a 100%)", "rgba(20,24,30,.66)", None,
                {"day": f"{P1}/Assorted/the_jp_mansion_day.webp", "dusk": f"{P1}/Assorted/the_jp_mansion_afternoon.webp",
                 "night": f"{P1}/Assorted/the_jp_mansion_night.webp"}),
    "gym": ("체육관, 실내 경기장, 농구 코트, 축구장·야구장 같은 경기장",
            "linear-gradient(180deg, #6a5a44 0%, #3a3024 60%, #16120c 100%)", "rgba(30,24,16,.68)", "motes",
            {"day": f"{P2}/School Science Lab/auditorium_day - 16.webp"}),
    "park": ("공원, 산책로, 나무 많은 길",
             "linear-gradient(180deg, #4a7a5a 0%, #24402e 60%, #0e1a12 100%)", "rgba(16,30,20,.62)", "motes",
             {"day": f"{P2}/Park Urban/park_no_fence_day.webp", "night": f"{P2}/Park Urban/park_no_fence_night.webp"}),
    "town_street": ("동네 골목길, 주택가, 등하굣길",
                    "linear-gradient(180deg, #6a7a8a 0%, #343c46 60%, #12161a 100%)", "rgba(22,26,30,.62)", None,
                    {"day": f"{P1}/Modern Urban/street_redux_day.webp", "dusk": f"{P1}/Modern Urban/street_redux_evening.webp",
                     "night": f"{P1}/Modern Urban/street_redux_night.webp"}),
    "downtown": ("도심 번화가, 버스 정류장, 편의점·식당이 늘어선 상가 거리",
                 "linear-gradient(180deg, #4a5a7a 0%, #262e40 60%, #0e1018 100%)", "rgba(18,22,32,.64)", None,
                 {"day": f"{P2}/Park Urban/bus stop noon.webp", "dusk": f"{P2}/Park Urban/bus stop evening.webp",
                  "night": f"{P2}/Park Urban/bus stop night.webp"}),
    "pool": ("수영장, 실내 수영장, 물놀이",
             "linear-gradient(180deg, #3a7a9a 0%, #1c3e50 60%, #0a1820 100%)", "rgba(12,28,38,.60)", None,
             {"day": f"{P1}/Modern Urban/pool_open_day.webp", "dusk": f"{P1}/Modern Urban/pool_afternoon_or_early_morning_depending_on_your_mood.webp",
              "night": f"{P1}/Modern Urban/pool_night.webp"}),
}
assets = json.load(open("assets.json"))
catalog = json.load(open("catalog.json"))
for sid, (desc, bg, tint, parts, imgs) in SCENES.items():
    image = {}
    for t, src in imgs.items():
        out = f"assets/bg/{sid}_{t}.webp"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-vf",
                        "scale=1600:900:force_original_aspect_ratio=increase,crop=1600:900", "-c:v", "libwebp", "-quality", "78", out], check=True)
        image[t] = out
        print(out, os.path.getsize(out) // 1024, "KB", "←", src.split("/x/", 1)[-1])
    v = {"bg": bg, "tint": tint}
    if parts:
        v["particles"] = parts
    v["image"] = image
    assets["visual"][sid] = v
    catalog["visual"][sid] = desc
json.dump(assets, open("assets.json", "w"), ensure_ascii=False, indent=2)
json.dump(catalog, open("catalog.json", "w"), ensure_ascii=False, indent=2)
