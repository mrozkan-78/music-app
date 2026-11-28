@echo off
setlocal EnableDelayedExpansion
title GitHub Guncelle - Music
cd /d "%~dp0"

echo ============================================
echo   Music uygulamasi - GitHub guncelleme
echo ============================================
echo.

git rev-parse --is-inside-work-tree >nul 2>&1
if errorlevel 1 (
  echo [HATA] Bu klasor bir git deposu degil.
  goto :end
)

rem --- Degisiklik var mi? ---
set "CHANGES="
for /f "delims=" %%i in ('git status --porcelain') do set "CHANGES=1"
if not defined CHANGES (
  echo Gonderilecek yeni degisiklik yok.
  goto :push_only
)

echo Degisen dosyalar:
git status --short
echo.

git add -A

rem --- Guvenlik kontrolu: ses/video ve gizli dosyalar asla gitmesin ---
set "BLOCKED="
for /f "delims=" %%f in ('git diff --cached --name-only') do (
  set "F=%%f"
  for %%e in (.mp3 .wav .m4a .aac .flac .ogg .opus .wma .mp4 .mov) do (
    if /i "!F:~-4!"=="%%e" set "BLOCKED=1" & echo [ENGEL] Ses/video dosyasi: %%f
    if /i "!F:~-5!"=="%%e" set "BLOCKED=1" & echo [ENGEL] Ses/video dosyasi: %%f
  )
  echo !F! | findstr /i /r "\.env$ \.env\.local \.env\.development \.env\.production service_role" >nul && (
    set "BLOCKED=1"
    echo [ENGEL] Gizli dosya: %%f
  )
)
if defined BLOCKED (
  git reset -q
  echo.
  echo Gonderim IPTAL edildi. Yukaridaki dosyalari .gitignore'a ekle veya klasorden tasi.
  goto :end
)

echo Guvenlik kontrolu temiz.
echo.
set "MSG="
set /p "MSG=Commit mesaji (bos birakirsan tarih yazilir): "
if not defined MSG set "MSG=Update %date% %time:~0,5%"

git commit -m "!MSG!"
if errorlevel 1 (
  echo [HATA] Commit yapilamadi.
  goto :end
)

:push_only
echo.
echo GitHub'a gonderiliyor...
git push
if errorlevel 1 (
  echo [HATA] Push basarisiz. Internet baglantini veya GitHub girisini kontrol et.
  goto :end
)
echo.
echo Tamam! https://github.com/mrozkan-78/music-app

:end
echo.
pause
