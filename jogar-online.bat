@echo off
setlocal
cd /d "%~dp0"

set "PYTHON=python"
%PYTHON% --version >nul 2>&1
if errorlevel 1 (
  set "PYTHON=py"
  %PYTHON% --version >nul 2>&1
  if errorlevel 1 goto :sem_python
)

%PYTHON% -c "import websockets, mini_racer" >nul 2>&1
if errorlevel 1 (
  echo Instalando dependencias necessarias para o modo online...
  %PYTHON% -m pip install -r requirements-online.txt
  if errorlevel 1 goto :erro_dependencias
)

echo Iniciando o servidor online local em ws://127.0.0.1:8765...
start "Mansao Fight - Servidor online" /min %PYTHON% online_server.py
timeout /t 2 /nobreak >nul
echo Iniciando o jogo. Deixe esta janela aberta enquanto joga.
%PYTHON% serve.py --abrir
exit /b %errorlevel%

:sem_python
echo Python nao encontrado. Instale Python 3.11 ou superior e tente novamente.
pause
exit /b 1

:erro_dependencias
echo Nao foi possivel instalar as dependencias do servidor online.
pause
exit /b 1
