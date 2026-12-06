import requests
from security.agent_auth import AgentSession


class BackendClient:
    def __init__(self, session: AgentSession) -> None:
        self.session = session

    def _headers(self) -> dict:
        return {
            "Authorization": f"Bearer {self.session.firebase_id_token}",
            "Content-Type": "application/json",
        }

    def analyze_screen(self, instruction: str, image_base64: str, connections: list) -> dict:
        url = f"{self.session.backend_url}/api/screen/analyze"
        resp = requests.post(
            url,
            headers=self._headers(),
            json={
                "instruction": instruction,
                "imageBase64": image_base64,
                "mimeType": "image/png",
                "connections": connections,
            },
            timeout=30,
        )
        resp.raise_for_status()
        return resp.json()
