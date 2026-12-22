@echo off
setlocal
cd /d "%~dp0"
title HUNTER SYSTEM
where node >nul 2>nul || set "PATH=%USERPROFILE%\tools\node;%PATH%"
where node >nul 2>nul || (
  echo No se encuentra Node.js. Instalalo desde https://nodejs.org y vuelve a intentarlo.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Instalando dependencias, solo la primera vez...
  call npm install || goto error
)
if not exist apps\web\dist\index.html (
  echo Compilando...
  call npm run build || goto error
)
echo.
echo HUNTER SYSTEM en http://localhost:4173
echo Cierra esta ventana para detenerlo.
echo.
call npx vite preview apps/web --port 4173 --strictPort --open || goto error
exit /b 0
:error
echo.
echo Algo ha fallado. Si el puerto 4173 esta ocupado, quiza ya esta iniciado: abre http://localhost:4173
pause
exit /b 1
