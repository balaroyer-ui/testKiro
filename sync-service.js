// Service de synchronisation des données KidsWallet
class SyncService {
    constructor() {
        this.isOnline = navigator.onLine;
        this.syncEnabled = false;
        this.useFirebase = false; // Nouveau: indique si Firebase est utilisé
        this.familyId = localStorage.getItem('familyId') || null;
        this.lastSyncTime = localStorage.getItem('lastSyncTime') || null;
        this.pendingChanges = JSON.parse(localStorage.getItem('pendingChanges')) || [];
        this.syncInProgress = false;
        
        this.initializeSync();
        this.bindEvents();
    }

    async initializeSync() {
        try {
            console.log('🔄 Initialisation du service de synchronisation...');
            
            // Vérifier si Firebase est disponible
            if (window.firebaseDb) {
                console.log('🔥 Firebase Firestore détecté');
                this.useFirebase = true;
            } else {
                console.log('📱 Mode simulation (Firebase non disponible)');
                this.useFirebase = false;
            }
            
            // Vérifier si l'utilisateur a un familyId
            if (!this.familyId) {
                this.familyId = this.generateFamilyId();
                localStorage.setItem('familyId', this.familyId);
                console.log('👨‍👩‍👧‍👦 Nouvel ID famille généré:', this.familyId);
            }
            
            this.syncEnabled = true;
            console.log('✅ Service de synchronisation initialisé');
            
            // Synchronisation initiale
            if (this.isOnline) {
                await this.performSync();
            }
            
        } catch (error) {
            console.error('❌ Erreur lors de l\'initialisation de la sync:', error);
            this.syncEnabled = false;
        }
    }

    bindEvents() {
        // Écouter les changements de connexion
        window.addEventListener('online', () => {
            console.log('🌐 Connexion rétablie');
            this.isOnline = true;
            if (this.syncEnabled) {
                this.performSync();
            }
        });

        window.addEventListener('offline', () => {
            console.log('📴 Connexion perdue - mode hors ligne');
            this.isOnline = false;
        });

        // Synchronisation périodique (toutes les 30 secondes si en ligne)
        setInterval(() => {
            if (this.isOnline && this.syncEnabled && !this.syncInProgress) {
                this.performSync();
            }
        }, 30000);

        // Synchronisation avant fermeture de l'onglet
        window.addEventListener('beforeunload', () => {
            if (this.pendingChanges.length > 0) {
                this.savePendingChanges();
            }
        });
    }

    generateFamilyId() {
        return 'family_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 9);
    }

    // Ajouter une modification en attente
    addPendingChange(type, data) {
        const change = {
            id: Date.now().toString() + '_' + Math.random().toString(36).substr(2, 9),
            type: type, // 'wallet_create', 'wallet_update', 'transaction_add', 'task_complete', etc.
            data: data,
            timestamp: new Date().toISOString(),
            deviceId: this.getDeviceId()
        };

        this.pendingChanges.push(change);
        this.savePendingChanges();
        
        console.log('📝 Modification ajoutée en attente:', type, change.id);

        // Essayer de synchroniser immédiatement si en ligne
        if (this.isOnline && this.syncEnabled) {
            setTimeout(() => this.performSync(), 1000);
        }
    }

    getDeviceId() {
        let deviceId = localStorage.getItem('deviceId');
        if (!deviceId) {
            deviceId = 'device_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 9);
            localStorage.setItem('deviceId', deviceId);
        }
        return deviceId;
    }

    savePendingChanges() {
        localStorage.setItem('pendingChanges', JSON.stringify(this.pendingChanges));
    }

    async performSync() {
        if (this.syncInProgress || !this.isOnline || !this.syncEnabled) {
            return;
        }

        this.syncInProgress = true;
        console.log('🔄 Début de la synchronisation...');

        try {
            // 1. Récupérer les données du serveur
            const serverData = await this.fetchServerData();
            
            // 2. Fusionner avec les données locales
            const mergedData = await this.mergeData(serverData);
            
            // 3. Envoyer les modifications en attente
            await this.pushPendingChanges();
            
            // 4. Sauvegarder les données fusionnées localement
            this.saveLocalData(mergedData);
            
            // 5. Mettre à jour le timestamp de dernière sync
            this.lastSyncTime = new Date().toISOString();
            localStorage.setItem('lastSyncTime', this.lastSyncTime);
            
            console.log('✅ Synchronisation terminée avec succès');
            
            // Notifier l'application principale
            this.notifyAppOfSync();
            
        } catch (error) {
            console.error('❌ Erreur lors de la synchronisation:', error);
        } finally {
            this.syncInProgress = false;
        }
    }

