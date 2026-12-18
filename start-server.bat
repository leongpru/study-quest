@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 學識精靈地下城 - 本機伺服器
echo ============================================
echo   學識精靈地下城
echo   請在瀏覽器開啟： http://localhost:8080
echo   關閉這個視窗即可停止伺服器
echo ============================================
where python >nul 2>nul
if %errorlevel%==0 (
  start "" http://localhost:8080
  python -m http.server 8080
  goto :eof
)
where py >nul 2>nul
if %errorlevel%==0 (
  start "" http://localhost:8080
  py -m http.server 8080
  goto :eof
)
echo 找不到 Python，請先安裝 Python，或直接用瀏覽器雙擊 index.html 遊玩。
pause
