# Polymarket Auto Redeemer UI

Basit arayüz ile otomatik Polymarket redemption. Her N dakikada bir redeem edilebilir pozisyonları kontrol eder; varsa redeem isteği gönderir.

## Kurulum

1. Bağımlılıklar: `npm install`
2. Derleme: `npm run build`
3. `config.sample.json` dosyasını `config.json` olarak kopyalayın ve doldurun:
   - `privateKey`: EOA private key (0x...)
   - `proxyWallet`: Polymarket proxy wallet adresi
   - `apiKey`, `apiSecret`, `apiPassphrase`: Builder API bilgileri (polymarket.com/settings → Builder)
   - `rpcUrl`: Polygon RPC (örn. https://rpc.ankr.com/polygon)
   - `checkIntervalMinutes`: Otomatik kontrol aralığı (1–60 dakika)

## Çalıştırma

```bash
npm start
```

Tarayıcıda http://127.0.0.1:3000 adresini açın.

## Özellikler

- **Durum**: Cüzdan, otomatik redeem durumu, son/sonraki kontrol zamanı
- **Ayarlar**: Kontrol aralığı (dakika), Kaydet
- **İşlemler**: Redeem Now, Pozisyonları Kontrol Et, Otomatik Başlat/Durdur
- **Pozisyonlar**: Redeem edilebilir pozisyon listesi
- **İşlem geçmişi**: Son işlemler
