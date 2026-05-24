const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, Notification } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow;
let tray;
let isQuitting = false;
let notificationsEnabled = true;
const DEBUG = false;

const isHidden = process.argv.includes('--hidden');
const autostartPath = path.join(app.getPath('home'), '.config/autostart/yaani-mail.desktop');

app.name = "Yaani Mail";

const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
    app.quit();
} else {
    app.on('second-instance', () => {
        if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.show();
            mainWindow.focus();
        }
    });

    function setAppMenu() {
        const template = [
            {
                label: 'Görünüm',
                submenu: [
                    { label: 'Yeniden Yükle', role: 'reload' },
                    { label: 'Tam Ekran', role: 'togglefullscreen' },
                    { type: 'separator' },
                    { label: 'Yakınlaştır', role: 'zoomIn' },
                    { label: 'Uzaklaştır', role: 'zoomOut' },
                    { label: 'Sıfırla', role: 'resetZoom' }
                ]
            }
        ];

        const menu = Menu.buildFromTemplate(template);
        Menu.setApplicationMenu(menu);
    }

    function isAutostartEnabled() {
        return fs.existsSync(autostartPath);
    }

    function toggleAutostart() {
        if (isAutostartEnabled()) {
            try { fs.unlinkSync(autostartPath); } catch (e) { console.error(e); }
        } else {
            const desktopFileContent = `[Desktop Entry]
Name=Yaani Mail
Comment=Zorin OS Entegre Yaani Mail Uygulaması
Exec=${path.join(__dirname, 'run.sh')} --hidden
Icon=${path.join(__dirname, 'assets/icon.png')}
Terminal=false
Type=Application
Categories=Network;Email;
StartupNotify=true
`;
            try {
                if (!fs.existsSync(path.dirname(autostartPath))) {
                    fs.mkdirSync(path.dirname(autostartPath), { recursive: true });
                }
                fs.writeFileSync(autostartPath, desktopFileContent);
            } catch (e) {
                console.error(e);
            }
        }
        updateTrayMenu();
    }

    let trayMenu;
    function updateTrayMenu() {
        if (!tray) return;
        trayMenu = Menu.buildFromTemplate([
            { label: 'Yaani Mail v1.0.0', enabled: false },
            { type: 'separator' },
            { label: 'Göster', click: () => {
                mainWindow.show();
                mainWindow.focus();
            }},
            { label: 'Kutuyu Kontrol Et', click: () => {
                mainWindow.show();
                mainWindow.webContents.send('refresh-mail');
            }},
            { 
                label: 'Bildirimleri ' + (notificationsEnabled ? 'Kapat' : 'Aç'), 
                click: () => {
                    notificationsEnabled = !notificationsEnabled;
                    updateTrayMenu();
                }
            },
            { type: 'separator' },
            { 
                label: 'Sistem Başlangıcında Çalıştır', 
                type: 'checkbox', 
                checked: isAutostartEnabled(),
                click: () => toggleAutostart()
            },
            { type: 'separator' },
            { label: 'Çıkış', click: () => {
                isQuitting = true;
                app.quit();
            }}
        ]);
        
        tray.setContextMenu(trayMenu);
    }

    function createTray() {
        const iconPath = path.join(__dirname, 'assets/icon.png');
        const icon = nativeImage.createFromPath(iconPath);
        tray = new Tray(icon.resize({ width: 24, height: 24 }));
        
        updateTrayMenu();
        tray.setToolTip('Yaani Mail');
        
        // Sol tık: Göster/Gizle (Toggle)
        const toggleWindow = () => {
            if (mainWindow.isVisible() && !mainWindow.isMinimized() && mainWindow.isFocused()) {
                mainWindow.hide();
            } else {
                mainWindow.show();
                mainWindow.focus();
            }
        };

        tray.on('click', toggleWindow);
    }

    function createWindow() {
        mainWindow = new BrowserWindow({
            width: 1280,
            height: 800,
            show: !isHidden,
            title: "Yaani Mail",
            icon: path.join(__dirname, 'assets/icon.png'),
            webPreferences: {
                nodeIntegration: false,
                contextIsolation: true,
                nodeIntegrationInSubFrames: true,
                preload: path.join(__dirname, 'preload.js')
            }
        });

        mainWindow.loadURL('https://www.yaanimail.com');

        // Geliştirici araçlarını aç (Hata ayıklama için)
        // mainWindow.webContents.openDevTools();

        mainWindow.on('close', (event) => {
            if (!isQuitting) {
                event.preventDefault();
                mainWindow.hide();
            }
            return false;
        });

        mainWindow.webContents.on('console-message', (event, level, message, line, sourceId) => {
            console.log(`[Browser Console] ${message}`);
        });

        mainWindow.webContents.session.setPermissionRequestHandler((webContents, permission, callback) => {
            if (permission === 'notifications') {
                callback(true);
            } else {
                callback(false);
            }
        });
    }

    app.whenReady().then(() => {
        // Linux bildirimleri için App ID ayarla
        if (process.platform === 'linux') {
            app.setAppUserModelId("Yaani Mail");
        }
        
        createWindow();
        createTray();
        setAppMenu();

        app.on('activate', () => {
            if (BrowserWindow.getAllWindows().length === 0) createWindow();
        });
    });

    app.on('window-all-closed', () => {
        if (process.platform !== 'darwin') {
            // Arka planda çalışmaya devam etmesi için burada çıkış yapmıyoruz
        }
    });

    // IPC Mesajları
    let lastUnreadCount = -1; // İlk kontrolde bildirim gelmemesi için -1 ile başla
    ipcMain.on('update-unread-count', (event, data) => {
        const { count, mailInfo } = data;
        console.log(`Okunmamış mesaj sayısı güncellendi: ${count}`);
        
        if (tray) {
            const label = count > 0 ? `Yaani Mail (${count})` : 'Yaani Mail';
            tray.setToolTip(label);
        }
        
        // İlk açılışta bildirim gönderme, sadece lastUnreadCount'u güncelle
        if (lastUnreadCount === -1) {
            lastUnreadCount = count;
            return;
        }

        if (notificationsEnabled && count > lastUnreadCount) {
            let notificationTitle = 'Yaani Mail';
            let notificationBody = 'Yeni bir e-posta aldınız.';

            if (mailInfo && mailInfo.sender !== 'Yeni E-posta') {
                notificationTitle = mailInfo.sender;
                notificationBody = mailInfo.subject;
                if (mailInfo.snippet) {
                    notificationBody += `\n${mailInfo.snippet}`;
                }
            }

            const notification = new Notification({
                title: notificationTitle,
                body: notificationBody,
                icon: path.join(__dirname, 'assets/icon.png')
            });

            notification.on('click', () => {
                if (mainWindow) {
                    mainWindow.show();
                    mainWindow.focus();
                    // Renderer sürecine maili açması için komut gönder
                    mainWindow.webContents.send('open-latest-mail');
                }
            });

            notification.show();
        }
        lastUnreadCount = count;
    });

    ipcMain.on('notification-received', (event, data) => {
        console.log('Bildirim alındı:', data);
        const notification = new Notification({ 
            title: data.title || 'Yaani Mail', 
            body: data.body || 'Yeni bir e-posta aldınız.',
            icon: path.join(__dirname, 'assets/icon.png')
        });

        notification.on('click', () => {
            if (mainWindow) {
                mainWindow.show();
                mainWindow.focus();
            }
        });

        notification.show();
    });
}
