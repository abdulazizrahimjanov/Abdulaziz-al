import os
from dataclasses import dataclass


@dataclass
class AgentSession:
    backend_url: str
    firebase_id_token: str
    device_id: str
    authorized: bool = False


def load_agent_session() -> AgentSession:
    backend_url = os.environ.get("ABDULAZIZ_BACKEND_URL", "http://localhost:3000").rstrip("/")
    token = os.environ.get("ABDULAZIZ_FIREBASE_TOKEN", "").strip()
    device_id = os.environ.get("ABDULAZIZ_DEVICE_ID", "").strip()
    if not token or not device_id:
        raise RuntimeError(
            "ABDULAZIZ_FIREBASE_TOKEN va ABDULAZIZ_DEVICE_ID muhit o'zgaruvchilari o'rnatilishi shart."
        )
    return AgentSession(
        backend_url=backend_url,
        firebase_id_token=token,
        device_id=device_id,
        authorized=True,
    )
