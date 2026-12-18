# -*- coding: utf-8 -*-
"""
Module de téléchargement universel de vidéos et audio.
Moteur hybride :
  1. yt-dlp + FFmpeg pour +1000 plateformes (YouTube, Twitter/X, Instagram, Facebook, Reddit, Vimeo, Twitch...)
  2. Moteur direct haute performance pour TikTok (contourne les challenges anti-bot et télécharge SANS filigrane).
"""

import os
import re
import sys
import shutil
import time
import subprocess
from typing import Callable, Optional, Dict, Any
import requests
import yt_dlp

DOSSIER_TELECHARGEMENTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "telechargements")
os.makedirs(DOSSIER_TELECHARGEMENTS, exist_ok=True)

USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36"

# Binaire ffmpeg : fourni par Node via FFMPEG_PATH (paquet npm ffmpeg-static),
# sinon cherche dans le PATH systeme. Sur Render il n'y a pas de ffmpeg systeme,
# donc Node transmet le chemin du binaire ffmpeg-static. Utilise pour la fusion
# video+audio et l'extraction MP3 (yt-dlp) ainsi que la conversion TikTok.
FFMPEG_BIN = os.environ.get("FFMPEG_PATH") or shutil.which("ffmpeg") or "ffmpeg"


def _cookiefile():
    """
    Retourne un chemin de fichier cookies pour yt-dlp, ou None.
    Sert a contourner le "Sign in to confirm you're not a bot" de YouTube sur
    les IP de datacenter (Render) :
      - YTDLP_COOKIES_FILE : chemin d'un cookies.txt deja present ;
      - YTDLP_COOKIES      : contenu brut d'un cookies.txt (format Netscape),
        pratique en variable d'environnement. Ecrit dans un fichier temporaire.
    """
    p = os.environ.get("YTDLP_COOKIES_FILE")
    if p and os.path.exists(p):
        return p
    raw = os.environ.get("YTDLP_COOKIES")
    if raw and raw.strip():
        import tempfile
        # Autorise un contenu colle sur une seule ligne avec des \n litteraux.
        contenu = raw.replace("\\n", "\n")
        fd, chemin = tempfile.mkstemp(prefix="ytc_", suffix=".txt")
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(contenu)
        return chemin
    return None


def assainir_nom_fichier(nom: str) -> str:
    """Nettoie le titre pour créer un nom de fichier Windows valide."""
    nom_propre = re.sub(r'[\\/*?:"<>|]', "", nom).strip()
    nom_propre = re.sub(r'\s+', ' ', nom_propre)
    return nom_propre[:100] if nom_propre else "video_telechargee"


def formater_duree(secondes: Optional[int]) -> str:
    """Formate une durée en secondes en HH:MM:SS ou MM:SS."""
    if not secondes or secondes <= 0:
        return "00:00"
    heures = int(secondes) // 3600
    minutes = (int(secondes) % 3600) // 60
    secs = int(secondes) % 60
    if heures > 0:
        return f"{heures:02d}:{minutes:02d}:{secs:02d}"
    return f"{minutes:02d}:{secs:02d}"


def formater_taille(octets: Optional[float]) -> str:
    """Formate une taille d'octets en Ko, Mo, Go."""
    if not octets or octets <= 0:
        return "Taille inconnue"
    for unite in ["o", "Ko", "Mo", "Go", "To"]:
        if octets < 1024:
            return f"{octets:.1f} {unite}"
        octets /= 1024
    return f"{octets:.1f} Po"


