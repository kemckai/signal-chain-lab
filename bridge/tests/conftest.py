import json

import pytest
import websockets

TEST_TOKEN = "TEST-PAIR-CODE-2345"


@pytest.fixture(autouse=True)
def bridge_test_auth(tmp_path, monkeypatch, request):
    path = tmp_path / "pairing-code"
    path.write_text(TEST_TOKEN + "\n")
    monkeypatch.setenv("SCL_BRIDGE_TOKEN_FILE", str(path))
    if request.module.__name__.endswith("test_auth"):
        return
    original = websockets.connect

    class AuthenticatedConnect:
        def __init__(self, *args, **kwargs):
            self.ctx = original(*args, **kwargs)

        async def __aenter__(self):
            ws = await self.ctx.__aenter__()
            await ws.send(json.dumps({"type": "auth", "token": TEST_TOKEN}))
            return ws

        async def __aexit__(self, *args):
            return await self.ctx.__aexit__(*args)

    monkeypatch.setattr(websockets, "connect", AuthenticatedConnect)
