#!/bin/bash
set -e

KEY_PATH="/home/ahiffon/Images/Jaye_key.pem"
VPS_HOST="azureuser@20.210.105.65"
TARGET_DIR="~/th3-bot-hacker/"

echo "🚀 Synchronisation du bot vers le VPS ($VPS_HOST)..."

rsync -avz -e "ssh -i $KEY_PATH -o StrictHostKeyChecking=accept-new" \
  --exclude "node_modules" \
  --exclude "auth_info_baileys/*" \
  --exclude "exemplebot" \
  --exclude "sync_to_vps.sh" \
  ./ "$VPS_HOST:$TARGET_DIR"

echo "✅ Transfert terminé avec succès !"
