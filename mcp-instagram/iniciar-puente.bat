@echo off
cd /d "%~dp0\.."
echo Iniciando puente local de Instagram para Atelier Modular...
node mcp-instagram\bridge-server.js
pause
