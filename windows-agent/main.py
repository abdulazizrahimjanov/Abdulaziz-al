from automation.desktop_automation import (
    execute_allowlisted_action,
    get_active_window_title,
    trigger_emergency_stop,
)
from capture.screen_capture import capture_primary_screen_base64
from security.agent_auth import load_agent_session


def main() -> None:
    print("ABDULAZIZ AI — Windows Desktop Agent")
    consent = input("Ekran tahlili va boshqaruviga ruxsat berasizmi? (ha/yoq): ").strip().lower()
    if consent != "ha":
        print("Agent bekor qilindi.")
        return

    session = load_agent_session()
    print(f"Qurilma ulangan: {session.device_id} | Faol oyna: {get_active_window_title()}")

    _, w, h = capture_primary_screen_base64()
    print(f"Ekran tasviri olindi: {w}x{h}")

    cmd = input("Sinov amali ('identify_window' yoki 'stop'): ").strip().lower()
    if cmd == "stop":
        trigger_emergency_stop()
        print("Favqulodda to'xtatish yoqildi.")
        return

    res = execute_allowlisted_action(cmd, {"requires_confirmation": False}, user_confirmed=True)
    print("Natija:", res)


if __name__ == "__main__":
    main()
