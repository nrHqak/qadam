"""Optional, CPU-only ONNX inference. No model downloads at runtime."""

from functools import lru_cache
from importlib import import_module
from pathlib import Path
from typing import Any


@lru_cache(maxsize=1)
def load(directory: str) -> tuple[Any, Any]:
    runtime = import_module("onnxruntime")
    runtime.disable_telemetry_events()
    options = runtime.SessionOptions()
    options.intra_op_num_threads = 2
    path = Path(directory)
    tokenizer = import_module("tokenizers").Tokenizer.from_file(
        str(path / "tokenizer.json")
    )
    tokenizer.enable_truncation(max_length=128)
    tokenizer.enable_padding(pad_id=1, pad_token="<pad>")
    return tokenizer, runtime.InferenceSession(
        str(path / "model.onnx"), options, providers=["CPUExecutionProvider"]
    )


def encode(directory: str, labels: list[str]) -> dict[str, list[float]]:
    if not directory or not labels:
        return {}
    np = import_module("numpy")
    tokenizer, model = load(directory)
    result: dict[str, list[float]] = {}
    for i in range(0, len(labels), 32):
        batch = labels[i : i + 32]
        encoded = tokenizer.encode_batch(["query: " + s for s in batch])
        ids = np.asarray([t.ids for t in encoded], dtype=np.int64)
        mask = np.asarray([t.attention_mask for t in encoded], dtype=np.int64)
        out = model.run(
            None,
            {
                "input_ids": ids,
                "attention_mask": mask,
                "token_type_ids": np.zeros_like(ids),
            },
        )[0]
        pooled = (out * mask[:, :, None]).sum(axis=1) / mask.sum(axis=1)[:, None]
        vectors = pooled / np.maximum(
            np.linalg.norm(pooled, axis=1, keepdims=True), 1e-12
        )
        result.update(zip(batch, vectors.tolist(), strict=True))
    return result


def cosine(vectors: dict[str, list[float]], a: str, b: str) -> float:
    if not vectors:
        return 0
    return min(
        1, max(0, sum(x * y for x, y in zip(vectors[a], vectors[b], strict=True)))
    )
