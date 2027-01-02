"""'KOPIS 열쇠 넣기' 워크플로가 통과한 열쇠만 쓰고, 열쇠를 기록에 남기지 않는지 본다."""
import importlib.util
import os
from pathlib import Path
import re
import stat
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
WORKFLOW = ROOT / ".github/workflows/hostinger-kopis-key.yml"
spec = importlib.util.spec_from_file_location("check_kopis_answer", ROOT / "deploy/hostinger/check_kopis_answer.py")
check = importlib.util.module_from_spec(spec)
spec.loader.exec_module(check)

KEY = "0123456789abcdef-practice-only"
SHOW = "<db><mt20id>PF305189</mt20id><prfnm>공연</prfnm></db>"


def answer(body, root="dbs"):
    return f'<?xml version="1.0" encoding="UTF-8"?>\n<{root}>{body}</{root}>'.encode()


def step(name):
    """워크플로 한 단계의 셸 글을 그대로 꺼낸다."""
    text = WORKFLOW.read_text(encoding="utf-8")
    block = text.split(f"- name: {name}\n", 1)[1].split("\n      - name:", 1)[0]
    lines = block.split("run: |\n", 1)[1].split("\n")
    return "\n".join(line[10:] for line in lines)


class VerdictTest(unittest.TestCase):
    def test_passes_only_when_shows_came_back(self):
        self.assertEqual(check.verdict(answer(SHOW * 3)), (True, "KOPIS 열쇠 확인 통과 (맛보기 공연 3건)"))
        self.assertFalse(check.verdict(answer(""))[0])

    def test_error_numbers_inside_a_200(self):
        for code, word in (("01", "물어본 값"), ("02", "등록되지 않은 열쇠"), ("03", "자료 오류"), ("99", "알 수 없는")):
            passed, message = check.verdict(answer(f"<db><returncode>{code}</returncode><errmsg>x</errmsg></db>"))
            self.assertFalse(passed)
            self.assertIn(word, message)

    def test_other_shapes(self):
        for raw in (b"", b"<html>blocked", answer(SHOW, "response")):
            self.assertFalse(check.verdict(raw)[0])


class WorkflowTest(unittest.TestCase):
    """서버 대신 가짜 ssh 로 워크플로의 셸을 실제로 돌려 본다."""

    def setUp(self):
        self.box = tempfile.TemporaryDirectory()
        self.addCleanup(self.box.cleanup)
        self.home = Path(self.box.name)
        self.server = self.home / "server"
        (self.server / "secrets").mkdir(parents=True)
        (self.server / ".env").write_text(f"A=1\nKMOVEMENT_G1_SECRETS_DIR={self.server}/secrets\n")
        reference = self.server / "secrets/spring_kakao_rest_api_key"
        reference.write_text("x")
        reference.chmod(0o400)
        (self.home / "kmovement-ssh").mkdir()
        tools = self.home / "bin"
        tools.mkdir()
        # ssh 는 마지막 인자를 이 컴퓨터에서 돌리고, curl 은 받은 설정을 적어 둔 뒤 정해 둔 답을 준다.
        self.tool(tools / "ssh", '#!/bin/bash\nprintf "%s\\n" "$*" >> "$LOG"\nlast="${@: -1}"\nexec bash -c "${last//\\/docker\\/kmovement-g1/$SERVER}"\n')
        self.tool(tools / "curl", '#!/bin/bash\nprintf "curl %s\\n" "$*" >> "$LOG"\ncat > "$CURL_CONFIG"\n[ "$CURL_EXIT" = 0 ] && cat "$CURL_ANSWER"\nexit "$CURL_EXIT"\n')
        self.env = {"PATH": f"{tools}:{os.environ['PATH']}", "RUNNER_TEMP": str(self.home), "SERVER": str(self.server), "LOG": str(self.home / "log"),
                    "CURL_CONFIG": str(self.home / "config"), "CURL_ANSWER": str(self.home / "answer"), "CURL_EXIT": "0", "GITHUB_OUTPUT": str(self.home / "output"), "KOPIS_KEY": KEY + "\n"}
        (self.home / "answer").write_bytes(answer(SHOW))

    @staticmethod
    def tool(path, text):
        path.write_text(text)
        path.chmod(path.stat().st_mode | stat.S_IXUSR)

    def run_step(self, name, **changes):
        done = subprocess.run(["bash", "-c", step(name)], cwd=ROOT, env={**self.env, **changes}, capture_output=True, text=True, timeout=30)
        said = done.stdout + done.stderr + (self.home / "log").read_text()
        self.assertNotIn(KEY, said, "열쇠가 기록이나 명령줄에 보인다")
        self.assertNotIn("service=", said)
        return done

    def test_a_good_key_is_checked_from_the_server(self):
        done = self.run_step("Check the key with a real call from the server")
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertIn("통과", done.stdout)
        self.assertRegex((self.home / "config").read_text(), rf'^url = "https://www\.kopis\.or\.kr/openApi/restful/pblprfr\?service={re.escape(KEY)}&stdate=\d{{8}}&eddate=\d{{8}}&cpage=1&rows=5&shcate=CCCD"\n$')
        self.assertEqual((self.home / "output").read_text(), "kopis=ok\n")

    def test_a_bad_key_or_a_blocked_server_stops_here(self):
        (self.home / "answer").write_bytes(answer("<db><returncode>02</returncode></db>"))
        done = self.run_step("Check the key with a real call from the server")
        self.assertEqual(done.returncode, 1)
        self.assertIn("등록되지 않은 열쇠", done.stdout)
        done = self.run_step("Check the key with a real call from the server", CURL_EXIT="28")
        self.assertEqual(done.returncode, 1)
        self.assertIn("curl 오류 28", done.stdout)
        self.assertFalse((self.home / "output").exists())

    def test_the_secret_file_matches_the_other_spring_secrets(self):
        done = self.run_step("Write the secret file and the override on the server")
        self.assertEqual(done.returncode, 0, done.stderr)
        secret = self.server / "secrets/spring_kopis_service_key"
        self.assertEqual(secret.read_text(), KEY)
        self.assertEqual(stat.S_IMODE(secret.stat().st_mode), 0o400)
        self.assertEqual(sorted(path.name for path in secret.parent.iterdir()), ["spring_kakao_rest_api_key", "spring_kopis_service_key"])
        self.assertEqual((self.server / "g1-kopis.override.yml").read_text(), (ROOT / "deploy/hostinger/g1-kopis.override.yml").read_text())

    def test_the_restart_script_is_valid_and_keeps_the_running_files(self):
        script = (ROOT / "deploy/hostinger/apply_kopis_override.sh").read_text()
        subprocess.run(["bash", "-n", "-c", script], check=True)
        self.assertIn("com.docker.compose.project.config_files", script)
        self.assertNotIn("transit", script.lower())


if __name__ == "__main__":
    unittest.main()
