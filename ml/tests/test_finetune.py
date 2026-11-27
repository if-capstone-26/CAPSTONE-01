"""Tests for the fine-tuning data encoding and the model evaluation. They need no PyTorch or model download: the
encoding is checked with a stand-in tokenizer and the evaluation with the rule-based template, so they run in CI.
Run from the repo root: python -m unittest discover -s ml/tests"""

from __future__ import annotations

import copy
import json
import sys
import unittest
from pathlib import Path

ML_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ML_ROOT / "scripts"))

try:
    import sklearn  # noqa: F401
    import yaml  # noqa: F401
except ImportError:
    raise unittest.SkipTest("Fine-tuning tests need ml/requirements-llm.txt")

from clustering.model import ClusterModel  # noqa: E402
from finetune.config import IGNORE_INDEX  # noqa: E402
from finetune.data import encode, encode_all, pad_batch  # noqa: E402
from llm.clients import TemplateClient  # noqa: E402
from llm.config import MAX_ATTEMPTS  # noqa: E402
from llm.evaluation import evaluate, summary  # noqa: E402
from llm.finetune import build_dataset, period_ends  # noqa: E402
from llm.metrics import load_llm_series  # noqa: E402


class CharTokenizer:
    """Stand-in for a chat tokenizer: one token per character of a ChatML-like rendering."""

    pad_token_id = 0

    def apply_chat_template(self, messages, add_generation_prompt=False, tokenize=True):
        text = "".join(f"<{m['role']}>{m['content']}</>" for m in messages)
        if add_generation_prompt:
            text += "<assistant>"
        return [ord(c) for c in text] if tokenize else text


CHAT = [
    {"role": "system", "content": "aturan"},
    {"role": "user", "content": "{\"uko\": 1}"},
    {"role": "assistant", "content": "{\"summary\": \"ok\"}"},
]


class EncodingTest(unittest.TestCase):
    def test_only_the_answer_carries_the_loss(self):
        tokenizer = CharTokenizer()
        row = encode(tokenizer, CHAT, max_length=10_000)
        prompt = tokenizer.apply_chat_template(CHAT[:-1], add_generation_prompt=True)
        self.assertEqual(row["labels"][: len(prompt)], [IGNORE_INDEX] * len(prompt))
        answer = "".join(chr(t) for t in row["labels"][len(prompt):])
        self.assertEqual(answer, CHAT[-1]["content"] + "</>")
        self.assertEqual(row["input_ids"], tokenizer.apply_chat_template(CHAT))

    def test_too_long_examples_are_skipped_not_cut(self):
        length = len(CharTokenizer().apply_chat_template(CHAT))
        encoded = encode_all(CharTokenizer(), [{"messages": CHAT}] * 2, max_length=length - 1)
        self.assertEqual((encoded.rows, encoded.skipped), ([], 2))
        self.assertEqual(len(encode_all(CharTokenizer(), [{"messages": CHAT}], max_length=length).rows), 1)

    def test_an_example_must_end_with_the_answer(self):
        with self.assertRaises(ValueError):
            encode(CharTokenizer(), CHAT[:-1], max_length=10_000)

    def test_padding_is_masked(self):
        short = {"input_ids": [5, 6], "labels": [IGNORE_INDEX, 6]}
        long = {"input_ids": [1, 2, 3], "labels": [IGNORE_INDEX, 2, 3]}
        batch = pad_batch([short, long], pad_token_id=0)
        self.assertEqual(batch["input_ids"][0], [5, 6, 0])
        self.assertEqual(batch["attention_mask"][0], [1, 1, 0])
        self.assertEqual(batch["labels"][0], [IGNORE_INDEX, 6, IGNORE_INDEX])


class GarbageClient:
    name = "garbage"

    def chat(self, messages, schema, payload):
        return "bukan json"


class EvaluationTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.profile, cls.series = load_llm_series(ML_ROOT / "data")
        cls.model = ClusterModel.load(ML_ROOT / "models" / "anomaly_clustering.json")
        dates = period_ends(cls.series["dpk"].index, "month", 1)
        data = build_dataset(cls.profile, cls.series, cls.model, [], TemplateClient(), dates,
                             list(cls.profile.index[:4]))
        cls.examples = [row for rows in data.splits.values() for row in rows]

    def run_eval(self, client, examples=None, few_shot=True):
        return evaluate(examples or self.examples, self.profile, self.series, self.model, [], client, few_shot)

    def test_the_teacher_scores_full_marks(self):
        result = summary(self.run_eval(TemplateClient(), few_shot=False), TemplateClient.name, False)
        self.assertEqual(result["examples"], len(self.examples))
        for key in ("valid_first_attempt", "valid", "recommendations_from_playbook", "recommendation_overlap",
                    "top_recommendation_match"):
            self.assertEqual(result[key], 1.0, key)
        self.assertEqual(result["mean_attempts"], 1.0)

    def test_answers_that_never_validate_count_as_invalid(self):
        result = summary(self.run_eval(GarbageClient()), GarbageClient.name, True)
        self.assertEqual((result["valid"], result["valid_first_attempt"]), (0.0, 0.0))
        self.assertIsNone(result["recommendation_overlap"])
        judged = self.run_eval(GarbageClient(), self.examples[:1])[0]
        self.assertEqual(judged.attempts, MAX_ATTEMPTS)
        self.assertTrue(all("JSON tidak valid" in errors[0] for errors in judged.errors))

    def test_an_input_that_differs_from_the_dataset_is_refused(self):
        changed = copy.deepcopy(self.examples[:1])
        view = json.loads(changed[0]["messages"][1]["content"])
        view["ews_alerts"] = [{"metric": "dpk"}]
        changed[0]["messages"][1]["content"] = json.dumps(view)
        with self.assertRaises(ValueError):
            self.run_eval(TemplateClient(), changed)


if __name__ == "__main__":
    unittest.main()