def detecter_plateforme(url: str, extractor_key: Optional[str] = None) -> Dict[str, str]:
    """Détecte la plateforme de la vidéo pour l'affichage."""
    cle = (extractor_key or "").lower()
    url_basse = url.lower()

    if "tiktok" in cle or "tiktok.com" in url_basse:
        return {"nom": "TikTok", "couleur": "#00f2fe", "icone": "tiktok"}
    if "youtube" in cle or "youtu.be" in url_basse or "youtube.com" in url_basse:
        return {"nom": "YouTube", "couleur": "#ff0000", "icone": "youtube"}
    if "instagram" in cle or "instagram.com" in url_basse:
        return {"nom": "Instagram", "couleur": "#e1306c", "icone": "instagram"}
    if "twitter" in cle or "x.com" in url_basse or "twitter.com" in url_basse:
        return {"nom": "X (Twitter)", "couleur": "#1da1f2", "icone": "twitter"}
    if "facebook" in cle or "fb.watch" in url_basse or "facebook.com" in url_basse:
        return {"nom": "Facebook", "couleur": "#1877f2", "icone": "facebook"}
    if "reddit" in cle or "reddit.com" in url_basse:
        return {"nom": "Reddit", "couleur": "#ff4500", "icone": "reddit"}
    if "vimeo" in cle or "vimeo.com" in url_basse:
        return {"nom": "Vimeo", "couleur": "#1ab7ea", "icone": "vimeo"}
    if "twitch" in cle or "twitch.tv" in url_basse:
        return {"nom": "Twitch", "couleur": "#9146ff", "icone": "twitch"}
    if "pinterest" in cle or "pin.it" in url_basse:
        return {"nom": "Pinterest", "couleur": "#e60023", "icone": "pinterest"}
    if "dailymotion" in cle or "dai.ly" in url_basse:
        return {"nom": "Dailymotion", "couleur": "#0066dc", "icone": "video"}

    return {"nom": extractor_key or "Web Vidéo", "couleur": "#6366f1", "icone": "globe"}


def est_lien_tiktok(url: str) -> bool:
    """Vérifie si l'URL correspond à TikTok."""
    u = url.lower()
    return "tiktok.com" in u or "douyin.com" in u


# ==============================================================================
# MOTEUR TIKTOK DIRECT (Anti-Challenge & Sans Filigrane)
# ==============================================================================

def extraire_tiktok(url: str) -> Dict[str, Any]:
    """Extrait les informations d'une vidéo TikTok via le point d'accès direct."""
    endpoint = "https://www.tikwm.com/api/"
    headers = {"User-Agent": USER_AGENT}

    try:
        resp = requests.post(endpoint, data={"url": url}, headers=headers, timeout=12)
        resp.raise_for_status()
        data = resp.json()
    except Exception as e:
        raise ValueError(f"Impossible de joindre le serveur TikTok : {e}")

    if data.get("code") != 0 or not data.get("data"):
        msg = data.get("msg") or "Vidéo introuvable ou privée."
        raise ValueError(f"Erreur TikTok : {msg}")

    d = data["data"]
    titre = d.get("title") or "Vidéo TikTok"
    duree = d.get("duration") or 0
    miniature = d.get("cover") or ""
    auteur_info = d.get("author") or {}
    auteur = auteur_info.get("nickname") or auteur_info.get("unique_id") or "Créateur TikTok"
    vues = d.get("play_count")

    options_telechargement = [
        {"id": "best", "label": "Vidéo HD (Sans filigrane)", "desc": "Vidéo originale propre sans logo", "badge": "HD MP4"},
        {"id": "wm", "label": "Vidéo avec filigrane", "desc": "Format officiel TikTok", "badge": "MP4"},
        {"id": "mp3", "label": "Audio MP3 (320 kbps)", "desc": "Piste son / musique originale", "badge": "MP3"},
    ]

    return {
        "url": url,
        "titre": titre,
        "duree_secondes": duree,
        "duree_texte": formater_duree(duree),
        "miniature": miniature,
        "auteur": auteur,
        "vues": vues,
        "plateforme": {"nom": "TikTok", "couleur": "#00f2fe", "icone": "tiktok"},
        "options": options_telechargement,
        "_tiktok_data": {
            "id": d.get("id"),
            "play": d.get("play"),
            "wmplay": d.get("wmplay"),
            "music": d.get("music"),
        }
    }


