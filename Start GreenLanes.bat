@echo off
title GreenLanes - leave this window open while you use the app
cd /d "%~dp0"
echo Starting GreenLanes... the app will open in your browser in a few seconds.
echo Leave this window open while you use it. Close it when you are finished.
start "" cmd /c "timeout /t 8 /nobreak >nul & start http://localhost:8080"
npx.cmd --yes http-server web -p 8080 -c-1
pause
