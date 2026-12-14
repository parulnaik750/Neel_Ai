"""
Optional PySide6 System Tray wrapper for the NOVA Windows Desktop Agent.
"""

from __future__ import annotations

import sys
import threading
import webbrowser
import uvicorn
from PySide6.QtGui import QAction
from PySide6.QtWidgets import QApplication, QMenu, QSystemTrayIcon

from main import app


def start_server() -> None:
    uvicorn.run(app, host="127.0.0.1", port=8765, log_level="warning")


def run_tray() -> None:
    qt_app = QApplication(sys.argv)
    qt_app.setQuitOnLastWindowClosed(False)

    server_thread = threading.Thread(target=start_server, daemon=True)
    server_thread.start()

    tray = QSystemTrayIcon()
    tray.setToolTip("NOVA Desktop Agent (127.0.0.1:8765)")

    menu = QMenu()
    open_ui = QAction("Open NOVA Command Center")
    open_ui.triggered.connect(lambda: webbrowser.open("http://localhost:3000"))
    menu.addAction(open_ui)

    quit_action = QAction("Disconnect & Exit")
    quit_action.triggered.connect(qt_app.quit)
    menu.addAction(quit_action)

    tray.setContextMenu(menu)
    tray.show()
    sys.exit(qt_app.exec())


if __name__ == "__main__":
    run_tray()