def telecharger_tiktok(
    url: str,
    format_choisi: str = "best",
    dossier_destination: Optional[str] = None,
    callback_progression: Optional[Callable[[Dict[str, Any]], None]] = None,
) -> Dict[str, Any]:
    """Télécharge une vidéo TikTok directement sans filigrane."""
    dossier = dossier_destination or DOSSIER_TELECHARGEMENTS
    os.makedirs(dossier, exist_ok=True)

    infos = extraire_tiktok(url)
    tt = infos["_tiktok_data"]
    titre = infos["titre"]
    video_id = tt.get("id") or str(int(time.time()))

    if format_choisi == "wm":
        flux_url = tt.get("wmplay") or tt.get("play")
        extension = "mp4"
    elif format_choisi == "mp3":
        flux_url = tt.get("music") or tt.get("play")
        extension = "mp3"
    else:  # "best", "1080p", "720p" etc.
        flux_url = tt.get("play") or tt.get("wmplay")
        extension = "mp4"

    if not flux_url:
        raise ValueError("Lien de flux vidéo introuvable pour ce format.")

    nom_propre = assainir_nom_fichier(titre)
    fichier_final = os.path.join(dossier, f"{nom_propre} [{video_id}].{extension}")
    fichier_temp = os.path.join(dossier, f"temp_{video_id}.bin")

    headers = {"User-Agent": USER_AGENT}
    t0 = time.time()
    dernier_temps_callback = 0

    with requests.get(flux_url, stream=True, headers=headers, timeout=20) as resp:
        resp.raise_for_status()
        taille_totale = int(resp.headers.get("content-length") or 0)
        telecharge = 0

        with open(fichier_temp, "wb") as f:
            for chunk in resp.iter_content(chunk_size=65536):
                if not chunk:
                    continue
                f.write(chunk)
                telecharge += len(chunk)

                maintenant = time.time()
                if callback_progression and (maintenant - dernier_temps_callback > 0.3):
                    dernier_temps_callback = maintenant
                    ecoule = maintenant - t0
                    vitesse = (telecharge / ecoule) if ecoule > 0 else 0
                    pct = (telecharge / taille_totale * 100) if taille_totale > 0 else 0
                    restant = ((taille_totale - telecharge) / vitesse) if (vitesse > 0 and taille_totale > 0) else 0

                    callback_progression({
                        "statut": "telechargement",
                        "pourcentage": round(pct, 1),
                        "total_texte": formater_taille(taille_totale),
                        "telecharge_texte": formater_taille(telecharge),
                        "vitesse_texte": f"{formater_taille(vitesse)}/s",
                        "eta_texte": f"{int(restant)} s" if restant > 0 else "--",
                        "nom_fichier": os.path.basename(fichier_final),
                    })

    if format_choisi == "mp3":
        if callback_progression:
            callback_progression({
                "statut": "traitement",
                "pourcentage": 100.0,
                "nom_fichier": os.path.basename(fichier_final),
                "message": "Conversion en MP3 haute fidélité (320 kbps)...",
            })
        cmd = [
            FFMPEG_BIN, "-y", "-i", fichier_temp,
            "-vn", "-acodec", "libmp3lame", "-b:a", "320k",
            fichier_final
        ]
        try:
            subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
            if os.path.exists(fichier_temp):
                os.remove(fichier_temp)
        except Exception:
            if os.path.exists(fichier_final):
                os.remove(fichier_final)
            shutil.move(fichier_temp, fichier_final)
    else:
        if os.path.exists(fichier_final):
            os.remove(fichier_final)
        shutil.move(fichier_temp, fichier_final)

    taille_reelle = os.path.getsize(fichier_final) if os.path.exists(fichier_final) else 0

    resultat = {
        "statut": "termine",
        "pourcentage": 100.0,
        "titre": titre,
        "chemin_fichier": fichier_final,
        "nom_fichier": os.path.basename(fichier_final),
        "taille_texte": formater_taille(taille_reelle),
        "taille_octets": taille_reelle,
        "dossier": dossier,
    }

    if callback_progression:
        callback_progression(resultat)

    return resultat


# ==============================================================================
# GESTIONNAIRE UNIVERSEL (Orchestration yt-dlp + Fallbacks)
# ==============================================================================

