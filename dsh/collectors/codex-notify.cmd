@echo off
setlocal enabledelayedexpansion
rem Codex 的 turn 结束回调（Windows 版）。由 Codex 自己调用，不驻留后台。
rem 在 %USERPROFILE%\.codex\config.toml 里这样配（TOML 用单引号免转义）：
rem   notify = ['C:\Users\<你>\.claude-usage\codex-notify.cmd', 'turn-ended']
set "DIR=%~dp0"
set "PY="
where python >nul 2>&1 && set "PY=python"
if not defined PY (where py >nul 2>&1 && set "PY=py -3")
if defined PY (
  %PY% "%DIR%collect_codex.py" >nul 2>&1
  %PY% "%DIR%collect.py" --upload >nul 2>&1
)
rem 原样转发给原来的 notify 目标（若有），路径写在 codex-notify-chain 里
if exist "%DIR%codex-notify-chain" (
  set /p CHAIN=<"%DIR%codex-notify-chain"
  if defined CHAIN if exist "!CHAIN!" "!CHAIN!" %*
)
exit /b 0
