"""Verification suite for Stonic Voice Phase 2A, 2B, and 2C Python parity."""
from __future__ import annotations

import asyncio
import compileall
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import AsyncMock

import numpy as np

VOICE_ROOT = Path(__file__).resolve().parent.parent / "resources" / "stonic-voice"
if str(VOICE_ROOT) not in sys.path:
    sys.path.insert(0, str(VOICE_ROOT))

import server as voice_server  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from stonic_voice import (  # noqa: E402
    agent,
    agent_service,
    config,
    ears,
    hold,
    people,
    phrases,
    pipeline,
    recall,
    safety,
    schedules,
    server_prompt,
    soul,
    tts_gemini,
    voice_id,
)


class Phase2PythonTests(unittest.TestCase):
    def test_01_compile_all_python_files(self):
        ok = compileall.compile_dir(str(VOICE_ROOT), quiet=2)
        self.assertTrue(ok)

    def test_02_phrases_and_hold(self):
        self.assertTrue(phrases.is_stop_request("ruko please"))
        self.assertTrue(phrases.is_stop_request("stop everything"))
        self.assertTrue(phrases.is_backchannel("hmm okay"))
        self.assertTrue(phrases.is_listening_sound("haan theek hai"))
        self.assertTrue(phrases.wants_floor("suno ek second"))
        self.assertEqual(phrases.real_words("hmm hello world"), ["hello", "world"])
        self.assertEqual(hold.FLOWING_SECS, 0.15)
        self.assertEqual(hold.HARD_MAX_SECS, 6.0)

    def test_03_voice_id_and_people(self):
        self.assertTrue(voice_id.available(), "speaker.onnx and silero_vad.onnx must be available")
        det = voice_id.SpeechDetector()
        silence = np.zeros(voice_id.FRAME, dtype=np.int16)
        prob = det(silence)
        self.assertGreaterEqual(prob, 0.0)
        self.assertLessEqual(prob, 1.0)

        owner_vec = np.zeros(voice_id.DIM, dtype=np.float32)
        owner_vec[0] = 1.0
        owner = voice_id.Person(id="owner", name="Alfaaz", relation="owner", owner=True, can_work=True, can_know=True, templates=(owner_vec,))
        cfg = people.PeopleConfig(on=True, unknown="talk", people=(owner,))
        self.assertTrue(cfg.ready)
        ppl = people.People(cfg, names=("Alfaaz", "ARIAL"))
        ppl.turn(True)
        ppl.audio(silence.tobytes(), 16000)
        ppl.turn(False)
        self.assertIsNone(ppl.gate("Read", {"file_path": "note.md"}, "C:/tmp/mem"))

    def test_04_recall_bridge(self):
        recall.configure(True)
        self.assertFalse(recall.worth_asking("hi"))
        self.assertTrue(recall.worth_asking("what did we decide about the server yesterday"))

        async def run_recall():
            task = asyncio.create_task(recall.ask("what did we decide about the server yesterday"))
            await asyncio.sleep(0.02)
            # Capture pending id
            self.assertEqual(len(recall._waiting), 1)
            call_id = next(iter(recall._waiting))
            delivered = recall.resolve({"id": call_id, "note": "Use port 8765."})
            self.assertTrue(delivered)
            return await task

        note = asyncio.run(run_recall())
        self.assertEqual(note, "Use port 8765.")
        recall.configure(False)

    def test_05_ears_and_tts_net_meter(self):
        self.assertEqual(ears.NAP_AFTER_SECS, 10.0)
        self.assertGreaterEqual(tts_gemini.START_CUSHION_SECS, 1.0)
        self.assertLessEqual(tts_gemini.START_CUSHION_SECS, tts_gemini.MAX_START_CUSHION_SECS)

        now = [100.0]
        meter = tts_gemini.NetMeter(now=lambda: now[0])
        self.assertEqual(meter.level_now(), "good")
        meter.gap(0.3)
        now[0] += 1.0
        meter.gap(0.3)
        self.assertEqual(meter.level_now(), "weak")
        watch = tts_gemini.LoopWatch(now=lambda: now[0], tick=0.1)
        watch.woke(now[0] - 0.5)
        self.assertTrue(watch.stalled_since(now[0] - 0.1))

    def test_06_config_and_local_server_prompt(self):
        os.environ["STONIC_VOICE_KEYS"] = "secret"
        try:
            loaded = config.set_app_config({
                "mode": "custom",
                "voice": "live",
                "keys": {"gemini": "AIza-test", "anthropic": "sk-ant-test"},
                "brain": {"provider": "anthropic", "model": "claude-haiku-5-5", "thinking": "medium"},
                "character": {"id": "custom", "name": "ARIAL", "gender": "female", "prompt": "Be helpful."},
                "language": {"id": "hi-ur", "name": "Hindi / Urdu", "stt": ["hi-IN", "ur-PK", "en-US"], "script": "roman"},
                "agent": {
                    "tools": [],
                    "memory": "mem",
                    "catch_up": {
                        "lines": [{"role": "user", "text": "hello"}, {"role": "assistant", "text": "hi"}],
                        "summary": "greeted",
                    },
                },
                "screen": {"aim": "claude", "monitors": "all", "max_wide_looks": 3},
            })
        finally:
            config.clear_app_config()
            os.environ.pop("STONIC_VOICE_KEYS", None)

        self.assertEqual(loaded.gateway.url, "")
        self.assertFalse(loaded.is_cloud)
        self.assertEqual(loaded.language.id, "hi-ur")
        self.assertIsNotNone(loaded.agent.catch_up)
        self.assertEqual(loaded.voice.start_cushion_secs, 1.0)
        self.assertTrue(loaded.voice.net_label)
        self.assertEqual(loaded.screen_limits.max_wide_looks, 3)

        prompt_txt = server_prompt.cue_marker([
            {"kind": "elsewhere", "lines": [["user", "hi"]], "summary": "s"},
            {"kind": "voice", "who": "owner", "owner": "Alfaaz"},
            {"kind": "retry"},
        ])
        self.assertIn("Summary: s", prompt_txt)
        self.assertIn("Speaker: Alfaaz", prompt_txt)
        self.assertIn("did not hear", prompt_txt)
        self.assertTrue(server_prompt.is_opening_cue("@@STONIC:1:voice.open:test@@"))
        desc, sch = server_prompt.hollow_tool("people", "default", "remember_voice", {"type": "object"})
        self.assertIn("speaker", desc.lower())
        self.assertEqual(sch, {"type": "object"})

    def test_07_agent_and_agent_service_alignment(self):
        self.assertIn("search_past_talks", agent._APP_MEMORY_TOOLS)
        self.assertIn("remember_photo", agent._APP_MEMORY_TOOLS)
        self.assertIn("remember_face", agent._APP_MEMORY_TOOLS)
        self.assertTrue(agent.usage_capped("Your credit balance is too low to continue"))
        self.assertEqual(agent.draft_label("Write", '{"file_path": "/tmp/a.txt"}'), "Writing a.txt")
        self.assertEqual(agent.draft_label("PowerShell", "x" * 130), "Preparing a command")
        self.assertEqual(agent_service._words("Hello, world!"), ["hello", "world"])
        self.assertTrue(agent_service._covered("can you check server port now", "check server port"))

    def test_08_soul_safety_schedules(self):
        self.assertIn("moment", soul.MODES)
        self.assertIn("sleep", soul.MODES)
        self.assertIn("Read", soul.READ_TOOLS)
        verdict = safety.review_tool("PowerShell", {"command": "Remove-Item -Recurse C:\\Windows"})
        self.assertEqual(verdict.action, "deny")
        self.assertEqual(schedules.CREATE_TOOL, "CronCreate")

    def test_09_server_routes(self):
        voice_server.TOKEN = "test-route-token"
        headers = {"x-stonic-voice-token": "test-route-token"}

        orig_compact = voice_server.pipeline.compact_now
        orig_thinking = voice_server.pipeline.set_thinking
        orig_context = voice_server.pipeline.context_usage
        orig_soul_think = voice_server.soul.think
        orig_soul_stop = voice_server.soul.stop

        voice_server.pipeline.compact_now = AsyncMock(return_value=True)
        voice_server.pipeline.set_thinking = AsyncMock(return_value=True)
        voice_server.pipeline.context_usage = AsyncMock(return_value={"used": 100, "limit": 167000})
        voice_server.soul.think = AsyncMock(return_value={"ok": True, "run": "r1"})
        voice_server.soul.stop = AsyncMock(return_value=True)
        try:
            with TestClient(voice_server.app) as client:
                r1 = client.post("/beta/compact", headers=headers)
                self.assertEqual(r1.status_code, 200)
                self.assertEqual(r1.json(), {"ok": True, "started": True})

                r2 = client.post("/beta/thinking", json={"level": "high"}, headers=headers)
                self.assertEqual(r2.status_code, 200)
                self.assertEqual(r2.json(), {"ok": True, "applied": True})

                r2_bad = client.post("/beta/thinking", json={"level": "ultra"}, headers=headers)
                self.assertEqual(r2_bad.status_code, 400)

                r3 = client.get("/beta/context", headers=headers)
                self.assertEqual(r3.status_code, 200)
                self.assertEqual(r3.json()["context"]["used"], 100)

                r4 = client.post("/beta/recall-result", json={"id": "missing", "note": "x"}, headers=headers)
                self.assertEqual(r4.status_code, 200)
                self.assertEqual(r4.json(), {"ok": True, "delivered": False})

                r5 = client.post("/soul/think", json={"run": "r1", "mode": "moment"}, headers=headers)
                self.assertEqual(r5.status_code, 200)
                self.assertEqual(r5.json()["run"], "r1")

                r6 = client.post("/soul/stop", json={"run": "r1"}, headers=headers)
                self.assertEqual(r6.status_code, 200)
                self.assertEqual(r6.json(), {"ok": True, "stopped": True})

                r_unauth = client.get("/beta/context")
                self.assertEqual(r_unauth.status_code, 401)
        finally:
            voice_server.pipeline.compact_now = orig_compact
            voice_server.pipeline.set_thinking = orig_thinking
            voice_server.pipeline.context_usage = orig_context
            voice_server.soul.think = orig_soul_think
            voice_server.soul.stop = orig_soul_stop


if __name__ == "__main__":
    unittest.main(verbosity=2)