def obtenir_infos(url: str) -> Dict[str, Any]:
    """
    Extrait les métadonnées de n'importe quelle vidéo.
    Utilise automatiquement le meilleur extracteur selon la plateforme.
    """
    url = url.strip()

    if est_lien_tiktok(url):
        try:
            return extraire_tiktok(url)
        except Exception:
            pass

    options = {
        "quiet": True,
        "no_warnings": True,
        "skip_download": True,
        "extract_flat": False,
        "socket_timeout": 15,
        "user_agent": USER_AGENT,
    }

    try:
        with yt_dlp.YoutubeDL(options) as ydl:
            info = ydl.extract_info(url, download=False)
    except Exception as e:
        if est_lien_tiktok(url):
            return extraire_tiktok(url)
        raise ValueError(f"Impossible d'analyser la vidéo : {e}")

    if not info:
        raise ValueError("Impossible de récupérer les informations de ce lien.")

    if "entries" in info and info["entries"]:
        entries = list(info["entries"])
        if entries:
            info = entries[0]

    titre = info.get("title") or "Vidéo sans titre"
    duree = info.get("duration")
    miniature = info.get("thumbnail") or ""
    auteur = info.get("uploader") or info.get("channel") or info.get("creator") or ""
    vues = info.get("view_count")
    plateforme = detecter_plateforme(url, info.get("extractor_key"))

    formats_bruts = info.get("formats") or []
    max_height = 0
    for f in formats_bruts:
        h = f.get("height")
        vcodec = f.get("vcodec", "none")
        if vcodec != "none" and h and h > max_height:
            max_height = h

    options_telechargement = []
    label_max = f"Meilleure qualité ({max_height}p)" if max_height else "Meilleure qualité disponible"
    options_telechargement.append({"id": "best", "label": label_max, "desc": "Vidéo + Audio au maximum possible", "badge": "HD / 4K"})

    if max_height >= 1080:
        options_telechargement.append({"id": "1080p", "label": "Full HD 1080p", "desc": "Parfait pour PC & TV", "badge": "1080p"})
    if max_height >= 720:
        options_telechargement.append({"id": "720p", "label": "HD 720p", "desc": "Téléchargement plus rapide", "badge": "720p"})
    if max_height >= 480 and max_height < 720:
        options_telechargement.append({"id": "480p", "label": "SD 480p", "desc": "Qualité standard légère", "badge": "480p"})

    options_telechargement.append({"id": "mp3", "label": "Audio MP3 (320 kbps)", "desc": "Extraction de la piste son uniquement", "badge": "MP3"})

    return {
        "url": url,
        "titre": titre,
        "duree_secondes": duree,
        "duree_texte": formater_duree(duree),
        "miniature": miniature,
        "auteur": auteur,
        "vues": vues,
        "plateforme": plateforme,
        "hauteur_max": max_height,
        "options": options_telechargement,
    }


