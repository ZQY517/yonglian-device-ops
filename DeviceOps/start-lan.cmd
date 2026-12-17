@echo off
cd /d "%~dp0"
set PYTHONUTF8=1
python -B run.py --open --lan
if errorlevel 1 pause
