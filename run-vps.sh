#!/bin/bash
# VPS'ta çalıştırma: önce config.json'u sunucuya kopyalayın, sonra:
# chmod +x run-vps.sh && ./run-vps.sh

CONFIG_PATH="$(dirname "$0")/config.json"
if [ ! -f "$CONFIG_PATH" ]; then
  echo "Hata: config.json bulunamadı. Bu dosyayı proje klasörüne koyun: $CONFIG_PATH"
  exit 1
fi

docker run -d \
  --name polymarket-redeemer \
  --restart unless-stopped \
  -p 3000:3000 \
  -v "$(realpath "$CONFIG_PATH"):/app/config.json:ro" \
  -e AUTO_START=true \
  polymarket-redeemer:latest

echo "Container başlatıldı. Log: docker logs -f polymarket-redeemer"
