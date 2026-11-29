@echo off
title Library Management System (Local Offline Server)
cd /d "%~dp0"
echo ============================================================
echo   Starting Library Management System (100%% Offline)...
echo   Opening http://127.0.0.1:8000 in your browser...
echo ============================================================
start "" "http://127.0.0.1:8000"
python app.py
pause
