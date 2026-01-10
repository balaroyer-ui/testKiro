// Configuration de l'application KidsWallet
window.KidsWalletConfig = {
    // Activer/désactiver la synchronisation
    syncEnabled: true, // Activé par défaut pour tester
    
    // Configuration de développement
    isDevelopment: location.hostname === 'localhost' || location.hostname === '127.0.0.1' || location.protocol === 'file:',
    
    // Configuration de la synchronisation
    sync: {
        autoSync: true,
        syncInterval: 30000, // 30 secondes
        retryAttempts: 3,
        retryDelay: 5000 // 5 secondes
    },
    
    // Configuration de l'interface
    ui: {
        showSyncStatus: true, // Afficher le statut de sync
        enableNotifications: true,
        darkModeSupport: true
    },
    
    // Configuration des données
    data: {
        autoBackup: true,
        maxBackups: 5,
        compressionEnabled: false
    },
    
    // Messages d'erreur
    messages: {
        syncUnavailable: 'Synchronisation non disponible - fonctionnement en mode local',
        offlineMode: 'Mode hors ligne - les données seront synchronisées à la reconnexion',
        syncError: 'Erreur de synchronisation - vos données sont sauvegardées localement'
    }
};

// Détecter l'environnement et ajuster la configuration
if (window.KidsWalletConfig.isDevelopment) {
    console.log('🔧 Mode développement détecté');
    window.KidsWalletConfig.syncEnabled = true;
    window.KidsWalletConfig.ui.showSyncStatus = true;
} else {
    console.log('🌐 Mode production détecté');
    // En production, garder la sync activée si configurée
    window.KidsWalletConfig.ui.showSyncStatus = true;
}

// Fonction utilitaire pour vérifier si la synchronisation est disponible
window.isSyncAvailable = function() {
    return window.KidsWalletConfig.syncEnabled && 
           typeof SyncService !== 'undefined' && 
           navigator.onLine;
};

// Fonction utilitaire pour afficher les messages de statut
window.showSyncStatus = function(message, type = 'info') {
    if (!window.KidsWalletConfig.ui.enableNotifications) return;
    
    console.log(`[${type.toUpperCase()}] ${message}`);
    
    // Afficher une notification visuelle si l'app est chargée
    if (window.app && typeof window.app.showNotification === 'function') {
        const icons = {
            info: 'ℹ️',
            success: '✅',
            warning: '⚠️',
            error: '❌'
        };
        window.app.showNotification(`${icons[type] || 'ℹ️'} ${message}`);
    }
};

console.log('📋 Configuration KidsWallet chargée:', window.KidsWalletConfig);