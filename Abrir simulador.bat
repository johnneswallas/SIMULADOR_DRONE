@echo off
rem Abre o simulador numa janela própria do Chrome (ou do Edge, se não tiver Chrome).
set "P=%~dp0index.html"
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
  start "" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" --app="file:///%P%" --start-maximized
) else if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
  start "" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" --app="file:///%P%" --start-maximized
) else (
  start "" "%P%"
)