def telecharger(
    url: str,
    format_choisi: str = "best",
    dossier_destination: Optional[str] = None,
    callback_progression: Optional[Callable[[Dict[str, Any]], None]] = None,
) -> Dict[str, Any]:
    """
    Télécharge la vidéo ou l'audio avec le meilleur moteur disponible.
    """
    dossier = dossier_destination or DOSSIER_TELECHARGEMENTS
    os.makedirs(dossier, exist_ok=True)
    url = url.strip()

    if est_lien_tiktok(url):
        try:
            return telecharger_tiktok(url, format_choisi=format_choisi, dossier_destination=dossier, callback_progression=callback_progression)
        except Exception:
            pass

    def hook_progression(d):
        statut = d.get("status")
        if statut == "downloading":
            total = d.get("total_bytes") or d.get("total_bytes_estimate") or 0
            telecharge = d.get("downloaded_bytes") or 0
            vitesse = d.get("speed") or 0
            eta = d.get("eta") or 0

            pourcentage = (telecharge / total * 100) if total > 0 else 0
            nom_fichier = os.path.basename(d.get("filename", ""))

            donnees = {
                "statut": "telechargement",
                "pourcentage": round(pourcentage, 1),
                "total_texte": formater_taille(taille_totale if 'taille_totale' in locals() else total),
                "telecharge_texte": formater_taille(telecharge),
                "vitesse_texte": f"{formater_taille(vitesse)}/s" if vitesse else "--",
                "eta_texte": f"{eta} s" if eta else "--",
                "nom_fichier": nom_fichier,
            }
            if callback_progression:
                callback_progression(donnees)

        elif statut == "finished":
            nom = os.path.basename(d.get("filename", ""))
            if callback_progression:
                callback_progression({
                    "statut": "traitement",
                    "pourcentage": 100.0,
                    "nom_fichier": nom,
                    "message": "Finalisation du fichier (conversion / fusion audio-vidéo)...",
                })

    model_nom = os.path.join(dossier, "%(title).180B [%(id)s].%(ext)s")

    # --- ACCELERATION ---
    # Nombre de fragments telecharges en parallele (gros gain sur YouTube/DASH/HLS).
    try:
        concurrence = int(os.environ.get("DL_CONCURRENCY", "8") or 8)
    except ValueError:
        concurrence = 8

    opts: Dict[str, Any] = {
        "outtmpl": model_nom,
        "progress_hooks": [hook_progression],
        "windowsfilenames": True,
        "noplaylist": True,
        "quiet": True,
        "no_warnings": True,
        # Coupe la barre de progression native de yt-dlp (qui sort sur stdout et
        # polluerait le JSON) : run.py fournit deja sa propre progression (stderr).
        "noprogress": True,
        "retries": 10,
        "fragment_retries": 10,
        "user_agent": USER_AGENT,
        "concurrent_fragment_downloads": concurrence,
        # Prefere les pistes deja en MP4/M4A -> simple remux, PAS de re-encodage
        # (evite la lenteur du VP9/Opus de YouTube refondu en MP4).
        "format_sort": ["ext:mp4:m4a"],
    }

    # aria2c en telechargeur externe s'il est installe : multi-connexions, bien
    # plus rapide meme sur un fichier unique. Sinon, moteur interne de yt-dlp.
    if shutil.which("aria2c"):
        opts["external_downloader"] = "aria2c"
        opts["external_downloader_args"] = [
            "-x", "16", "-s", "16", "-k", "1M", "--summary-interval=0",
        ]

    # ffmpeg explicite (Render n'a pas de ffmpeg systeme -> binaire ffmpeg-static).
    if FFMPEG_BIN and FFMPEG_BIN != "ffmpeg":
        opts["ffmpeg_location"] = FFMPEG_BIN

    # Cookies YouTube (contourne "Sign in to confirm you're not a bot" sur les
    # IP datacenter type Render). Fournis via YTDLP_COOKIES / YTDLP_COOKIES_FILE.
    cookie_path = _cookiefile()
    if cookie_path:
        opts["cookiefile"] = cookie_path

    # Choix du/des clients YouTube (optionnel). Certains clients passent mieux
    # sur serveur. Ex: YTDLP_PLAYER_CLIENT="default,web_safari,android".
    player_client = os.environ.get("YTDLP_PLAYER_CLIENT", "").strip()
    if player_client:
        clients = [c.strip() for c in player_client.split(",") if c.strip()]
        if clients:
            opts["extractor_args"] = {"youtube": {"player_client": clients}}

    if format_choisi == "mp3":
        opts["format"] = "bestaudio/best"
        opts["postprocessors"] = [
            {
                "key": "FFmpegExtractAudio",
                "preferredcodec": "mp3",
                "preferredquality": "320",
            },
            {"key": "FFmpegMetadata"},
        ]
    elif format_choisi == "1080p":
        opts["format"] = "bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=1080]+bestaudio/best[height<=1080]/best"
        opts["merge_output_format"] = "mp4"
    elif format_choisi == "720p":
        opts["format"] = "bestvideo[height<=720][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=720]+bestaudio/best[height<=720]/best"
        opts["merge_output_format"] = "mp4"
    elif format_choisi == "480p":
        opts["format"] = "bestvideo[height<=480][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=480]+bestaudio/best[height<=480]/best"
        opts["merge_output_format"] = "mp4"
    elif format_choisi == "4k":
        opts["format"] = "bestvideo[height<=2160][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=2160]+bestaudio/best[height<=2160]/best"
        opts["merge_output_format"] = "mp4"
    else:  # "best"
        opts["format"] = "bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best"
        opts["merge_output_format"] = "mp4"

    try:
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=True)
            nom_reel = ydl.prepare_filename(info)

            if format_choisi == "mp3":
                base, _ = os.path.splitext(nom_reel)
                nom_reel = base + ".mp3"

            taille = os.path.getsize(nom_reel) if os.path.exists(nom_reel) else 0

            resultat = {
                "statut": "termine",
                "pourcentage": 100.0,
                "titre": info.get("title", "Vidéo téléchargée"),
                "chemin_fichier": nom_reel,
                "nom_fichier": os.path.basename(nom_reel),
                "taille_texte": formater_taille(taille),
                "taille_octets": taille,
                "dossier": dossier,
            }

            if callback_progression:
                callback_progression(resultat)

            return resultat

    except Exception as err:
        if est_lien_tiktok(url):
            return telecharger_tiktok(url, format_choisi=format_choisi, dossier_destination=dossier, callback_progression=callback_progression)
        raise err
