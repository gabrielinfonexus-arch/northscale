#!/usr/bin/env python3
"""Media pipeline for the NorthScale dashboard (run by Claude, never by the page).
Reads manifest.json [{cr, acc, kind: video|image, url, ...}], downloads each file from Meta's CDN
(URLs come from ads_get_ad_videos / ads_get_creatives, read only), compresses video over ~8 MB
(H.264, longest side ~960, CRF 28 then 32, AAC 96k, faststart), extracts a JPEG thumbnail and
writes result.json with sizes and dimensions. Uploading (upload_asset) and the db map are separate steps."""
import json, os, subprocess, sys, urllib.request
d = sys.argv[1] if len(sys.argv) > 1 else "."
man = json.load(open(os.path.join(d, "manifest.json")))
res = []
def probe(p):
    o = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", p], capture_output=True, text=True).stdout or "{}")
    s = (o.get("streams") or [{}])[0]
    return s.get("width"), s.get("height"), float((o.get("format") or {}).get("duration") or 0)
for m in man:
    r = {"cr": m["cr"], "acc": m["acc"], "kind": m["kind"]}
    try:
        raw = os.path.join(d, f"{m['cr']}.raw")
        req = urllib.request.Request(m["url"], headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=120) as f, open(raw, "wb") as o:
            o.write(f.read())
        if m["kind"] == "video":
            out = os.path.join(d, f"{m['cr']}.mp4")
            size = os.path.getsize(raw)
            if size > 8 * 1024 * 1024:
                for crf in (28, 32):
                    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", raw, "-vf", "scale='if(gt(iw,ih),min(960,iw),-2)':'if(gt(iw,ih),-2,min(960,ih))'", "-c:v", "libx264", "-preset", "veryfast", "-crf", str(crf), "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", out], check=True)
                    if os.path.getsize(out) <= 8 * 1024 * 1024: break
            else:
                # keep the original encoding, only move the index to the front so playback starts at once
                subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", raw, "-c", "copy", "-movflags", "+faststart", out], check=True)
            w, h, dur = probe(out)
            thumb = os.path.join(d, f"{m['cr']}.jpg")
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", str(min(1.0, dur / 3 if dur else 1.0)), "-i", out, "-frames:v", "1", "-vf", "scale='min(640,iw)':-2", "-q:v", "4", thumb], check=True)
            r.update(video=out, thumb=thumb, w=w, h=h, dur=round(dur, 2), bytes=os.path.getsize(out))
        else:
            thumb = os.path.join(d, f"{m['cr']}.jpg")
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", raw, "-vf", "scale='min(1080,iw)':-2", "-q:v", "3", thumb], check=True)
            w, h, _ = probe(thumb)
            r.update(thumb=thumb, w=w, h=h, bytes=os.path.getsize(thumb))
        os.remove(raw)
    except Exception as e:
        r["err"] = str(e)[:300]
    res.append(r)
    print(json.dumps(r))
json.dump(res, open(os.path.join(d, "result.json"), "w"), indent=1)
