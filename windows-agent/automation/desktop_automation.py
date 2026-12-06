import subprocess
import threading
import pyautogui
import pygetwindow as gw

# Strict allowlist of desktop actions; NEVER execute arbitrary shell commands from AI output.
ALLOWED_ACTIONS = {"click", "move", "scroll", "type", "launch_app", "identify_window"}
ALLOWED_APPS = {
    "notepad": "notepad.exe",
    "calc": "calc.exe",
    "explorer": "explorer.exe",
}

_emergency_stop = threading.Event()


def trigger_emergency_stop() -> None:
    _emergency_stop.set()


def reset_emergency_stop() -> None:
    _emergency_stop.clear()


def is_emergency_stopped() -> bool:
    return _emergency_stop.is_set()


def get_active_window_title() -> str:
    win = gw.getActiveWindow()
    return win.title if win and win.title else "Unknown"


def execute_allowlisted_action(action: str, params: dict, user_confirmed: bool) -> dict:
    if _emergency_stop.is_set():
        return {"ok": False, "reason": "Emergency stop active"}

    if action not in ALLOWED_ACTIONS:
        return {"ok": False, "reason": f"Action '{action}' is not in allowlist"}

    if params.get("requires_confirmation", True) and not user_confirmed:
        return {"ok": False, "reason": "Explicit user confirmation required"}

    pyautogui.FAILSAFE = True

    if action == "identify_window":
        return {"ok": True, "active_window": get_active_window_title()}

    if action == "move":
        x, y = int(params["x"]), int(params["y"])
        pyautogui.moveTo(x, y, duration=0.2)
        return {"ok": True, "moved_to": [x, y]}

    if action == "click":
        x, y = int(params["x"]), int(params["y"])
        pyautogui.click(x=x, y=y)
        return {"ok": True, "clicked": [x, y]}

    if action == "scroll":
        clicks = int(params.get("amount", -300))
        pyautogui.scroll(clicks)
        return {"ok": True, "scrolled": clicks}

    if action == "type":
        text = str(params.get("text", ""))[:500]
        pyautogui.write(text, interval=0.02)
        return {"ok": True, "typed_chars": len(text)}

    if action == "launch_app":
        app_key = str(params.get("app", "")).lower()
        exe = ALLOWED_APPS.get(app_key)
        if not exe:
            return {"ok": False, "reason": "App is not in strict launch allowlist"}
        subprocess.Popen([exe], shell=False)
        return {"ok": True, "launched": exe}

    return {"ok": False, "reason": "Unsupported action"}
