import base64
import io
import mss
from PIL import Image


def capture_primary_screen_base64() -> tuple[str, int, int]:
    """Capture primary monitor screenshot and return (base64_png, width, height)."""
    with mss.mss() as sct:
        monitor = sct.monitors[1]
        raw = sct.grab(monitor)
        img = Image.frombytes("RGB", raw.size, raw.bgra, "raw", "BGRX")
        buf = io.BytesIO()
        img.save(buf, format="PNG", optimize=True)
        b64 = base64.b64encode(buf.getvalue()).decode("ascii")
        return b64, img.width, img.height
