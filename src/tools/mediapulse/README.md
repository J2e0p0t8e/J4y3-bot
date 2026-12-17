# MediaPulse (intégré au bot J4y3)

Moteur de téléchargement (yt-dlp + ffmpeg + TikWM pour TikTok sans filigrane),
porté depuis `D:\outils\telechargeur-video`. Piloté par le bot via `run.py`.

## Appel

```bash
python3 run.py "<url>" <format>
# format : best | 1080p | 720p | 480p | mp3   (défaut : 720p)
```

Sortie : la **dernière ligne de stdout** est un JSON
`{"ok": true, "chemin_fichier": "...", ...}` ou `{"ok": false, "error": "..."}`.
La progression va sur stderr. Le bot (`src/utils/mediapulse.js`) parse ce JSON.

## Prérequis sur le serveur du bot (une seule fois)

```bash
# Python 3 + pip (ex. Debian/Ubuntu/Termux)
python3 --version

# Dépendances Python
pip install -r requirements.txt       # yt-dlp, requests

# ffmpeg doit être dans le PATH (fusion vidéo+audio, conversion mp3)
#   Debian/Ubuntu : sudo apt install ffmpeg
#   Termux        : pkg install ffmpeg
ffmpeg -version
```

Si Python n'est pas `python3`, définir `PYTHON_BIN` dans le `.env` du bot.
Les fichiers téléchargés transitent par `telechargements/` puis sont **supprimés
après envoi** par le bot.
