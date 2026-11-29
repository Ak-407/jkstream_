"""Run the original MiniLM sentence encoder on CPU without the training stack."""
import gzip
import json
from functools import lru_cache
from pathlib import Path

import numpy as np

MODEL_DIR = Path(__file__).resolve().parent / "models"


@lru_cache(maxsize=1)
def job_index():
    with gzip.open(MODEL_DIR / "jobs.json.gz", "rt", encoding="utf-8") as source:
        jobs = json.load(source)
    embeddings = np.load(MODEL_DIR / "jobs_embeddings.npy", allow_pickle=False)
    return jobs, embeddings


@lru_cache(maxsize=1)
def encoder():
    from onnxruntime import InferenceSession, SessionOptions
    from tokenizers import Tokenizer

    tokenizer = Tokenizer.from_file(str(MODEL_DIR / "encoder" / "tokenizer.json"))
    tokenizer.enable_truncation(max_length=128)
    options = SessionOptions()
    options.intra_op_num_threads = 1
    options.inter_op_num_threads = 1
    model = InferenceSession(
        str(MODEL_DIR / "encoder" / "model_quint8_avx2.onnx"),
        sess_options=options,
        providers=["CPUExecutionProvider"],
    )
    return tokenizer, model


def encode_resume(text):
    tokenizer, model = encoder()
    tokens = tokenizer.encode(text)
    inputs = {
        "input_ids": np.asarray([tokens.ids], dtype=np.int64),
        "attention_mask": np.asarray([tokens.attention_mask], dtype=np.int64),
        "token_type_ids": np.asarray([tokens.type_ids], dtype=np.int64),
    }
    vectors = model.run(None, {i.name: inputs[i.name] for i in model.get_inputs()})[0][0]
    weights = np.asarray(tokens.attention_mask, dtype=np.float32)
    pooled = np.average(vectors, axis=0, weights=weights)
    return pooled / max(np.linalg.norm(pooled), 1e-12)
