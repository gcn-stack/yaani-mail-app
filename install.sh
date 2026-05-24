#!/bin/bash

# Yaani Mail - Otomatik Kurulum Betiği
# GCN Stack tarafından hazırlanmıştır.

APP_NAME="yaani-mail"
APP_DIR="$HOME/.local/share/$APP_NAME"
DESKTOP_FILE="$HOME/.local/share/applications/com.github.gcn.yaani-mail.desktop"
ICON_URL="https://raw.githubusercontent.com/gcn-stack/yaani-mail-app/main/assets/icon.png"

echo "🚀 Yaani Mail kurulumu başlıyor..."

# 1. Gerekli paketleri kontrol et
echo "📦 Bağımlılıklar kontrol ediliyor..."
for pkg in git nodejs npm; do
    if ! command -v $pkg &> /dev/null; then
        echo "❌ Hata: $pkg yüklü değil. Lütfen 'sudo apt install $pkg' komutu ile yükleyin."
        exit 1
    fi
done

# 2. Eski kurulumu temizle
if [ -d "$APP_DIR" ]; then
    echo "🧹 Eski dosyalar temizleniyor..."
    rm -rf "$APP_DIR"
fi

# 3. Dosyaları indir
echo "📥 Dosyalar indiriliyor..."
git clone https://github.com/gcn-stack/yaani-mail-app.git "$APP_DIR"

# 4. Bağımlılıkları kur
echo "🏗️ Uygulama hazırlanıyor (bu biraz zaman alabilir)..."
cd "$APP_DIR"
npm install --production --silent

# 5. İkonu indir
mkdir -p "$HOME/.local/share/icons"
wget -qO "$HOME/.local/share/icons/yaani-mail.png" "$ICON_URL"

# 6. Masaüstü kısayolunu oluştur
echo "🎫 Sistem entegrasyonu yapılıyor..."
cat <<EOF > "$DESKTOP_FILE"
[Desktop Entry]
Name=Yaani Mail
Comment=Zorin OS Entegre Yaani Mail Uygulaması
Exec=$APP_DIR/run.sh
Icon=$HOME/.local/share/icons/yaani-mail.png
Terminal=false
Type=Application
Categories=Network;Email;
StartupNotify=true
EOF

chmod +x "$DESKTOP_FILE"
chmod +x "$APP_DIR/run.sh"

echo "✅ Kurulum başarıyla tamamlandı!"
echo "🎉 Artık uygulama menüsünden 'Yaani Mail'i başlatabilirsin."
