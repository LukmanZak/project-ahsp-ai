# Start both FastAPI backend (:8000) and React Vite frontend (:5173) in separate PowerShell windows.
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "Starting AHSP.ai Backend (FastAPI :8000)..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$Root\backend'; .\.venv\Scripts\uvicorn app.main:app --reload --port 8000"

Write-Host "Starting AHSP.ai Frontend (Vite React :5173)..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$Root\frontend'; npm run dev"

Write-Host "`nReady! Open http://localhost:5173 (API Docs: http://localhost:8000/docs)" -ForegroundColor Yellow