    async fetchServerData() {
        if (this.useFirebase && window.firebaseDb) {
            try {
                console.log('📥 Récupération des données Firebase...');
                const docRef = window.firebaseDb.collection('families').doc(this.familyId);
                const doc = await docRef.get();
                
                if (doc.exists) {
                    const data = doc.data();
                    console.log('✅ Données récupérées de Firebase');
                    return {
                        wallets: data.wallets || [],
                        lastModified: data.lastSyncTime || new Date().toISOString(),
                        version: 1
                    };
                } else {
                    console.log('📝 Aucune donnée sur Firebase, première synchronisation');
                    return {
                        wallets: [],
                        lastModified: new Date().toISOString(),
                        version: 1
                    };
                }
            } catch (error) {
                console.error('❌ Erreur Firebase:', error);
                // Fallback en mode simulation
                return this.fetchServerDataSimulation();
            }
        } else {
            return this.fetchServerDataSimulation();
        }
    }

    async fetchServerDataSimulation() {
        // Simulation d'appel API - mode local
        console.log('🎭 Mode simulation - récupération données locales');
        return new Promise((resolve) => {
            setTimeout(() => {
                // Simuler des données du serveur
                const serverData = {
                    wallets: JSON.parse(localStorage.getItem('wallets_server_backup')) || [],
                    lastModified: new Date().toISOString(),
                    version: 1
                };
                resolve(serverData);
            }, 500);
        });
    }

    async mergeData(serverData) {
        const localWallets = JSON.parse(localStorage.getItem('wallets')) || [];
        const serverWallets = serverData.wallets || [];
        const deletedWallets = JSON.parse(localStorage.getItem('deletedWallets')) || [];
        
        console.log('🔀 Fusion des données...');
        console.log('Local:', localWallets.length, 'portefeuilles');
        console.log('Serveur:', serverWallets.length, 'portefeuilles');
        console.log('Supprimés:', deletedWallets.length, 'portefeuilles');
        
        // Créer un Set des IDs supprimés pour une recherche rapide
        const deletedIds = new Set(deletedWallets.map(w => w.id));
        
        // Algorithme de fusion simple basé sur les timestamps
        const mergedWallets = [];
        const walletMap = new Map();
        
        // Ajouter les portefeuilles locaux (sauf ceux supprimés)
        localWallets.forEach(wallet => {
            if (!deletedIds.has(wallet.id)) {
                walletMap.set(wallet.id, {
                    ...wallet,
                    lastModified: wallet.lastModified || new Date().toISOString(),
                    source: 'local'
                });
            }
        });
        
        // Fusionner avec les portefeuilles du serveur (sauf ceux supprimés)
        serverWallets.forEach(serverWallet => {
            // Ignorer les portefeuilles supprimés
            if (deletedIds.has(serverWallet.id)) {
                console.log('🗑️ Portefeuille supprimé ignoré:', serverWallet.childName);
                return;
            }
            
            const localWallet = walletMap.get(serverWallet.id);
            
            if (!localWallet) {
                // Nouveau portefeuille du serveur
                walletMap.set(serverWallet.id, {
                    ...serverWallet,
                    source: 'server'
                });
            } else {
                // Comparer les timestamps pour déterminer la version la plus récente
                const localTime = new Date(localWallet.lastModified || 0);
                const serverTime = new Date(serverWallet.lastModified || 0);
                
                if (serverTime > localTime) {
                    // Version serveur plus récente
                    walletMap.set(serverWallet.id, {
                        ...serverWallet,
                        source: 'server_newer'
                    });
                } else {
                    // Garder la version locale
                    walletMap.set(serverWallet.id, {
                        ...localWallet,
                        source: 'local_newer'
                    });
                }
            }
        });
        
        // Convertir en tableau
        walletMap.forEach(wallet => {
            mergedWallets.push(wallet);
        });
        
        console.log('✅ Fusion terminée:', mergedWallets.length, 'portefeuilles');
        
        return {
            wallets: mergedWallets,
            lastSyncTime: new Date().toISOString()
        };
    }

    async pushPendingChanges() {
        if (this.pendingChanges.length === 0) {
            return;
        }

        console.log('📤 Envoi de', this.pendingChanges.length, 'modifications en attente...');

        try {
            // Simulation d'envoi au serveur
            await this.sendChangesToServer(this.pendingChanges);
            
            // Vider les modifications en attente après succès
            this.pendingChanges = [];
            this.savePendingChanges();
            
            console.log('✅ Modifications envoyées avec succès');
            
        } catch (error) {
            console.error('❌ Erreur lors de l\'envoi des modifications:', error);
            // Garder les modifications en attente pour un prochain essai
        }
    }

