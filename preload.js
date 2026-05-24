const { contextBridge, ipcRenderer } = require('electron');

// Ana dünyaya (main world) IPC gönderme yeteneği kazandır
contextBridge.exposeInMainWorld('electronAPI', {
    sendNotification: (data) => ipcRenderer.send('notification-received', data),
    updateUnreadCount: (count, mailInfo) => ipcRenderer.send('update-unread-count', { count, mailInfo })
});

const injectOverrides = () => {
    try {
        if (document.getElementById('yaani-overrides')) return;
        const script = document.createElement('script');
        script.id = 'yaani-overrides';
        script.textContent = `
            (function() {
                const OldNotification = window.Notification;
                if (OldNotification) {
                    window.Notification = function(title, options) {
                        if (window.electronAPI) window.electronAPI.sendNotification({ title, body: options ? options.body : '' });
                        return new OldNotification(title, options);
                    };
                    window.Notification.requestPermission = (cb) => { if (cb) cb('granted'); return Promise.resolve('granted'); };
                    Object.defineProperty(window.Notification, 'permission', { get: () => 'granted' });
                }

                if (window.ServiceWorkerRegistration) {
                    const oldShow = ServiceWorkerRegistration.prototype.showNotification;
                    ServiceWorkerRegistration.prototype.showNotification = function(title, options) {
                        if (window.electronAPI) window.electronAPI.sendNotification({ title, body: options ? options.body : '' });
                        return oldShow.apply(this, arguments);
                    };
                }

                if (navigator.permissions && navigator.permissions.query) {
                    const oldQuery = navigator.permissions.query;
                    navigator.permissions.query = function(params) {
                        if (params && params.name === 'notifications') return Promise.resolve({ state: 'granted', onchange: null });
                        return oldQuery.apply(this, arguments);
                    };
                }
            })();
        `;
        (document.head || document.documentElement).appendChild(script);
    } catch (e) {}
};

window.addEventListener('DOMContentLoaded', () => {
    injectOverrides();
    let lastUnreadCount = 0;
    let updateTimeout = null;

    const getLatestMailInfo = () => {
        try {
            const mailItem = document.querySelector('.mail-list-item, .mail-item, [class*="mail-row"], .v-list-item, .item-mail');
            if (mailItem) {
                const sender = mailItem.querySelector('.from, .sender, [class*="sender"], [class*="from"], .name')?.textContent?.trim() || 'Yeni E-posta';
                const subject = mailItem.querySelector('.subject, [class*="subject"], .title')?.textContent?.trim() || 'Konu yok';
                const snippet = mailItem.querySelector('.snippet, .preview, [class*="snippet"], [class*="preview"], .text')?.textContent?.trim() || '';
                
                return { sender, subject, snippet };
            }
        } catch (e) {
            // Sessizce yut veya sadece geliştirme aşamasında logla
        }
        return null;
    };

    const updateUnreadCount = () => {
        const title = document.title;
        let unreadCount = 0;
        let matches = title.match(/\(\d+\)/g);
        if (matches) {
            unreadCount = Math.max(...matches.map(m => parseInt(m.replace(/\D/g, ''))));
        }

        if (unreadCount === 0) {
            const potentialElements = document.querySelectorAll('.unread-count, .badge, .counter, [class*="unread"], [class*="count"]');
            potentialElements.forEach(el => {
                const text = el.textContent.trim();
                if (/^\d+$/.test(text)) {
                    const count = parseInt(text);
                    if (count > unreadCount) unreadCount = count;
                }
            });
        }

        if (unreadCount !== lastUnreadCount) {
            if (unreadCount > lastUnreadCount) {
                // Bilgileri çekmek için kısa bir gecikme (DOM güncellenmesi için)
                setTimeout(() => {
                    const mailInfo = getLatestMailInfo();
                    ipcRenderer.send('update-unread-count', { count: unreadCount, mailInfo });
                }, 500);
            } else {
                ipcRenderer.send('update-unread-count', { count: unreadCount, mailInfo: null });
            }
            lastUnreadCount = unreadCount;
        }
    };

    // IPC dinleyicileri
    ipcRenderer.on('open-latest-mail', () => {
        const mailItem = document.querySelector('.mail-list-item, .mail-item, [class*="mail-row"], .v-list-item, .item-mail');
        if (mailItem) {
            const clickTarget = mailItem.querySelector('.mail-link, a, .subject') || mailItem;
            clickTarget.click();
        }
    });

    // MutationObserver ile verimli takip
    const observer = new MutationObserver(() => {
        if (updateTimeout) clearTimeout(updateTimeout);
        updateTimeout = setTimeout(updateUnreadCount, 500); // Debounce
    });
    
    observer.observe(document.documentElement, { 
        subtree: true, 
        childList: true, 
        characterData: true,
        attributes: true,
        attributeFilter: ['title']
    });

    // İlk çalışma
    updateUnreadCount();
});

ipcRenderer.on('refresh-mail', () => {
    window.location.reload();
});
