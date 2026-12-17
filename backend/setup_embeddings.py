"""Fetch pinned model artifacts only on explicit request."""

import hashlib
import urllib.request
from pathlib import Path

REVISION = "761b726dd34fb83930e26aab4e9ac3899aa1fa78"
FILES = {
    "model.onnx": (
        "onnx/model_quantized.onnx",
        "f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193",
    ),
    "tokenizer.json": (
        "tokenizer.json",
        "0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39",
    ),
}
if __name__ == "__main__":
    path = Path(".models/e5")
    path.mkdir(exist_ok=True, parents=True)
    for name, (source, expected) in FILES.items():
        dest = path / name
        if dest.exists() and hashlib.sha256(dest.read_bytes()).hexdigest() == expected:
            continue
        url = f"https://huggingface.co/Xenova/multilingual-e5-small/resolve/{REVISION}/{source}"
        with urllib.request.urlopen(url, timeout=120) as response:
            data = response.read()
        if hashlib.sha256(data).hexdigest() != expected:
            raise ValueError(name)
        dest.write_bytes(data)
