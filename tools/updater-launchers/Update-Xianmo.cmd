@echo off
where py >nul 2>nul
if errorlevel 1 goto fallback
py -3 "%~dp0xianmo_updater.py" --instance "%~dp0.." --prompt-first --apply %*
goto finish
:fallback
python "%~dp0xianmo_updater.py" --instance "%~dp0.." --prompt-first --apply %*
:finish
set "CODE=%ERRORLEVEL%"
pause
exit /b %CODE%
