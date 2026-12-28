import asyncio
import json

import pytest
import websockets

from scl_bridge.server import BridgeConfig, SCLBridgeServer
TEST_TOKEN = "TEST-PAIR-CODE-2345"


@pytest.mark.parametrize("first", [
    None,
    json.dumps({"type": "state", "active": {"wah": True}}),
    json.dumps({"type": "auth", "token": "WRONG-CODE-2345"}),
    json.dumps({"type": "auth", "token": TEST_TOKEN.lower().replace("-", "")}),
])
def test_authentication(first):
    async def scenario():
        server = SCLBridgeServer(BridgeConfig(
            host="127.0.0.1", port=0, osc_port=19300, osc_reply_port=19301,
            audio="off", auth_timeout_s=0.2,
        ))
        await server.start()
        try:
            async with websockets.connect(f"ws://127.0.0.1:{server.bound_port}") as ws:
                if first is not None:
                    await ws.send(first)
                if first is None:
                    assert json.loads(await asyncio.wait_for(ws.recv(), 2)) == {"type": "auth_error"}
                    with pytest.raises(websockets.exceptions.ConnectionClosed):
                        await asyncio.wait_for(ws.recv(), 2)
                    return
                msg = json.loads(await asyncio.wait_for(ws.recv(), 2))
                if "TEST" in first.upper():
                    assert msg["type"] == "hello"
                    await ws.send(json.dumps({"type": "ping"}))
                    assert json.loads(await asyncio.wait_for(ws.recv(), 2)) == {"type": "pong"}
                else:
                    assert msg == {"type": "auth_error"}
                    with pytest.raises(websockets.exceptions.ConnectionClosed):
                        await asyncio.wait_for(ws.recv(), 2)
                    assert server.messages_received == 0
        finally:
            await server.stop()
    asyncio.run(scenario())
