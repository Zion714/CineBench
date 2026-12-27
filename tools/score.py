"""Compute offline CineBench metrics. Works on any folder of MP4 files."""

import argparse
import hashlib
import json
from pathlib import Path
import cv2
import numpy as np

CLIP_SHA = "b8cca3fd41ae0c99ba7e8951adf17d267cdb84cd88be6f7c2e0eca1737a03836"
HEAD_SHA = "2cd4e60f4f24ae3bcd57b847b13c1f3ba27edc28cc1a7f9ce74ee9f421243cba"


def digest(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(2**20), b""):
            h.update(block)
    return h.hexdigest()


def predictor(weights, head, device):
    import torch
    from torchvision import transforms as T
    import clip

    if digest(weights) != CLIP_SHA or digest(head) != HEAD_SHA:
        raise ValueError("Unexpected weights. Check the pinned hashes in score.py")
    network, _ = clip.load(str(weights), device="cpu")
    net = network.visual.eval().to(device)
    del network
    model = torch.nn.Linear(768, 1)
    model.load_state_dict(torch.load(head, map_location="cpu", weights_only=True))
    model = model.eval().to(device)
    # VBench clip_transform(224), tensor input
    scale = T.Compose(
        [
            T.Resize(224, interpolation=T.InterpolationMode.BICUBIC, antialias=False),
            T.CenterCrop(224),
        ]
    )
    normalize = T.Normalize(
        (0.48145466, 0.4578275, 0.40821073), (0.26862954, 0.26130258, 0.27577711)
    )

    @torch.inference_mode()
    def infer(batch):
        x = torch.from_numpy(np.stack(batch)).permute(0, 3, 1, 2)
        x = normalize(scale(x).float() / 255).to(device)
        z = torch.nn.functional.normalize(net(x).float(), dim=-1)
        return (model(z).flatten() / 10).cpu().tolist()

    return infer


def measure(path, infer=None, n_samples=16):
    cap = cv2.VideoCapture(str(path))
    count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    fps = cap.get(cv2.CAP_PROP_FPS)
    if count < 2 or not fps:
        raise ValueError(f"Cannot decode {path}")
    wanted = np.linspace(0, count - 1, min(count, n_samples), dtype=int).tolist()
    means, shadows, highs, texture, diffs, batch = [], [], [], [], [], []
    previous = None
    for i in range(count):
        ok, frame = cap.read()
        if not ok:
            raise ValueError(f"{path}: missing frame {i}")
        if previous is not None:
            diffs.append(np.mean(cv2.mean(cv2.absdiff(frame, previous))[:3]))
        previous = frame
        if i in wanted:
            y = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            means.append(y.mean())
            shadows.append((y < 32).mean())
            highs.append((y > 239).mean())
            small = cv2.resize(y, (480, 270), interpolation=cv2.INTER_AREA)
            texture.append(np.mean(np.abs(cv2.Laplacian(small, cv2.CV_32F))))
            if infer:
                batch.append(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
    cap.release()
    avg = lambda values: round(float(np.mean(values)), 7)
    result = dict(
        sha256=digest(path),
        width=frame.shape[1],
        height=frame.shape[0],
        frames=count,
        fps=round(fps, 5),
        sample_indices=wanted,
        luma=avg(means),
        dark=avg(shadows),
        bright=avg(highs),
        edge=avg(texture),
        stability=round(1 - avg(diffs) / 255, 7),
        luma_series=[round(float(v), 2) for v in means],
    )
    if infer:
        scores = [
            s
            for offset in range(0, len(batch), 8)
            for s in infer(batch[offset : offset + 8])
        ]
        result.update(
            aesthetic=avg(scores), aesthetic_series=[round(v, 6) for v in scores]
        )
    return result


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("folder", type=Path)
    p.add_argument("out", type=Path)
    p.add_argument("--clip", type=Path)
    p.add_argument("--head", type=Path)
    p.add_argument("--device", default="cpu")
    args = p.parse_args()
    if bool(args.clip) != bool(args.head):
        p.error("--clip and --head must be supplied together")
    infer = predictor(args.clip, args.head, args.device) if args.clip else None
    out = {}
    for file in sorted(args.folder.glob("*.mp4")):
        key = args.folder.name + "/" + file.name
        out[key] = measure(file, infer)
        print(file.name, out[key].get("aesthetic"), flush=True)
    if not out:
        raise ValueError("No MP4 files found")
    args.out.write_text(json.dumps(out, indent=2), encoding="utf-8")
