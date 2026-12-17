# -*- coding: utf-8 -*-
"""
Runner JSON du telechargeur MediaPulse, pilote par le bot J4y3 (Node).

Usage :
    python3 run.py "<url>" <format>
    format : best | 1080p | 720p | 480p | mp3   (defaut : 720p)

- La progression part sur STDERR (ignoree par le bot).
- La DERNIERE ligne de STDOUT est un JSON resultat :
    {"ok": true,  "chemin_fichier": "...", "nom_fichier": "...",
     "taille_octets": 123, "titre": "..."}
    {"ok": false, "error": "message"}

Aucun print decoratif : stdout ne porte QUE le JSON (robuste au parsing Node).
"""
import sys
import os
import re
import json

# Retire les codes couleur ANSI que yt-dlp met dans ses messages d'erreur
# (sinon ils polluent le texte renvoye a l'utilisateur WhatsApp).
_ANSI = re.compile(r"\x1b\[[0-9;]*m")


def clean(s):
    return _ANSI.sub("", str(s)).strip()


# Encodage UTF-8 garanti (utile si jamais lance sous Windows).
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))


def emit(obj):
    """Ecrit une ligne JSON sur stdout (le canal de resultat)."""
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def main():
    if len(sys.argv) < 2 or not sys.argv[1].strip():
        emit({"ok": False, "error": "URL manquante."})
        return 1

    url = sys.argv[1].strip()
    fmt = sys.argv[2].strip().lower() if len(sys.argv) > 2 else "720p"

    try:
        import downloader
    except Exception as e:
        emit({
            "ok": False,
            "error": "Dependances Python manquantes (%s). Installe : pip install yt-dlp requests, et ffmpeg." % clean(e),
        })
        return 1

    def progress(d):
        # Progression -> STDERR uniquement (jamais stdout qui porte le JSON).
        statut = d.get("statut")
        if statut == "telechargement":
            sys.stderr.write("[dl] %s%%\n" % d.get("pourcentage", 0))
        elif statut == "traitement":
            sys.stderr.write("[dl] finalisation...\n")
        sys.stderr.flush()

    try:
        res = downloader.telecharger(url, format_choisi=fmt, callback_progression=progress)
        emit({
            "ok": True,
            "chemin_fichier": res.get("chemin_fichier"),
            "nom_fichier": res.get("nom_fichier"),
            "taille_octets": res.get("taille_octets", 0),
            "taille_texte": res.get("taille_texte", ""),
            "titre": res.get("titre", ""),
        })
        return 0
    except Exception as e:
        emit({"ok": False, "error": clean(e)})
        return 1


if __name__ == "__main__":
    sys.exit(main())