    async sendChangesToServer(changes) {
        if (this.useFirebase && window.firebaseDb) {
            try {
                console.log('📤 Envoi des changements vers Firebase...');
                const changesRef = window.firebaseDb.collection('families').doc(this.familyId).collection('changes');
                
                // Ajouter chaque changement
                for (const change of changes) {
                    await changesRef.doc(change.id).set(change);
                }
                
                console.log('✅ Changements envoyés vers Firebase');
                return true;
            } catch (error) {
                console.error('❌ Erreur lors de l\'envoi des changements Firebase:', error);
                // Fallback en mode simulation
                return this.sendChangesToServerSimulation(changes);
            }
        } else {
            return this.sendChangesToServerSimulation(changes);
        }
    }

    async sendChangesToServerSimulation(changes) {
        // Simulation d'API - mode local
        console.log('🎭 Mode simulation - envoi changements');
        return new Promise((resolve, reject) => {
            setTimeout(() => {
                // Simuler succès/échec
                if (Math.random() > 0.1) { // 90% de succès
                    console.log('✅ Changements simulés envoyés');
                    resolve();
                } else {
                    reject(new Error('Erreur réseau simulée'));
                }
            }, 300);
        });
    }

    saveLocalData(data) {
        // Sauvegarder les données fusionnées localement
        localStorage.setItem('wallets', JSON.stringify(data.wallets));
        localStorage.setItem('lastSyncTime', data.lastSyncTime);
        
        // Sauvegarder sur Firebase si disponible
        if (this.useFirebase && window.firebaseDb) {
            this.saveToFirebase(data).catch(error => {
                console.error('⚠️ Erreur sauvegarde Firebase (données locales sauvées):', error);
            });
        } else {
            // Backup local pour simulation
            localStorage.setItem('wallets_server_backup', JSON.stringify(data.wallets));
        }
        
        console.log('💾 Données sauvegardées localement');
    }

    async saveToFirebase(data) {
        if (!this.useFirebase || !window.firebaseDb) {
            return;
        }

        try {
            console.log('📤 Sauvegarde sur Firebase...');
            const docRef = window.firebaseDb.collection('families').doc(this.familyId);
            
            await docRef.set({
                wallets: data.wallets,
                lastSyncTime: data.lastSyncTime,
                updatedAt: new Date().toISOString(),
                version: 1
            });
            
            console.log('✅ Données sauvegardées sur Firebase');
        } catch (error) {
            console.error('❌ Erreur sauvegarde Firebase:', error);
            throw error;
        }
    }
        
        console.log('💾 Données sauvegardées localement');
    }

    notifyAppOfSync() {
        // Émettre un événement personnalisé pour notifier l'app principale
        const syncEvent = new CustomEvent('dataSync', {
            detail: {
                timestamp: this.lastSyncTime,
                familyId: this.familyId,
                pendingChanges: this.pendingChanges.length
            }
        });
        
        window.dispatchEvent(syncEvent);
    }

    // Méthodes publiques pour l'application
    getFamilyId() {
        return this.familyId;
    }

    getLastSyncTime() {
        return this.lastSyncTime;
    }

    getSyncStatus() {
        return {
            enabled: this.syncEnabled,
            online: this.isOnline,
            inProgress: this.syncInProgress,
            pendingChanges: this.pendingChanges.length,
            lastSync: this.lastSyncTime,
            familyId: this.familyId
        };
    }

    async forcSync() {
        if (!this.isOnline) {
            throw new Error('Impossible de synchroniser hors ligne');
        }
        
        console.log('🔄 Synchronisation forcée demandée...');
        await this.performSync();
    }

    // Méthode pour rejoindre une famille existante
    async joinFamily(familyId) {
        if (!familyId || familyId === this.familyId) {
            return;
        }

        console.log('👨‍👩‍👧‍👦 Rejoindre la famille:', familyId);
        
        // Sauvegarder les données actuelles comme backup
        const currentData = {
            wallets: JSON.parse(localStorage.getItem('wallets')) || [],
            timestamp: new Date().toISOString()
        };
        localStorage.setItem('backup_before_join', JSON.stringify(currentData));
        
        // Changer l'ID famille
        this.familyId = familyId;
        localStorage.setItem('familyId', familyId);
        
        // Vider les données locales et synchroniser
        localStorage.removeItem('wallets');
        this.pendingChanges = [];
        this.savePendingChanges();
        
        // Synchroniser avec la nouvelle famille
        if (this.isOnline) {
            await this.performSync();
        }
        
        console.log('✅ Famille rejointe avec succès');
    }

    // Générer un code de partage pour inviter d'autres appareils
    generateShareCode() {
        const shareCode = this.familyId.replace('family_', '').toUpperCase();
        return shareCode.substring(0, 8); // Code court pour faciliter le partage
    }

    // Rejoindre via un code de partage
    async joinWithShareCode(shareCode) {
        const familyId = 'family_' + shareCode.toLowerCase();
        await this.joinFamily(familyId);
        return familyId;
    }
}

// Export pour utilisation dans l'app principale
window.SyncService = SyncService;