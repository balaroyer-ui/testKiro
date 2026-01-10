class KidsWallet {
    constructor() {
        // Initialiser le gestionnaire de sécurité
        this.security = window.SecurityManager || new SecurityManager();
        
        // Document famille fixe pour la synchronisation
        this.FAMILY_DOCUMENT_ID = 'family_mk87jvtd_oeiqbr0f4';
        
        // Initialiser les variables sans charger les données locales immédiatement
        this.currentMode = 'child';
        this.currentWallet = null;
        this.monthlyAllocation = parseFloat(localStorage.getItem('monthlyAllocation')) || 20;
        this.parentPin = localStorage.getItem('parentPin') || null;
        this.currentView = 'wallets';
        this.isDarkMode = localStorage.getItem('darkMode') === 'true';
        this.isFirstLaunch = !localStorage.getItem('hasLaunched');
        
        // Initialiser avec un tableau vide - les données seront chargées depuis Firebase UNIQUEMENT
        this.wallets = [];
        
        // Log de démarrage sécurisé
        this.security.logSecurityEvent('app_start', {
            hasPin: Boolean(this.parentPin)
        });
        
        // Initialiser le service de synchronisation seulement si disponible
        try {
            if (typeof SyncService !== 'undefined') {
                this.syncService = new SyncService();
                this.bindSyncEvents();
            } else {
                console.log('Service de synchronisation non disponible');
                this.syncService = null;
            }
        } catch (error) {
            console.log('Erreur lors de l\'initialisation de la sync:', error);
            this.syncService = null;
        }
        
        // NE PAS migrer ou charger les données locales ici - attendre Firebase
        
        this.init();
        this.applyTheme();
        
        // Initialiser la synchronisation Firebase EN PREMIER et UNIQUEMENT
        setTimeout(() => {
            this.initializeFirebaseSync();
        }, 500);
        
        if (this.isFirstLaunch) {
            localStorage.setItem('hasLaunched', 'true');
            setTimeout(() => this.showWelcomeMessage(), 500);
        }
    }

    /**
     * Charge les données de manière sécurisée
     */
    loadSecureData() {
        try {
            const rawData = localStorage.getItem('wallets');
            if (!rawData) {
                this.wallets = [];
                return;
            }

            const parsedData = JSON.parse(rawData);
            if (!Array.isArray(parsedData)) {
                console.warn('Données de portefeuilles corrompues détectées');
                this.security.logSecurityEvent('data_corruption', { type: 'not_array' });
                this.wallets = [];
                return;
            }

            // Nettoyer et valider chaque portefeuille
            this.wallets = parsedData
                .map(wallet => this.security.sanitizeWalletData(wallet))
                .filter(Boolean); // Supprimer les portefeuilles invalides

            console.log(`✅ ${this.wallets.length} portefeuilles chargés et sécurisés`);
            
        } catch (error) {
            console.error('Erreur lors du chargement sécurisé des données:', error);
            this.security.logSecurityEvent('data_load_error', { error: error.message });
            this.wallets = [];
        }
    }

    migrateWallets() {
        let needsSave = false;
        this.wallets.forEach(wallet => {
            if (!wallet.monthlyAllocation) {
                wallet.monthlyAllocation = 20.00;
                needsSave = true;
            }
            if (!wallet.lastTaskGeneration) {
                wallet.lastTaskGeneration = null;
                needsSave = true;
            }
            // Migration pour le système d'épargne
            if (!wallet.savingsAccount) {
                wallet.savingsAccount = {
                    id: 'savings_' + wallet.id,
                    name: 'Mon épargne',
                    balance: 0.00,
                    interestRate: 2.0, // 2% par mois par défaut
                    interestType: 'compound',
                    frequency: 'monthly',
                    isActive: false, // Désactivé par défaut
                    maxBalance: null,
                    createdDate: new Date().toISOString(),
                    lastInterestDate: null,
                    transactions: []
                };
                needsSave = true;
            }
        });
        if (needsSave) {
            this.saveData();
        }
    }

    cleanupDeletedWallets() {
        const deletedWallets = JSON.parse(localStorage.getItem('deletedWallets')) || [];
        if (deletedWallets.length === 0) return;

        console.log('🧹 Nettoyage des portefeuilles supprimés...');
        
        // Supprimer les portefeuilles qui sont dans la liste des supprimés
        const deletedIds = new Set(deletedWallets.map(w => w.id));
        const initialCount = this.wallets.length;
        
        this.wallets = this.wallets.filter(wallet => {
            if (deletedIds.has(wallet.id)) {
                console.log(`🗑️ Suppression définitive du portefeuille restauré: ${wallet.childName}`);
                return false;
            }
            return true;
        });
        
        if (this.wallets.length !== initialCount) {
            console.log(`✅ ${initialCount - this.wallets.length} portefeuille(s) supprimé(s) définitivement`);
            localStorage.setItem('wallets', JSON.stringify(this.wallets));
        }
        
        // Nettoyer les anciennes suppressions (plus de 30 jours)
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
        
        const recentDeletions = deletedWallets.filter(deleted => {
            const deletedDate = new Date(deleted.deletedAt);
            return deletedDate > thirtyDaysAgo;
        });
        
        if (recentDeletions.length !== deletedWallets.length) {
            localStorage.setItem('deletedWallets', JSON.stringify(recentDeletions));
            console.log(`🧹 ${deletedWallets.length - recentDeletions.length} ancienne(s) suppression(s) nettoyée(s)`);
        }
    }

    // Templates de tâches par défaut pour différents âges
    getDefaultTaskTemplates() {
        const baseTemplates = {
            // 6-10 ans - Tâches de base
            young: [
                { emoji: '🧹', name: 'Ranger sa chambre', reward: 1.0, description: 'Mettre les jouets en place et faire son lit' },
                { emoji: '🍽️', name: 'Mettre la table', reward: 0.5, description: 'Préparer la table pour le repas' },
                { emoji: '🧸', name: 'Ranger ses jouets', reward: 0.5, description: 'Remettre tous les jouets à leur place' },
                { emoji: '👕', name: 'Plier ses vêtements', reward: 1.0, description: 'Plier et ranger ses vêtements propres' },
                { emoji: '🌱', name: 'Arroser les plantes', reward: 0.5, description: 'Donner de l\'eau aux plantes de la maison' },
                { emoji: '📚', name: 'Ranger ses livres', reward: 0.5, description: 'Remettre les livres dans la bibliothèque' },
                { emoji: '🧽', name: 'Essuyer la table', reward: 0.5, description: 'Nettoyer la table après le repas' },
                { emoji: '👟', name: 'Ranger ses chaussures', reward: 0.5, description: 'Mettre les chaussures à leur place' }
            ],
            // 11-14 ans - Tâches intermédiaires (en plus des tâches de base)
            teen: [
                { emoji: '🧹', name: 'Passer l\'aspirateur', reward: 1.5, description: 'Aspirer le salon et sa chambre' },
                { emoji: '🍽️', name: 'Faire la vaisselle', reward: 1.0, description: 'Laver et ranger la vaisselle' },
                { emoji: '🗑️', name: 'Sortir les poubelles', reward: 0.5, description: 'Vider les poubelles et les sortir' },
                { emoji: '👕', name: 'Faire une lessive', reward: 1.5, description: 'Lancer et étendre une machine' },
                { emoji: '🧽', name: 'Nettoyer la salle de bain', reward: 1.0, description: 'Nettoyer lavabo, miroir et sol' },
                { emoji: '🌱', name: 'S\'occuper du jardin', reward: 1.0, description: 'Arroser et désherber le jardin' },
                { emoji: '🚗', name: 'Laver la voiture', reward: 1.5, description: 'Nettoyer l\'extérieur de la voiture' },
                { emoji: '📦', name: 'Ranger le garage', reward: 1.0, description: 'Organiser et nettoyer le garage' }
            ],
            // 15+ ans - Tâches avancées (en plus de toutes les précédentes)
            older: [
                { emoji: '🍳', name: 'Préparer un repas', reward: 2.0, description: 'Cuisiner un repas complet pour la famille' },
                { emoji: '🧹', name: 'Grand ménage chambre', reward: 2.0, description: 'Nettoyage complet de sa chambre' },
                { emoji: '🚗', name: 'Entretien voiture', reward: 2.5, description: 'Lavage complet et aspirateur intérieur' },
                { emoji: '🌱', name: 'Jardinage avancé', reward: 1.5, description: 'Taille, plantation et entretien jardin' },
                { emoji: '🧽', name: 'Ménage complet maison', reward: 2.5, description: 'Nettoyage approfondi d\'une pièce' },
                { emoji: '👶', name: 'Garder petit frère/sœur', reward: 2.0, description: 'S\'occuper d\'un plus jeune pendant 2h' },
                { emoji: '🛒', name: 'Faire les courses', reward: 1.5, description: 'Aller faire les courses avec une liste' },
                { emoji: '💻', name: 'Aide informatique', reward: 1.0, description: 'Aider les parents avec l\'ordinateur' }
            ]
        };

        // Système d'héritage : chaque tranche d'âge hérite des tâches des tranches inférieures
        return {
            young: baseTemplates.young,
            teen: [...baseTemplates.young, ...baseTemplates.teen],
            older: [...baseTemplates.young, ...baseTemplates.teen, ...baseTemplates.older]
        };
    }

    // Déterminer l'âge approximatif basé sur l'allocation mensuelle
    getAgeCategory(monthlyAllocation) {
        if (monthlyAllocation <= 15) return 'young';
        if (monthlyAllocation <= 35) return 'teen';
        return 'older';
    }

    // Générer des tâches mensuelles pour un portefeuille
    generateMonthlyTasks(wallet) {
        const ageCategory = this.getAgeCategory(wallet.monthlyAllocation);
        const templates = this.getDefaultTaskTemplates()[ageCategory];
        
        // Sélectionner un nombre raisonnable de tâches variées (5-8 tâches)
        const selectedTasks = [];
        const minTasks = 5;
        const maxTasks = 8;
        const targetTaskCount = Math.floor(Math.random() * (maxTasks - minTasks + 1)) + minTasks;
        
        // Mélanger les templates pour avoir de la variété
        const shuffledTemplates = [...templates].sort(() => Math.random() - 0.5);
        
        // Sélectionner des tâches variées
        for (let i = 0; i < Math.min(targetTaskCount, shuffledTemplates.length); i++) {
            const template = shuffledTemplates[i];
            selectedTasks.push({
                ...template,
                id: Date.now().toString() + '_' + Math.random().toString(36).substr(2, 9),
                completed: false,
                pendingApproval: false,
                createdDate: new Date().toISOString(),
                isMonthlyDefault: true
            });
        }
        
        return selectedTasks;
    }

    // Vérifier et générer les tâches mensuelles
    checkMonthlyTasks() {
        const now = new Date();
        let hasGenerated = false;
        
        this.wallets.forEach(wallet => {
            if (this.shouldGenerateMonthlyTasks(wallet, now)) {
                const monthlyTasks = this.generateMonthlyTasks(wallet);
                
                // Ajouter les tâches au portefeuille
                if (!wallet.tasks) wallet.tasks = [];
                wallet.tasks.push(...monthlyTasks);
                
                // Marquer la génération pour ce mois
                wallet.lastTaskGeneration = now.toISOString();
                hasGenerated = true;
                
                console.log(`Tâches mensuelles générées pour ${wallet.childName}:`, monthlyTasks);
            }
        });
        
        if (hasGenerated) {
            this.saveData();
            // Notification discrète pour les parents
            if (this.currentMode === 'parent') {
                setTimeout(() => {
                    this.showNotification('📋 Nouvelles tâches mensuelles générées !');
                }, 1000);
            }
        }
    }

    // Vérifier si on doit générer les tâches mensuelles
    shouldGenerateMonthlyTasks(wallet, now) {
        if (!wallet.lastTaskGeneration) return true;
        
        const lastGeneration = new Date(wallet.lastTaskGeneration);
        return now.getMonth() !== lastGeneration.getMonth() || 
               now.getFullYear() !== lastGeneration.getFullYear();
    }

    init() {
        this.bindEvents();
        this.render();
        this.registerServiceWorker();
    }

    bindEvents() {
        console.log('Binding events...');
        
        // Mode toggle avec feedback tactile
        document.getElementById('childMode').addEventListener('click', (e) => {
            console.log('Clic sur mode enfant');
            this.addRippleEffect(e.target);
            this.setMode('child');
        });
        document.getElementById('parentMode').addEventListener('click', (e) => {
            console.log('Clic sur mode parent');
            this.addRippleEffect(e.target);
            this.setMode('parent');
        });
        
        // Modal events
        document.addEventListener('click', (e) => {
            if (e.target.classList.contains('modal')) {
                this.closeModal();
            }
        });

        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') this.closeModal();
            // Raccourcis clavier pour navigation rapide
            if (e.ctrlKey || e.metaKey) {
                switch(e.key) {
                    case '1': e.preventDefault(); this.setView('wallets'); break;
                    case '2': e.preventDefault(); this.setView('goals'); break;
                    case '3': e.preventDefault(); this.setView('tasks'); break;
                    case '4': if(this.currentMode === 'parent') { e.preventDefault(); this.setView('settings'); } break;
                }
            }
        });

        // Touch gestures pour mobile
        let touchStartX = 0;
        let touchStartY = 0;
        
        document.addEventListener('touchstart', (e) => {
            touchStartX = e.touches[0].clientX;
            touchStartY = e.touches[0].clientY;
        });
        
        document.addEventListener('touchend', (e) => {
            if (!touchStartX || !touchStartY) return;
            
            const touchEndX = e.changedTouches[0].clientX;
            const touchEndY = e.changedTouches[0].clientY;
            
            const diffX = touchStartX - touchEndX;
            const diffY = touchStartY - touchEndY;
            
            // Swipe horizontal pour changer d'onglet
            if (Math.abs(diffX) > Math.abs(diffY) && Math.abs(diffX) > 50) {
                if (diffX > 0) {
                    // Swipe left - next tab
                    this.navigateTab(1);
                } else {
                    // Swipe right - previous tab
                    this.navigateTab(-1);
                }
            }
            
            touchStartX = 0;
            touchStartY = 0;
        });
        
        console.log('Events bindés, PIN actuel:', this.parentPin);
    }

    async setMode(mode) {
        console.log('setMode appelé avec:', mode, 'PIN défini:', Boolean(this.parentPin));
        
        if (mode === 'parent' && this.parentPin) {
            console.log('PIN requis pour mode parent');
            const pin = prompt('🔒 Entrez le code PIN parental:');
            
            if (pin === null) return; // Utilisateur a annulé
            
            try {
                const isValid = await this.security.verifyPin(pin, this.parentPin);
                
                if (!isValid) {
                    console.log('PIN incorrect');
                    this.security.logSecurityEvent('mode_change_failed', { 
                        reason: 'incorrect_pin',
                        targetMode: mode 
                    });
                    this.showNotification('❌ Code PIN incorrect');
                    return;
                }
                
                console.log('PIN correct');
                this.security.logSecurityEvent('mode_change_success', { 
                    mode: 'parent',
                    authenticated: true 
                });
                
            } catch (error) {
                console.error('Erreur lors de la vérification du PIN:', error);
                this.showNotification('❌ Erreur lors de la vérification du PIN');
                this.security.logSecurityEvent('mode_change_error', { 
                    error: error.message 
                });
                return;
            }
        } else {
            console.log('Pas de PIN requis ou mode enfant');
            this.security.logSecurityEvent('mode_change_success', { 
                mode,
                authenticated: false 
            });
        }
        
        console.log('Changement de mode vers:', mode);
        this.currentMode = mode;
        document.querySelectorAll('.mode-btn').forEach(btn => btn.classList.remove('active'));
        document.getElementById(mode + 'Mode').classList.add('active');
        
        this.currentView = 'wallets';
        this.render();
        
        if (mode === 'parent') {
            this.showNotification(this.parentPin ? '🔓 Mode parent activé' : '👨‍👩‍👧‍👦 Mode parent (aucun PIN défini)');
        } else {
            this.showNotification('👶 Mode enfant activé');
        }
        
        console.log('Mode changé avec succès vers:', this.currentMode);
    }

    render() {
        const mainContent = document.getElementById('mainContent');
        
        if (this.currentWallet) {
            mainContent.innerHTML = this.renderWalletDetail();
        } else {
            // Afficher les onglets de navigation si on a des portefeuilles OU si on est en mode parent
            const showNavigation = this.wallets.length > 0 || this.currentMode === 'parent';
            
            let content = '';
            
            if (showNavigation) {
                content += `
                    <div class="navigation-tabs">
                        <button class="nav-tab ${this.currentView === 'wallets' ? 'active' : ''}" onclick="app.setView('wallets')">
                            <div class="nav-tab-icon">💰</div>
                            <div class="nav-tab-text">Portefeuilles</div>
                        </button>
                        <button class="nav-tab ${this.currentView === 'savings' ? 'active' : ''}" onclick="app.setView('savings')">
                            <div class="nav-tab-icon">🏦</div>
                            <div class="nav-tab-text">Épargne</div>
                        </button>
                        <button class="nav-tab ${this.currentView === 'goals' ? 'active' : ''}" onclick="app.setView('goals')">
                            <div class="nav-tab-icon">🎯</div>
                            <div class="nav-tab-text">Objectifs</div>
                        </button>
                        <button class="nav-tab ${this.currentView === 'tasks' ? 'active' : ''}" onclick="app.setView('tasks')">
                            <div class="nav-tab-icon">✅</div>
                            <div class="nav-tab-text">Tâches</div>
                        </button>
                    </div>
                `;
            }
            
            switch(this.currentView) {
                case 'savings':
                    content += this.renderSavings();
                    break;
                case 'goals':
                    content += this.renderGoals();
                    break;
                case 'tasks':
                    content += this.renderTasks();
                    break;
                case 'settings':
                    content += this.renderSettings();
                    break;
                default:
                    content += this.renderWalletList();
            }
            
            mainContent.innerHTML = content;
        }
        
        this.bindWalletEvents();
    }

    renderWalletList() {
        const hasWallets = this.wallets.length > 0;
        
        if (!hasWallets) {
            return `
                <div class="empty-state enhanced">
                    <div class="empty-state-animation">
                        <div class="empty-state-icon">💰</div>
                    </div>
                    <h2>Créez votre premier porte‑monnaie</h2>
                    <p>Commencez l'aventure de l'épargne avec votre enfant !</p>
                    ${this.currentMode === 'parent' ? `
                        <button class="btn btn-primary btn-large" onclick="app.showCreateWalletModal()">
                            <span>🚀</span> Créer un porte‑monnaie
                        </button>
                        <div class="onboarding-tips">
                            <h4>💡 Pourquoi créer un porte‑monnaie virtuel ?</h4>
                            <div class="tips-list">
                                <div class="tip">📚 Apprendre la gestion d'argent</div>
                                <div class="tip">🎯 Fixer et atteindre des objectifs</div>
                                <div class="tip">✅ Récompenser les bonnes actions</div>
                            </div>
                        </div>
                    ` : `
                        <div class="child-message">
                            <p>👨‍👩‍👧‍👦 Demande à tes parents de créer ton porte‑monnaie !</p>
                        </div>
                    `}
                    
                    ${this.currentMode === 'parent' ? `
                        <div class="mode-info">
                            <strong>Mode actuel :</strong> ${this.currentMode === 'parent' ? '👨‍👩‍👧‍👦 Parent' : '👶 Enfant'}<br>
                            ${this.parentPin ? '🔒 PIN parental activé' : '🔓 Aucun PIN défini'}
                        </div>
                        <div class="settings-section">
                            <div class="settings-card-simple" onclick="app.setView('settings')">
                                <div class="settings-content">
                                    ⚙️ Configuration
                                </div>
                            </div>
                        </div>
                    ` : ''}
                </div>
            `;
        }

        return `
            <div class="wallets-grid">
                ${this.wallets.map((wallet, index) => {
                    const nextGoal = this.getNextGoal(wallet);
                    const completedGoals = (wallet.goals || []).filter(g => wallet.balance >= g.amount);
                    const pendingTasks = (wallet.tasks || []).filter(t => !t.completed);
                    const level = this.calculateLevel ? this.calculateLevel(wallet) : { level: 1, badge: '🥉' };
                    
                    return `
                        <div class="wallet-card enhanced" onclick="app.selectWallet('${wallet.id}')" style="animation-delay: ${index * 0.1}s">
                            <div class="wallet-header">
                                <div class="wallet-info">
                                    <div class="wallet-name">${wallet.childName}</div>
                                    <div class="wallet-level">Niveau ${level.level} ${level.badge}</div>
                                </div>
                                <div class="wallet-menu">
                                    ${this.currentMode === 'parent' ? `
                                        <button class="btn-icon" onclick="event.stopPropagation(); app.showWalletMenu('${wallet.id}')" title="Options">
                                            ⋮
                                        </button>
                                    ` : ''}
                                </div>
                            </div>
                            
                            <div class="wallet-balance-section">
                                <div class="balance-amount">${wallet.balance.toFixed(2)}€</div>
                                <div class="balance-label">Solde disponible</div>
                            </div>
                            
                            ${completedGoals.length > 0 ? `
                                <div class="achievements">
                                    <div class="achievement-badge">
                                        🎉 ${completedGoals.length} objectif${completedGoals.length > 1 ? 's' : ''} atteint${completedGoals.length > 1 ? 's' : ''} !
                                    </div>
                                </div>
                            ` : ''}
                            
                            ${nextGoal ? `
                                <div class="goal-preview">
                                    <div class="goal-header-mini">
                                        <span class="goal-name">🎯 ${nextGoal.name}</span>
                                        <span class="goal-target">${nextGoal.amount}€</span>
                                    </div>
                                    <div class="goal-progress">
                                        <div class="progress-bar mini">
                                            <div class="progress-fill" style="width: ${Math.min(100, (wallet.balance / nextGoal.amount) * 100)}%"></div>
                                        </div>
                                        <span class="progress-text">${Math.min(100, (wallet.balance / nextGoal.amount) * 100).toFixed(0)}% atteint</span>
                                    </div>
                                </div>
                            ` : ''}
                            
                            ${pendingTasks.length > 0 && this.currentMode === 'child' ? `
                                <div class="tasks-preview">
                                    <div class="tasks-count clickable" onclick="event.stopPropagation(); app.goToTasks()">✅ ${pendingTasks.length} tâche${pendingTasks.length > 1 ? 's' : ''} disponible${pendingTasks.length > 1 ? 's' : ''}</div>
                                </div>
                            ` : ''}
                            
                            <div class="wallet-footer">
                                <div class="quick-stats">
                                    <span class="stat clickable" onclick="event.stopPropagation(); app.goToWalletTransactions('${wallet.id}')" title="Voir les transactions">📈 ${(wallet.transactions || []).length} transactions</span>
                                    <span class="stat clickable" onclick="event.stopPropagation(); app.goToGoals()" title="Voir les objectifs">🎯 ${(wallet.goals || []).length} objectifs</span>
                                </div>
                                <div class="wallet-arrow">→</div>
                            </div>
                        </div>
                    `;
                }).join('')}
                
                ${this.currentMode === 'parent' ? `
                    <div class="add-wallet-card" onclick="app.showCreateWalletModal()">
                        <div class="add-wallet-content">
                            <div class="add-wallet-icon">➕</div>
                            <div class="add-wallet-text">Ajouter un porte‑monnaie</div>
                        </div>
                    </div>
                ` : ''}
            </div>
            
            ${this.currentMode === 'parent' ? `
                <div class="settings-section">
                    <div class="settings-card-simple" onclick="app.setView('settings')">
                        <div class="settings-content">
                            ⚙️ Configuration
                        </div>
                    </div>
                </div>
            ` : ''}
        `;
    }

    renderWalletDetail() {
        const wallet = this.currentWallet;
        const recentTransactions = wallet.transactions.slice(0, 10);

        return `
            <div class="wallet-detail">
                <button class="btn" onclick="app.goBack()" style="margin-bottom: 20px;">← Retour</button>
                
                <div class="balance-display">
                    <div class="balance-amount">${wallet.balance.toFixed(2)}€</div>
                    <div class="balance-label">Solde de ${wallet.childName}</div>
                </div>

                ${this.currentMode === 'parent' ? `
                    <div class="action-buttons">
                        <button class="btn btn-success" onclick="app.showAddFundsModal()">
                            ➕ Ajouter
                        </button>
                        <button class="btn btn-danger" onclick="app.showDeductFundsModal()">
                            ➖ Retirer
                        </button>
                    </div>
                ` : ''}

                <div class="transaction-list">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
                        <h3 style="margin: 0;">Historique des transactions</h3>
                        ${recentTransactions.length > 10 ? `
                            <button class="btn btn-small" onclick="app.showAllTransactions()">
                                Voir tout (${wallet.transactions.length})
                            </button>
                        ` : ''}
                    </div>
                    ${recentTransactions.length === 0 ? `
                        <p style="text-align: center; color: #666;">Aucune transaction</p>
                    ` : recentTransactions.map(transaction => {
                        let icon = '💰';
                        let typeLabel = '';
                        
                        switch(transaction.type) {
                            case 'task':
                                icon = '✅';
                                typeLabel = 'Tâche';
                                break;
                            case 'allocation':
                                icon = '📅';
                                typeLabel = 'Allocation';
                                break;
                            case 'addition':
                                icon = '➕';
                                typeLabel = 'Ajout';
                                break;
                            case 'deduction':
                                icon = '➖';
                                typeLabel = 'Retrait';
                                break;
                            default:
                                icon = '💰';
                                typeLabel = 'Transaction';
                        }
                        
                        return `
                            <div class="transaction-item">
                                <div class="transaction-info">
                                    <h4>${icon} ${transaction.description}</h4>
                                    <div class="transaction-date">
                                        ${typeLabel} • ${new Date(transaction.date).toLocaleDateString('fr-FR')} à ${new Date(transaction.date).toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'})}
                                    </div>
                                </div>
                                <div class="transaction-amount ${transaction.amount >= 0 ? 'positive' : 'negative'}">
                                    ${transaction.amount >= 0 ? '+' : ''}${transaction.amount.toFixed(2)}€
                                </div>
                            </div>
                        `;
                    }).join('')}
                    
                    ${recentTransactions.length >= 10 ? `
                        <div style="text-align: center; margin-top: 16px; color: #666; font-size: 14px;">
                            Affichage des 10 dernières transactions
                        </div>
                    ` : ''}
                </div>
            </div>
        `;
    }

    renderGoals() {
        const wallet = this.wallets[0]; // For demo, use first wallet
        if (!wallet) return '<div class="empty-state"><h2>Créez d\'abord un porte‑monnaie</h2></div>';

        const goals = wallet.goals || [];
        const completedGoals = goals.filter(g => wallet.balance >= g.amount);
        const pendingGoals = goals.filter(g => wallet.balance < g.amount);
        const totalGoalsValue = goals.reduce((sum, g) => sum + g.amount, 0);
        const completedValue = completedGoals.reduce((sum, g) => sum + g.amount, 0);
        
        return `
            <div class="goals-container">
                <div class="section-header">
                    <div class="section-title">
                        <h2>🎯 Objectifs d'épargne</h2>
                        <div class="goals-summary">
                            ${goals.length > 0 ? `
                                <span class="summary-item">
                                    <span class="summary-number">${completedGoals.length}</span>/${goals.length} atteints
                                </span>
                                <span class="summary-item">
                                    <span class="summary-number">${completedValue.toFixed(0)}€</span>/${totalGoalsValue.toFixed(0)}€ réalisés
                                </span>
                            ` : ''}
                        </div>
                    </div>
                    ${this.currentMode === 'parent' ? '<button class="btn btn-primary" onclick="app.showCreateGoalModal()">+ Nouvel objectif</button>' : ''}
                </div>

                ${goals.length === 0 ? `
                    <div class="empty-state enhanced">
                        <div class="empty-state-icon">🎯</div>
                        <h3>Aucun objectif défini</h3>
                        <p>Les objectifs motivent l'épargne et rendent l'apprentissage financier plus amusant !</p>
                        ${this.currentMode === 'parent' ? `
                            <button class="btn btn-primary" onclick="app.showCreateGoalModal()">
                                🎯 Créer le premier objectif
                            </button>
                            <div class="tips-section">
                                <h4>💡 Idées d'objectifs :</h4>
                                <div class="tips-grid">
                                    <div class="tip-item" onclick="app.quickCreateGoal('🚲', 'Vélo', 50)">🚲 Vélo (50€)</div>
                                    <div class="tip-item" onclick="app.quickCreateGoal('🎮', 'Jeu vidéo', 30)">🎮 Jeu vidéo (30€)</div>
                                    <div class="tip-item" onclick="app.quickCreateGoal('📱', 'Téléphone', 200)">📱 Téléphone (200€)</div>
                                    <div class="tip-item" onclick="app.quickCreateGoal('🎸', 'Guitare', 100)">🎸 Guitare (100€)</div>
                                </div>
                            </div>
                        ` : ''}
                    </div>
                ` : `
                    ${completedGoals.length > 0 ? `
                        <div class="goals-section">
                            <div class="section-header-small">
                                <h3>🎉 Objectifs atteints (${completedGoals.length})</h3>
                                <div class="celebration-animation">✨</div>
                            </div>
                            ${completedGoals.map(goal => {
                                const daysToComplete = goal.completedDate ? 
                                    Math.ceil((new Date(goal.completedDate) - new Date(goal.createdDate)) / (1000 * 60 * 60 * 24)) : 0;
                                
                                return `
                                    <div class="goal-card completed enhanced">
                                        <div class="goal-header">
                                            <div class="goal-title">
                                                <h3>${goal.emoji} ${goal.name}</h3>
                                                <div class="goal-meta">
                                                    Objectif de ${goal.amount}€ ${daysToComplete > 0 ? `• Atteint en ${daysToComplete} jours` : ''}
                                                </div>
                                            </div>
                                            <div class="goal-actions">
                                                <div class="goal-amount completed">${goal.amount}€</div>
                                                ${this.currentMode === 'parent' ? `
                                                    <button class="btn btn-danger btn-small" onclick="app.deleteGoal('${goal.id}')" title="Supprimer">
                                                        🗑️
                                                    </button>
                                                ` : ''}
                                            </div>
                                        </div>
                                        <div class="goal-progress">
                                            <div class="progress-bar completed">
                                                <div class="progress-fill" style="width: 100%"></div>
                                                <div class="progress-sparkle"></div>
                                            </div>
                                            <div class="progress-info">
                                                <span class="progress-text">✅ Objectif atteint !</span>
                                                <span class="progress-percentage">100%</span>
                                            </div>
                                        </div>
                                        <div class="goal-celebration">
                                            🎉 Félicitations ! Tu as réussi à économiser pour cet objectif !
                                        </div>
                                        ${goal.description ? `<p class="goal-description">${goal.description}</p>` : ''}
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    ` : ''}

                    ${pendingGoals.length > 0 ? `
                        <div class="goals-section">
                            <div class="section-header-small">
                                <h3>🎯 Objectifs en cours (${pendingGoals.length})</h3>
                                <div class="motivation-text">Continue comme ça ! 💪</div>
                            </div>
                            ${pendingGoals.map(goal => {
                                const progress = Math.min(100, (wallet.balance / goal.amount) * 100);
                                const remaining = goal.amount - wallet.balance;
                                const daysCreated = Math.ceil((new Date() - new Date(goal.createdDate)) / (1000 * 60 * 60 * 24));
                                
                                return `
                                    <div class="goal-card enhanced">
                                        <div class="goal-header">
                                            <div class="goal-title">
                                                <h3>${goal.emoji} ${goal.name}</h3>
                                                <div class="goal-meta">
                                                    Objectif de ${goal.amount}€ • Créé il y a ${daysCreated} jour${daysCreated > 1 ? 's' : ''}
                                                </div>
                                            </div>
                                            <div class="goal-actions">
                                                <div class="goal-amount">${goal.amount}€</div>
                                                ${this.currentMode === 'parent' ? `
                                                    <button class="btn btn-danger btn-small" onclick="app.deleteGoal('${goal.id}')" title="Supprimer">
                                                        🗑️
                                                    </button>
                                                ` : ''}
                                            </div>
                                        </div>
                                        <div class="goal-progress">
                                            <div class="progress-bar">
                                                <div class="progress-fill" style="width: ${progress}%"></div>
                                                <div class="progress-glow" style="width: ${progress}%"></div>
                                            </div>
                                            <div class="progress-info">
                                                <span class="progress-text">${wallet.balance.toFixed(2)}€ / ${goal.amount}€</span>
                                                <span class="progress-percentage">${progress.toFixed(1)}%</span>
                                            </div>
                                        </div>
                                        <div class="goal-remaining">
                                            <div class="remaining-amount">
                                                <span class="remaining-number">${remaining.toFixed(2)}€</span>
                                                <span class="remaining-text">encore à économiser</span>
                                            </div>
                                            <div class="motivation-badges">
                                                ${progress >= 75 ? '<span class="badge badge-success">🔥 Presque fini !</span>' : 
                                                  progress >= 50 ? '<span class="badge badge-warning">💪 À mi-chemin !</span>' : 
                                                  progress >= 25 ? '<span class="badge badge-info">🚀 Bon début !</span>' : 
                                                  '<span class="badge badge-primary">🌟 C\'est parti !</span>'}
                                            </div>
                                        </div>
                                        ${goal.description ? `<p class="goal-description">${goal.description}</p>` : ''}
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    ` : ''}
                `}
            </div>
        `;
    }

    renderTasks() {
        if (this.wallets.length === 0) {
            return '<div class="empty-state"><h2>Créez d\'abord un porte‑monnaie</h2></div>';
        }

        // Récupérer toutes les tâches de tous les portefeuilles
        let allTasks = [];
        this.wallets.forEach(wallet => {
            if (wallet.tasks) {
                wallet.tasks.forEach(task => {
                    allTasks.push({
                        ...task,
                        walletId: wallet.id,
                        walletName: wallet.childName
                    });
                });
            }
        });

        const tasks = allTasks;
        // Filtrer les tâches selon la sélection
        const selectedWalletId = document.getElementById('taskWalletSelect')?.value || '';
        let filteredTasks = tasks;
        
        if (selectedWalletId) {
            filteredTasks = tasks.filter(task => task.walletId === selectedWalletId);
        }
        
        const pendingTasks = filteredTasks.filter(t => !t.completed && !t.pendingApproval);
        const pendingApprovalTasks = filteredTasks.filter(t => t.pendingApproval && !t.completed);
        const completedTasks = filteredTasks.filter(t => t.completed);
        const totalEarned = completedTasks.reduce((sum, t) => sum + t.reward, 0);

        return `
            <div class="tasks-simple">
                <!-- En-tête -->
                <div class="tasks-header">
                    <h2>Tâches et récompenses</h2>
                    <div class="tasks-stats">
                        <span class="stat-item">${completedTasks.length} terminées</span>
                        <span class="stat-item">${pendingApprovalTasks.length} en attente</span>
                        <span class="stat-item">${totalEarned.toFixed(0)}€ gagnés</span>
                    </div>
                </div>

                <!-- Contrôles -->
                ${this.currentMode === 'parent' ? `
                    <div class="tasks-controls">
                        <div class="control-left">
                            <label>Afficher :</label>
                            <select id="taskWalletSelect" onchange="app.render()">
                                <option value="">Tous les portefeuilles</option>
                                ${this.wallets.map(w => `<option value="${w.id}">${w.childName}</option>`).join('')}
                            </select>
                        </div>
                        <button class="btn-new-task" onclick="app.showCreateTaskModal()">
                            + Nouvelle tâche
                        </button>
                    </div>
                ` : ''}

                <!-- Contenu -->
                ${tasks.length === 0 ? `
                    <div class="empty-tasks">
                        <div class="empty-icon">📋</div>
                        <h3>Aucune tâche définie</h3>
                        <p>Les tâches permettent aux enfants de gagner de l'argent !</p>
                        ${this.currentMode === 'parent' ? `
                            <button class="btn-new-task" onclick="app.showCreateTaskModal()">
                                Créer la première tâche
                            </button>
                        ` : ''}
                    </div>
                ` : `
                    ${pendingTasks.length > 0 ? `
                        <div class="tasks-section">
                            <div class="section-header">
                                <h3>Tâches disponibles</h3>
                                <span class="earning-badge">${pendingTasks.reduce((sum, t) => sum + t.reward, 0).toFixed(0)}€ à gagner</span>
                            </div>
                            ${pendingTasks.map(task => `
                                <div class="task-card">
                                    <div class="task-main">
                                        <div class="task-emoji">${task.emoji}</div>
                                        <div class="task-details">
                                            <h4>${task.name}</h4>
                                            ${task.description ? `<p>${task.description}</p>` : ''}
                                            <div class="task-tags">
                                                <span class="wallet-tag">${task.walletName}</span>
                                                ${task.isMonthlyDefault ? '<span class="monthly-tag">📋 Mensuelle</span>' : ''}
                                            </div>
                                        </div>
                                    </div>
                                    <div class="task-actions">
                                        <div class="reward">+${task.reward}€</div>
                                        ${this.currentMode === 'child' ? `
                                            <button class="btn-request" onclick="app.requestTaskApproval('${task.id}')">
                                                Demander validation
                                            </button>
                                        ` : `
                                            <div class="admin-actions">
                                                <button class="btn-edit" onclick="app.editTask('${task.id}')" title="Modifier">✏️</button>
                                                <button class="btn-delete" onclick="app.deleteTask('${task.id}')" title="Supprimer">🗑️</button>
                                            </div>
                                        `}
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    ` : ''}

                    ${pendingApprovalTasks.length > 0 ? `
                        <div class="tasks-section">
                            <div class="section-header">
                                <h3>${this.currentMode === 'parent' ? 'Tâches à valider' : 'En attente de validation'}</h3>
                                <span class="pending-badge">${pendingApprovalTasks.length} en attente</span>
                            </div>
                            ${pendingApprovalTasks.map(task => `
                                <div class="task-card pending">
                                    <div class="task-main">
                                        <div class="task-emoji">${task.emoji}</div>
                                        <div class="task-details">
                                            <h4>${task.name}</h4>
                                            ${task.description ? `<p>${task.description}</p>` : ''}
                                            <div class="task-tags">
                                                <span class="wallet-tag">${task.walletName}</span>
                                                ${task.isMonthlyDefault ? '<span class="monthly-tag">📋 Mensuelle</span>' : ''}
                                            </div>
                                        </div>
                                    </div>
                                    <div class="task-actions">
                                        <div class="reward">+${task.reward}€</div>
                                        ${this.currentMode === 'parent' ? `
                                            <div class="approval-actions">
                                                <button class="btn-approve" onclick="app.approveTask('${task.id}')" title="Approuver">
                                                    ✅ Valider
                                                </button>
                                                <button class="btn-reject" onclick="app.rejectTask('${task.id}')" title="Rejeter">
                                                    ❌ Rejeter
                                                </button>
                                            </div>
                                        ` : `
                                            <div class="waiting-approval">
                                                <span class="waiting-text">⏳ En attente</span>
                                            </div>
                                        `}
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    ` : ''}

                    ${completedTasks.length > 0 ? `
                        <div class="tasks-section">
                            <div class="section-header">
                                <h3>Tâches terminées</h3>
                                <span class="total-badge">Total : ${totalEarned.toFixed(0)}€</span>
                            </div>
                            ${completedTasks.slice(0, 3).map(task => {
                                const completedDate = new Date(task.completedDate);
                                const isToday = completedDate.toDateString() === new Date().toDateString();
                                const isYesterday = completedDate.toDateString() === new Date(Date.now() - 86400000).toDateString();
                                
                                let dateText = completedDate.toLocaleDateString('fr-FR');
                                if (isToday) dateText = "Aujourd'hui";
                                else if (isYesterday) dateText = "Hier";
                                
                                return `
                                    <div class="completed-task">
                                        <div class="completed-main">
                                            <span class="completed-emoji">${task.emoji}</span>
                                            <div class="completed-details">
                                                <span class="completed-name">${task.name}</span>
                                                <span class="completed-info">${task.walletName} • ${dateText}</span>
                                            </div>
                                        </div>
                                        <div class="completed-reward">+${task.reward}€</div>
                                    </div>
                                `;
                            }).join('')}
                            
                            ${completedTasks.length > 3 ? `
                                <div class="show-more">
                                    <button class="btn-show-more" onclick="app.showAllCompletedTasks()">
                                        Voir toutes (${completedTasks.length})
                                    </button>
                                </div>
                            ` : ''}
                        </div>
                    ` : ''}
                `}
            </div>
        `;
    }

    renderSavings() {
        if (this.wallets.length === 0) {
            return '<div class="empty-state"><h2>Créez d\'abord un porte‑monnaie</h2></div>';
        }

        // Calculer les totaux d'épargne
        const totalSavings = this.wallets.reduce((sum, wallet) => sum + (wallet.savingsAccount?.balance || 0), 0);
        const activeSavingsAccounts = this.wallets.filter(wallet => wallet.savingsAccount?.isActive);
        const totalInterestEarned = this.wallets.reduce((sum, wallet) => {
            const interestTransactions = (wallet.savingsAccount?.transactions || [])
                .filter(t => t.type === 'interest');
            return sum + interestTransactions.reduce((tSum, t) => tSum + t.amount, 0);
        }, 0);
        const totalPendingRequests = this.wallets.reduce((sum, wallet) => {
            const pendingRequests = (wallet.savingsAccount?.transactions || [])
                .filter(t => t.type === 'withdrawal_request' && t.status === 'pending');
            return sum + pendingRequests.length;
        }, 0);

        return `
            <div class="savings-container">
                <div class="savings-header">
                    <h2>🏦 Épargne</h2>
                    ${totalPendingRequests > 0 && this.currentMode === 'parent' ? `
                        <div class="global-pending-alert">
                            <span class="alert-icon">🔔</span>
                            <span class="alert-text">${totalPendingRequests} demande(s) de retrait en attente</span>
                        </div>
                    ` : ''}
                    <div class="savings-summary">
                        <div class="summary-card">
                            <div class="summary-amount">${totalSavings.toFixed(2)}€</div>
                            <div class="summary-label">Total épargné</div>
                        </div>
                        <div class="summary-card">
                            <div class="summary-amount">${totalInterestEarned.toFixed(2)}€</div>
                            <div class="summary-label">Intérêts gagnés</div>
                        </div>
                        <div class="summary-card">
                            <div class="summary-amount">${activeSavingsAccounts.length}</div>
                            <div class="summary-label">Comptes actifs</div>
                        </div>
                        ${this.currentMode === 'parent' && totalPendingRequests > 0 ? `
                            <div class="summary-card alert">
                                <div class="summary-amount">${totalPendingRequests}</div>
                                <div class="summary-label">Demandes en attente</div>
                            </div>
                        ` : ''}
                    </div>
                </div>

                ${this.wallets.length === 0 ? `
                    <div class="empty-state">
                        <div class="empty-state-icon">🏦</div>
                        <h3>Aucun compte d'épargne</h3>
                        <p>L'épargne permet d'apprendre que l'argent peut travailler pour vous !</p>
                        ${this.currentMode === 'parent' ? `
                            <button class="btn btn-primary" onclick="app.showCreateSavingsModal()">
                                🏦 Créer un compte d'épargne
                            </button>
                        ` : ''}
                    </div>
                ` : `
                    <div class="savings-accounts">
                        ${this.wallets.map(wallet => {
                            const savings = wallet.savingsAccount;
                            if (!savings) return '';
                            
                            const recentTransactions = (savings.transactions || []).slice(0, 3);
                            const nextInterestDate = this.calculateNextInterestDate(savings);
                            const projectedInterest = this.calculateProjectedInterest(savings);
                            const pendingRequests = (savings.transactions || []).filter(t => t.type === 'withdrawal_request' && t.status === 'pending');
                            
                            return `
                                <div class="savings-account-card ${savings.isActive ? 'active' : 'inactive'}">
                                    ${pendingRequests.length > 0 && this.currentMode === 'parent' ? `
                                        <div class="pending-requests-alert">
                                            <div class="alert-header">
                                                <span class="alert-icon">🔔</span>
                                                <span class="alert-text">${pendingRequests.length} demande(s) de retrait en attente</span>
                                                <button class="btn btn-primary btn-small" onclick="app.showPendingRequestsModal('${wallet.id}')">
                                                    📋 Gérer les demandes
                                                </button>
                                            </div>
                                        </div>
                                    ` : ''}
                                    
                                    <div class="savings-account-header">
                                        <div class="account-info">
                                            <h3>${wallet.childName} - ${savings.name}</h3>
                                            <div class="account-status">
                                                ${savings.isActive ? 
                                                    `<span class="status-active">🟢 Actif • ${savings.interestRate}% ${savings.frequency === 'monthly' ? 'mensuel' : 'hebdomadaire'}</span>` :
                                                    '<span class="status-inactive">⚪ Inactif</span>'
                                                }
                                            </div>
                                        </div>
                                        ${this.currentMode === 'parent' ? `
                                            <div class="account-actions">
                                                <button class="btn btn-small" onclick="app.showSavingsSettingsModal('${wallet.id}')" title="Paramètres">
                                                    ⚙️
                                                </button>
                                            </div>
                                        ` : ''}
                                    </div>

                                    <div class="savings-balance-section">
                                        <div class="balance-main">
                                            <div class="balance-amount">${savings.balance.toFixed(2)}€</div>
                                            <div class="balance-growth">
                                                ${projectedInterest > 0 ? `
                                                    <span class="growth-indicator">
                                                        📈 +${projectedInterest.toFixed(2)}€ ${nextInterestDate ? 'le ' + new Date(nextInterestDate).toLocaleDateString('fr-FR') : 'bientôt'}
                                                    </span>
                                                ` : ''}
                                            </div>
                                        </div>
                                        
                                        ${this.currentMode === 'child' && wallet.balance > 0 ? `
                                            <div class="savings-actions">
                                                <button class="btn btn-primary btn-small" onclick="app.showDepositToSavingsModal('${wallet.id}')">
                                                    💰 Épargner
                                                </button>
                                                ${savings.balance > 0 ? `
                                                    <button class="btn btn-secondary btn-small" onclick="app.showWithdrawFromSavingsModal('${wallet.id}')">
                                                        💸 Demander retrait
                                                    </button>
                                                ` : ''}
                                            </div>
                                        ` : ''}
                                        
                                        ${this.currentMode === 'parent' ? `
                                            <div class="parent-actions">
                                                <button class="btn btn-success btn-small" onclick="app.showDepositToSavingsModal('${wallet.id}')">
                                                    ➕ Ajouter
                                                </button>
                                                ${savings.balance > 0 ? `
                                                    <button class="btn btn-warning btn-small" onclick="app.showWithdrawFromSavingsModal('${wallet.id}')">
                                                        ➖ Retirer
                                                    </button>
                                                ` : ''}
                                                <button class="btn btn-primary btn-small" onclick="app.toggleSavingsAccount('${wallet.id}')">
                                                    ${savings.isActive ? '⏸️ Désactiver' : '▶️ Activer'}
                                                </button>
                                            </div>
                                        ` : ''}
                                    </div>

                                    ${savings.isActive && savings.balance > 0 ? `
                                        <div class="interest-preview">
                                            <div class="interest-info">
                                                <span class="interest-label">Prochains intérêts</span>
                                                <span class="interest-amount">+${projectedInterest.toFixed(2)}€</span>
                                            </div>
                                            <div class="interest-date">
                                                ${nextInterestDate ? new Date(nextInterestDate).toLocaleDateString('fr-FR') : 'À calculer'}
                                            </div>
                                        </div>
                                    ` : ''}

                                    ${recentTransactions.length > 0 ? `
                                        <div class="recent-transactions">
                                            <h4>Dernières transactions</h4>
                                            ${recentTransactions.map(transaction => {
                                                let icon = '💰';
                                                let typeLabel = '';
                                                
                                                switch(transaction.type) {
                                                    case 'deposit':
                                                        icon = '📥';
                                                        typeLabel = 'Dépôt';
                                                        break;
                                                    case 'withdrawal':
                                                        icon = '📤';
                                                        typeLabel = 'Retrait';
                                                        break;
                                                    case 'interest':
                                                        icon = '📈';
                                                        typeLabel = 'Intérêts';
                                                        break;
                                                    case 'withdrawal_request':
                                                        icon = '❓';
                                                        typeLabel = 'Demande';
                                                        break;
                                                }
                                                
                                                // Ajouter le badge de statut pour les demandes
                                                let statusBadge = '';
                                                if (transaction.type === 'withdrawal_request') {
                                                    if (transaction.status === 'pending') {
                                                        statusBadge = '<div class="status-badge pending">⏳ En attente</div>';
                                                    } else if (transaction.status === 'approved') {
                                                        statusBadge = '<div class="status-badge approved">✅ Approuvée</div>';
                                                    } else if (transaction.status === 'rejected') {
                                                        statusBadge = '<div class="status-badge rejected">❌ Refusée</div>';
                                                    }
                                                }
                                                
                                                return `
                                                    <div class="transaction-item-mini">
                                                        <div class="transaction-info">
                                                            <span class="transaction-icon">${icon}</span>
                                                            <div class="transaction-details">
                                                                <div class="transaction-desc">${transaction.description}</div>
                                                                <div class="transaction-date">${new Date(transaction.date).toLocaleDateString('fr-FR')}</div>
                                                                ${statusBadge}
                                                                ${transaction.status === 'rejected' && transaction.rejectionReason ? `
                                                                    <div class="rejection-reason">
                                                                        <strong>Raison du refus :</strong> ${transaction.rejectionReason}
                                                                    </div>
                                                                ` : ''}
                                                            </div>
                                                        </div>
                                                        <div class="transaction-amount ${transaction.amount >= 0 ? 'positive' : 'negative'}">
                                                            ${transaction.type === 'withdrawal_request' ? '' : (transaction.amount >= 0 ? '+' : '')}${transaction.type === 'withdrawal_request' ? transaction.amount.toFixed(2) : transaction.amount.toFixed(2)}€
                                                        </div>
                                                    </div>
                                                `;
                                            }).join('')}
                                            
                                            ${savings.transactions.length > 3 ? `
                                                <button class="btn btn-link btn-small" onclick="app.showSavingsHistory('${wallet.id}')">
                                                    Voir tout (${savings.transactions.length})
                                                </button>
                                            ` : ''}
                                        </div>
                                    ` : `
                                        <div class="no-transactions">
                                            <p>💡 ${savings.isActive ? 'Commencez à épargner pour voir vos gains grandir !' : 'Activez ce compte pour commencer à épargner'}</p>
                                        </div>
                                    `}
                                </div>
                            `;
                        }).join('')}
                    </div>
                    
                    ${this.currentMode === 'parent' ? `
                        <div class="savings-management">
                            <button class="btn btn-primary" onclick="app.showCreateSavingsModal()">
                                🏦 Nouveau compte d'épargne
                            </button>
                            <button class="btn btn-secondary" onclick="app.calculateAllInterests()">
                                📈 Calculer intérêts maintenant
                            </button>
                        </div>
                    ` : ''}
                `}

                ${this.currentMode === 'child' && totalSavings > 0 ? `
                    <div class="educational-message">
                        <div class="message-icon">💡</div>
                        <div class="message-content">
                            <h4>Ton argent travaille pour toi !</h4>
                            <p>Plus tu épargnes longtemps, plus tes intérêts grandissent. C'est la magie de l'épargne ! 🌟</p>
                        </div>
                    </div>
                ` : ''}
            </div>
        `;
    }

    // Fonctions utilitaires pour l'épargne
    calculateNextInterestDate(savingsAccount) {
        if (!savingsAccount.isActive || !savingsAccount.lastInterestDate) {
            return null;
        }
        
        const lastDate = new Date(savingsAccount.lastInterestDate);
        const nextDate = new Date(lastDate);
        
        if (savingsAccount.frequency === 'weekly') {
            nextDate.setDate(nextDate.getDate() + 7);
        } else {
            nextDate.setMonth(nextDate.getMonth() + 1);
        }
        
        return nextDate.toISOString();
    }

    calculateProjectedInterest(savingsAccount) {
        if (!savingsAccount.isActive || savingsAccount.balance <= 0) {
            return 0;
        }
        
        let rate = savingsAccount.interestRate / 100;
        
        // Ajuster le taux selon la fréquence
        if (savingsAccount.frequency === 'weekly') {
            rate = rate / 4.33; // Approximation mensuelle vers hebdomadaire
        }
        
        if (savingsAccount.interestType === 'simple') {
            return savingsAccount.balance * rate;
        } else {
            // Intérêts composés
            return savingsAccount.balance * rate;
        }
    }

    toggleSavingsAccount(walletId) {
        const wallet = this.wallets.find(w => w.id === walletId);
        if (!wallet || !wallet.savingsAccount) return;
        
        wallet.savingsAccount.isActive = !wallet.savingsAccount.isActive;
        
        // Si on active le compte et qu'il n'y a pas de date de dernier intérêt, l'initialiser
        if (wallet.savingsAccount.isActive && !wallet.savingsAccount.lastInterestDate) {
            wallet.savingsAccount.lastInterestDate = new Date().toISOString();
        }
        
        this.saveData();
        this.render();
        
        const status = wallet.savingsAccount.isActive ? 'activé' : 'désactivé';
        this.showNotification(`🏦 Compte d'épargne ${status} pour ${wallet.childName}`);
    }

    showDepositToSavingsModal(walletId) {
        const wallet = this.wallets.find(w => w.id === walletId);
        if (!wallet) return;
        
        const maxAmount = wallet.balance;
        const savingsAccount = wallet.savingsAccount;
        
        this.showModal(`
            <div class="modal-header">
                <h2>💰 Épargner de l'argent</h2>
                <p style="color: #666; font-size: 14px; margin: 8px 0 0 0;">
                    Transférer vers l'épargne de ${wallet.childName}
                </p>
            </div>
            
            <div class="balance-info">
                <div class="balance-row">
                    <span>Solde principal :</span>
                    <span class="balance-amount">${wallet.balance.toFixed(2)}€</span>
                </div>
                <div class="balance-row">
                    <span>Épargne actuelle :</span>
                    <span class="balance-amount">${savingsAccount.balance.toFixed(2)}€</span>
                </div>
            </div>
            
            <div class="form-group">
                <label>Montant à épargner (€)</label>
                <div class="slider-container">
                    <input type="range" id="depositAmount" min="1" max="${maxAmount}" step="1" value="10" class="slider" 
                           oninput="app.updateSliderValue('depositAmount', this.value)" ${maxAmount < 1 ? 'disabled' : ''}>
                    <div class="slider-value">
                        <span id="depositAmountValue">10</span>€
                    </div>
                </div>
                ${maxAmount < 1 ? '<small style="color: #ff3b30;">Solde insuffisant pour épargner</small>' : ''}
            </div>
            
            <div class="form-group">
                <label>Description (optionnelle)</label>
                <input type="text" id="depositDescription" placeholder="Ex: Épargne pour les vacances" class="form-input">
            </div>
            
            ${savingsAccount.isActive ? `
                <div class="interest-preview-modal">
                    <div class="preview-info">
                        💡 Avec ${savingsAccount.interestRate}% ${savingsAccount.frequency === 'monthly' ? 'par mois' : 'par semaine'}, 
                        ce montant rapportera environ <strong>+${this.calculateProjectedInterest({...savingsAccount, balance: 10}).toFixed(2)}€</strong> d'intérêts
                    </div>
                </div>
            ` : `
                <div class="warning-message">
                    ⚠️ Ce compte d'épargne est désactivé. ${this.currentMode === 'parent' ? 'Activez-le pour générer des intérêts.' : 'Demandez à vos parents de l\'activer.'}
                </div>
            `}
            
            <div class="modal-actions">
                <button class="btn" onclick="app.closeModal()">Annuler</button>
                <button class="btn btn-primary" onclick="app.depositToSavings('${walletId}')" ${maxAmount < 1 ? 'disabled' : ''}>
                    💰 Épargner
                </button>
            </div>
        `);
    }

    depositToSavings(walletId) {
        const wallet = this.wallets.find(w => w.id === walletId);
        const amount = parseFloat(document.getElementById('depositAmount').value);
        const description = document.getElementById('depositDescription').value.trim() || 'Dépôt vers épargne';
        
        if (!wallet || !amount || amount <= 0 || amount > wallet.balance) {
            this.showNotification('❌ Montant invalide');
            return;
        }
        
        // Transférer l'argent
        wallet.balance -= amount;
        wallet.savingsAccount.balance += amount;
        
        // Ajouter la transaction d'épargne
        const savingsTransaction = {
            id: Date.now().toString() + '_savings',
            type: 'deposit',
            amount: amount,
            date: new Date().toISOString(),
            description: description,
            status: 'completed'
        };
        
        wallet.savingsAccount.transactions.unshift(savingsTransaction);
        
        // Ajouter la transaction au portefeuille principal
        const walletTransaction = {
            id: Date.now().toString(),
            amount: -amount,
            type: 'savings_deposit',
            description: `Transfert vers épargne: ${description}`,
            date: new Date().toISOString()
        };
        
        if (!wallet.transactions) wallet.transactions = [];
        wallet.transactions.unshift(walletTransaction);
        
        this.saveData();
        this.closeModal();
        this.render();
        this.showNotification(`💰 ${amount.toFixed(2)}€ transférés vers l'épargne !`);
    }

    showWithdrawFromSavingsModal(walletId) {
        const wallet = this.wallets.find(w => w.id === walletId);
        if (!wallet || !wallet.savingsAccount) return;
        
        const savingsAccount = wallet.savingsAccount;
        const maxAmount = savingsAccount.balance;
        
        if (this.currentMode === 'parent') {
            // Mode parent : retrait direct
            this.showModal(`
                <div class="modal-header">
                    <h2>💸 Retirer de l'épargne</h2>
                    <p style="color: #666; font-size: 14px; margin: 8px 0 0 0;">
                        Retrait depuis l'épargne de ${wallet.childName}
                    </p>
                </div>
                
                <div class="balance-info">
                    <div class="balance-row">
                        <span>Épargne disponible :</span>
                        <span class="balance-amount">${savingsAccount.balance.toFixed(2)}€</span>
                    </div>
                </div>
                
                <div class="form-group">
                    <label>Montant à retirer (€)</label>
                    <div class="slider-container">
                        <input type="range" id="withdrawAmount" min="1" max="${maxAmount}" step="1" value="10" class="slider" 
                               oninput="app.updateSliderValue('withdrawAmount', this.value)" ${maxAmount < 1 ? 'disabled' : ''}>
                        <div class="slider-value">
                            <span id="withdrawAmountValue">10</span>€
                        </div>
                    </div>
                    ${maxAmount < 1 ? '<small style="color: #ff3b30;">Aucun montant disponible</small>' : ''}
                </div>
                
                <div class="form-group">
                    <label>Raison du retrait</label>
                    <input type="text" id="withdrawReason" placeholder="Ex: Achat livre scolaire" class="form-input" required>
                </div>
                
                <div class="modal-actions">
                    <button class="btn" onclick="app.closeModal()">Annuler</button>
                    <button class="btn btn-warning" onclick="app.withdrawFromSavings('${walletId}')" ${maxAmount < 1 ? 'disabled' : ''}>
                        💸 Retirer
                    </button>
                </div>
            `);
        } else {
            // Mode enfant : demande de retrait
            this.showModal(`
                <div class="modal-header">
                    <h2>💸 Demander un retrait</h2>
                    <p style="color: #666; font-size: 14px; margin: 8px 0 0 0;">
                        Demande de retrait depuis ton épargne
                    </p>
                </div>
                
                <div class="balance-info">
                    <div class="balance-row">
                        <span>Ton épargne :</span>
                        <span class="balance-amount">${savingsAccount.balance.toFixed(2)}€</span>
                    </div>
                </div>
                
                <div class="form-group">
                    <label>Montant souhaité (€)</label>
                    <div class="slider-container">
                        <input type="range" id="requestAmount" min="1" max="${maxAmount}" step="1" value="10" class="slider" 
                               oninput="app.updateSliderValue('requestAmount', this.value)" ${maxAmount < 1 ? 'disabled' : ''}>
                        <div class="slider-value">
                            <span id="requestAmountValue">10</span>€
                        </div>
                    </div>
                </div>
                
                <div class="form-group">
                    <label>Pourquoi as-tu besoin de cet argent ?</label>
                    <textarea id="requestJustification" placeholder="Explique à tes parents pourquoi tu veux retirer cet argent de ton épargne..." 
                              class="form-textarea" rows="3" required></textarea>
                </div>
                
                <div class="educational-note">
                    💡 <strong>Rappel :</strong> L'épargne sert à économiser pour des projets importants. Réfléchis bien avant de retirer !
                </div>
                
                <div class="modal-actions">
                    <button class="btn" onclick="app.closeModal()">Annuler</button>
                    <button class="btn btn-warning" onclick="app.requestWithdrawal('${walletId}')" ${maxAmount < 1 ? 'disabled' : ''}>
                        📨 Envoyer la demande
                    </button>
                </div>
            `);
        }
    }

    withdrawFromSavings(walletId) {
        const wallet = this.wallets.find(w => w.id === walletId);
        const amount = parseFloat(document.getElementById('withdrawAmount').value);
        const reason = document.getElementById('withdrawReason').value.trim();
        
        if (!wallet || !amount || amount <= 0 || amount > wallet.savingsAccount.balance || !reason) {
            this.showNotification('❌ Informations invalides');
            return;
        }
        
        // Effectuer le retrait
        wallet.savingsAccount.balance -= amount;
        wallet.balance += amount;
        
        // Ajouter la transaction d'épargne
        const savingsTransaction = {
            id: Date.now().toString() + '_savings',
            type: 'withdrawal',
            amount: -amount,
            date: new Date().toISOString(),
            description: `Retrait: ${reason}`,
            status: 'completed'
        };
        
        wallet.savingsAccount.transactions.unshift(savingsTransaction);
        
        // Ajouter la transaction au portefeuille principal
        const walletTransaction = {
            id: Date.now().toString(),
            amount: amount,
            type: 'savings_withdrawal',
            description: `Retrait épargne: ${reason}`,
            date: new Date().toISOString()
        };
        
        if (!wallet.transactions) wallet.transactions = [];
        wallet.transactions.unshift(walletTransaction);
        
        this.saveData();
        this.closeModal();
        this.render();
        this.showNotification(`💸 ${amount.toFixed(2)}€ retirés de l'épargne`);
    }

    requestWithdrawal(walletId) {
        const wallet = this.wallets.find(w => w.id === walletId);
        const amount = parseFloat(document.getElementById('requestAmount').value);
        const justification = document.getElementById('requestJustification').value.trim();
        
        if (!wallet || !amount || amount <= 0 || amount > wallet.savingsAccount.balance || !justification) {
            this.showNotification('❌ Veuillez remplir tous les champs');
            return;
        }
        
        // Créer la demande de retrait
        const withdrawalRequest = {
            id: Date.now().toString() + '_request',
            type: 'withdrawal_request',
            amount: amount,
            date: new Date().toISOString(),
            description: `Demande de retrait: ${justification}`,
            status: 'pending',
            justification: justification
        };
        
        wallet.savingsAccount.transactions.unshift(withdrawalRequest);
        
        this.saveData();
        this.closeModal();
        this.render();
        this.showNotification('📨 Demande envoyée ! Tes parents vont la recevoir.');
    }

    showSavingsSettingsModal(walletId) {
        const wallet = this.wallets.find(w => w.id === walletId);
        if (!wallet || !wallet.savingsAccount) return;
        
        const savings = wallet.savingsAccount;
        
        this.showModal(`
            <div class="modal-header">
                <h2>⚙️ Paramètres d'épargne</h2>
                <p style="color: #666; font-size: 14px; margin: 8px 0 0 0;">
                    Configuration pour ${wallet.childName}
                </p>
            </div>
            
            <div class="form-group">
                <label>Nom du compte d'épargne</label>
                <input type="text" id="savingsName" value="${savings.name}" class="form-input" placeholder="Ex: Épargne vélo">
            </div>
            
            <div class="form-group">
                <label>Taux d'intérêt (%)</label>
                <div class="slider-container">
                    <input type="range" id="interestRate" min="0.1" max="10" step="0.1" value="${savings.interestRate}" class="slider" 
                           oninput="app.updateSliderValue('interestRate', this.value)">
                    <div class="slider-value">
                        <span id="interestRateValue">${savings.interestRate}</span>%
                    </div>
                </div>
                <small style="color: #666; font-size: 12px;">
                    Recommandé : 1-3% pour un apprentissage réaliste
                </small>
            </div>
            
            <div class="form-group">
                <label>Fréquence des intérêts</label>
                <select id="interestFrequency" class="form-input">
                    <option value="weekly" ${savings.frequency === 'weekly' ? 'selected' : ''}>Hebdomadaire</option>
                    <option value="monthly" ${savings.frequency === 'monthly' ? 'selected' : ''}>Mensuelle</option>
                </select>
            </div>
            
            <div class="form-group">
                <label>Type d'intérêts</label>
                <select id="interestType" class="form-input">
                    <option value="simple" ${savings.interestType === 'simple' ? 'selected' : ''}>Intérêts simples</option>
                    <option value="compound" ${savings.interestType === 'compound' ? 'selected' : ''}>Intérêts composés</option>
                </select>
                <small style="color: #666; font-size: 12px;">
                    Composés : les intérêts génèrent eux-mêmes des intérêts
                </small>
            </div>
            
            <div class="form-group">
                <label>Plafond d'épargne (optionnel)</label>
                <input type="number" id="maxBalance" value="${savings.maxBalance || ''}" class="form-input" 
                       placeholder="Ex: 500" min="0" step="10">
                <small style="color: #666; font-size: 12px;">
                    Laissez vide pour aucune limite
                </small>
            </div>
            
            <div class="interest-simulation">
                <h4>💡 Simulation</h4>
                <div class="simulation-info">
                    Avec ${savings.balance.toFixed(2)}€ à ${savings.interestRate}% ${savings.frequency === 'monthly' ? 'par mois' : 'par semaine'} :
                    <br><strong>Gain prévu : +${this.calculateProjectedInterest(savings).toFixed(2)}€</strong>
                </div>
            </div>
            
            <div class="modal-actions">
                <button class="btn" onclick="app.closeModal()">Annuler</button>
                <button class="btn btn-primary" onclick="app.updateSavingsSettings('${walletId}')">
                    💾 Sauvegarder
                </button>
            </div>
        `);
    }

    updateSavingsSettings(walletId) {
        const wallet = this.wallets.find(w => w.id === walletId);
        if (!wallet || !wallet.savingsAccount) return;
        
        const name = document.getElementById('savingsName').value.trim();
        const rate = parseFloat(document.getElementById('interestRate').value);
        const frequency = document.getElementById('interestFrequency').value;
        const type = document.getElementById('interestType').value;
        const maxBalance = document.getElementById('maxBalance').value;
        
        if (!name || rate < 0.1 || rate > 10) {
            this.showNotification('❌ Paramètres invalides');
            return;
        }
        
        // Mettre à jour les paramètres
        wallet.savingsAccount.name = name;
        wallet.savingsAccount.interestRate = rate;
        wallet.savingsAccount.frequency = frequency;
        wallet.savingsAccount.interestType = type;
        wallet.savingsAccount.maxBalance = maxBalance ? parseFloat(maxBalance) : null;
        
        this.saveData();
        this.closeModal();
        this.render();
        this.showNotification(`⚙️ Paramètres d'épargne mis à jour pour ${wallet.childName}`);
    }

    calculateAllInterests() {
        let totalInterestApplied = 0;
        let accountsProcessed = 0;
        
        this.wallets.forEach(wallet => {
            if (wallet.savingsAccount && wallet.savingsAccount.isActive && wallet.savingsAccount.balance > 0) {
                const interest = this.calculateProjectedInterest(wallet.savingsAccount);
                
                if (interest > 0) {
                    // Appliquer les intérêts
                    wallet.savingsAccount.balance += interest;
                    wallet.savingsAccount.lastInterestDate = new Date().toISOString();
                    
                    // Ajouter la transaction d'intérêts
                    const interestTransaction = {
                        id: Date.now().toString() + '_interest_' + Math.random().toString(36).substr(2, 5),
                        type: 'interest',
                        amount: interest,
                        date: new Date().toISOString(),
                        description: `Intérêts ${wallet.savingsAccount.frequency === 'monthly' ? 'mensuels' : 'hebdomadaires'} (${wallet.savingsAccount.interestRate}%)`,
                        status: 'completed',
                        interestDetails: {
                            rate: wallet.savingsAccount.interestRate,
                            period: wallet.savingsAccount.frequency,
                            principal: wallet.savingsAccount.balance - interest
                        }
                    };
                    
                    wallet.savingsAccount.transactions.unshift(interestTransaction);
                    
                    totalInterestApplied += interest;
                    accountsProcessed++;
                }
            }
        });
        
        if (accountsProcessed > 0) {
            this.saveData();
            this.render();
            this.showNotification(`📈 Intérêts calculés ! +${totalInterestApplied.toFixed(2)}€ sur ${accountsProcessed} compte(s)`);
        } else {
            this.showNotification('ℹ️ Aucun compte d\'épargne actif avec solde');
        }
    }

    showSavingsHistory(walletId) {
        const wallet = this.wallets.find(w => w.id === walletId);
        if (!wallet || !wallet.savingsAccount) return;
        
        const transactions = wallet.savingsAccount.transactions || [];
        
        this.showModal(`
            <div class="modal-header">
                <h2>📊 Historique d'épargne</h2>
                <p style="color: #666; font-size: 14px; margin: 8px 0 0 0;">
                    ${wallet.childName} - ${wallet.savingsAccount.name}
                </p>
            </div>
            
            <div class="savings-history-content">
                ${transactions.length === 0 ? `
                    <div class="empty-history">
                        <p>📭 Aucune transaction d'épargne</p>
                    </div>
                ` : `
                    <div class="history-stats">
                        <div class="stat-item">
                            <span class="stat-number">${transactions.filter(t => t.type === 'deposit').length}</span>
                            <span class="stat-label">Dépôts</span>
                        </div>
                        <div class="stat-item">
                            <span class="stat-number">${transactions.filter(t => t.type === 'interest').length}</span>
                            <span class="stat-label">Intérêts</span>
                        </div>
                        <div class="stat-item">
                            <span class="stat-number">${transactions.filter(t => t.type === 'withdrawal').length}</span>
                            <span class="stat-label">Retraits</span>
                        </div>
                    </div>
                    
                    <div class="history-list">
                        ${transactions.map(transaction => {
                            let icon = '💰';
                            let typeLabel = '';
                            let statusBadge = '';
                            
                            switch(transaction.type) {
                                case 'deposit':
                                    icon = '📥';
                                    typeLabel = 'Dépôt';
                                    break;
                                case 'withdrawal':
                                    icon = '📤';
                                    typeLabel = 'Retrait';
                                    break;
                                case 'interest':
                                    icon = '📈';
                                    typeLabel = 'Intérêts';
                                    break;
                                case 'withdrawal_request':
                                    icon = '❓';
                                    typeLabel = 'Demande';
                                    if (transaction.status === 'pending') {
                                        statusBadge = '<span class="status-badge pending">En attente</span>';
                                    }
                                    break;
                            }
                            
                            return `
                                <div class="history-item">
                                    <div class="history-info">
                                        <div class="history-header">
                                            <span class="history-icon">${icon}</span>
                                            <span class="history-type">${typeLabel}</span>
                                            ${statusBadge}
                                        </div>
                                        <div class="history-description">${transaction.description}</div>
                                        <div class="history-date">${new Date(transaction.date).toLocaleDateString('fr-FR')} à ${new Date(transaction.date).toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'})}</div>
                                        ${transaction.interestDetails ? `
                                            <div class="interest-details">
                                                Taux: ${transaction.interestDetails.rate}% • Principal: ${transaction.interestDetails.principal.toFixed(2)}€
                                            </div>
                                        ` : ''}
                                    </div>
                                    <div class="history-amount ${transaction.amount >= 0 ? 'positive' : 'negative'}">
                                        ${transaction.amount >= 0 ? '+' : ''}${transaction.amount.toFixed(2)}€
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                `}
            </div>
            
            <div class="modal-actions">
                <button class="btn btn-primary" onclick="app.closeModal()">Fermer</button>
            </div>
        `);
    }

    showCreateSavingsModal() {
        if (this.wallets.length === 0) {
            this.showNotification('❌ Créez d\'abord un portefeuille');
            return;
        }
        
        this.showModal(`
            <div class="modal-header">
                <h2>🏦 Nouveau compte d'épargne</h2>
                <p style="color: #666; font-size: 14px; margin: 8px 0 0 0;">
                    Créer un compte d'épargne pour apprendre la valeur de l'argent
                </p>
            </div>
            
            <div class="form-group">
                <label>Sélectionner l'enfant</label>
                <select id="targetWallet" class="form-input">
                    ${this.wallets.map(wallet => `
                        <option value="${wallet.id}">${wallet.childName}</option>
                    `).join('')}
                </select>
            </div>
            
            <div class="form-group">
                <label>Nom du compte d'épargne</label>
                <input type="text" id="newSavingsName" class="form-input" placeholder="Ex: Épargne vélo, Épargne vacances..." value="Mon épargne">
            </div>
            
            <div class="form-group">
                <label>Taux d'intérêt initial (%)</label>
                <div class="slider-container">
                    <input type="range" id="newInterestRate" min="0.1" max="10" step="0.1" value="2" class="slider" 
                           oninput="app.updateSliderValue('newInterestRate', this.value)">
                    <div class="slider-value">
                        <span id="newInterestRateValue">2</span>%
                    </div>
                </div>
                <small style="color: #666; font-size: 12px;">
                    Recommandé : 1-3% pour un apprentissage réaliste
                </small>
            </div>
            
            <div class="form-group">
                <label>Fréquence des intérêts</label>
                <select id="newInterestFrequency" class="form-input">
                    <option value="monthly">Mensuelle (recommandé)</option>
                    <option value="weekly">Hebdomadaire</option>
                </select>
            </div>
            
            <div class="form-group">
                <label>Type d'intérêts</label>
                <select id="newInterestType" class="form-input">
                    <option value="compound">Intérêts composés (recommandé)</option>
                    <option value="simple">Intérêts simples</option>
                </select>
                <small style="color: #666; font-size: 12px;">
                    Composés : les intérêts génèrent eux-mêmes des intérêts (plus éducatif)
                </small>
            </div>
            
            <div class="educational-info">
                <h4>💡 Pourquoi créer un compte d'épargne ?</h4>
                <ul style="margin: 8px 0; padding-left: 20px; color: #666; font-size: 14px;">
                    <li>Apprendre que l'argent peut "travailler" et grandir</li>
                    <li>Développer la patience et la discipline financière</li>
                    <li>Comprendre les concepts d'intérêts et de croissance</li>
                    <li>Motiver l'épargne pour des projets à long terme</li>
                </ul>
            </div>
            
            <div class="modal-actions">
                <button class="btn" onclick="app.closeModal()">Annuler</button>
                <button class="btn btn-primary" onclick="app.createSavingsAccount()">
                    🏦 Créer le compte
                </button>
            </div>
        `);
    }

    createSavingsAccount() {
        const walletId = document.getElementById('targetWallet').value;
        const name = document.getElementById('newSavingsName').value.trim();
        const rate = parseFloat(document.getElementById('newInterestRate').value);
        const frequency = document.getElementById('newInterestFrequency').value;
        const type = document.getElementById('newInterestType').value;
        
        const wallet = this.wallets.find(w => w.id === walletId);
        
        if (!wallet || !name || rate < 0.1 || rate > 10) {
            this.showNotification('❌ Paramètres invalides');
            return;
        }
        
        // Créer le nouveau compte d'épargne (remplacer l'existant)
        wallet.savingsAccount = {
            id: 'savings_' + walletId + '_' + Date.now(),
            name: name,
            balance: 0.00,
            interestRate: rate,
            interestType: type,
            frequency: frequency,
            isActive: true, // Actif par défaut lors de la création
            maxBalance: null,
            createdDate: new Date().toISOString(),
            lastInterestDate: new Date().toISOString(),
            transactions: []
        };
        
        this.saveData();
        this.closeModal();
        this.render();
        this.showNotification(`🏦 Compte d'épargne "${name}" créé pour ${wallet.childName} !`);
    }

    showPendingRequestsModal(walletId) {
        const wallet = this.wallets.find(w => w.id === walletId);
        if (!wallet || !wallet.savingsAccount) return;
        
        const pendingRequests = (wallet.savingsAccount.transactions || [])
            .filter(t => t.type === 'withdrawal_request' && t.status === 'pending');
        
        if (pendingRequests.length === 0) {
            this.showNotification('ℹ️ Aucune demande en attente');
            return;
        }
        
        this.showModal(`
            <div class="modal-header">
                <h2>📋 Demandes de retrait</h2>
                <p style="color: #666; font-size: 14px; margin: 8px 0 0 0;">
                    ${wallet.childName} - ${pendingRequests.length} demande(s) en attente
                </p>
            </div>
            
            <div class="pending-requests-content">
                ${pendingRequests.map(request => `
                    <div class="request-card" data-request-id="${request.id}">
                        <div class="request-header">
                            <div class="request-info">
                                <h4>💸 Demande de retrait</h4>
                                <div class="request-amount">${request.amount.toFixed(2)}€</div>
                            </div>
                            <div class="request-date">
                                ${new Date(request.date).toLocaleDateString('fr-FR')} à ${new Date(request.date).toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'})}
                            </div>
                        </div>
                        
                        <div class="request-justification">
                            <strong>Justification de ${wallet.childName} :</strong>
                            <p>"${request.justification}"</p>
                        </div>
                        
                        <div class="request-context">
                            <div class="context-item">
                                <span class="context-label">Épargne actuelle :</span>
                                <span class="context-value">${wallet.savingsAccount.balance.toFixed(2)}€</span>
                            </div>
                            <div class="context-item">
                                <span class="context-label">Après retrait :</span>
                                <span class="context-value">${(wallet.savingsAccount.balance - request.amount).toFixed(2)}€</span>
                            </div>
                        </div>
                        
                        <div class="request-actions">
                            <button class="btn btn-success" onclick="app.approveWithdrawalRequest('${wallet.id}', '${request.id}')">
                                ✅ Approuver
                            </button>
                            <button class="btn btn-warning" onclick="app.showRejectRequestModal('${wallet.id}', '${request.id}')">
                                ❌ Refuser
                            </button>
                        </div>
                    </div>
                `).join('')}
            </div>
            
            <div class="modal-actions">
                <button class="btn btn-primary" onclick="app.closeModal()">Fermer</button>
            </div>
        `);
    }

    approveWithdrawalRequest(walletId, requestId) {
        const wallet = this.wallets.find(w => w.id === walletId);
        if (!wallet || !wallet.savingsAccount) return;
        
        const requestIndex = wallet.savingsAccount.transactions.findIndex(t => t.id === requestId);
        if (requestIndex === -1) return;
        
        const request = wallet.savingsAccount.transactions[requestIndex];
        const amount = request.amount;
        
        // Vérifier que le montant est toujours disponible
        if (amount > wallet.savingsAccount.balance) {
            this.showNotification('❌ Solde d\'épargne insuffisant');
            return;
        }
        
        // Effectuer le retrait
        wallet.savingsAccount.balance -= amount;
        wallet.balance += amount;
        
        // Marquer la demande comme approuvée
        request.status = 'approved';
        request.approvedDate = new Date().toISOString();
        
        // Ajouter la transaction de retrait effective
        const withdrawalTransaction = {
            id: Date.now().toString() + '_approved_withdrawal',
            type: 'withdrawal',
            amount: -amount,
            date: new Date().toISOString(),
            description: `Retrait approuvé: ${request.justification}`,
            status: 'completed',
            approvedBy: 'parent'
        };
        
        wallet.savingsAccount.transactions.unshift(withdrawalTransaction);
        
        // Ajouter la transaction au portefeuille principal
        const walletTransaction = {
            id: Date.now().toString(),
            amount: amount,
            type: 'savings_withdrawal',
            description: `Retrait épargne approuvé: ${request.justification}`,
            date: new Date().toISOString()
        };
        
        if (!wallet.transactions) wallet.transactions = [];
        wallet.transactions.unshift(walletTransaction);
        
        this.saveData();
        this.closeModal();
        this.render();
        this.showNotification(`✅ Retrait de ${amount.toFixed(2)}€ approuvé pour ${wallet.childName}`);
    }

    showRejectRequestModal(walletId, requestId) {
        const wallet = this.wallets.find(w => w.id === walletId);
        if (!wallet || !wallet.savingsAccount) return;
        
        const request = wallet.savingsAccount.transactions.find(t => t.id === requestId);
        if (!request) return;
        
        this.showModal(`
            <div class="modal-header">
                <h2>❌ Refuser la demande</h2>
                <p style="color: #666; font-size: 14px; margin: 8px 0 0 0;">
                    Demande de ${wallet.childName} pour ${request.amount.toFixed(2)}€
                </p>
            </div>
            
            <div class="rejection-info">
                <div class="original-request">
                    <strong>Justification de ${wallet.childName} :</strong>
                    <p>"${request.justification}"</p>
                </div>
            </div>
            
            <div class="form-group">
                <label>Expliquez à ${wallet.childName} pourquoi vous refusez cette demande</label>
                <textarea id="rejectionReason" class="form-textarea" rows="3" 
                          placeholder="Ex: Cette dépense n'est pas nécessaire maintenant. Essaie d'économiser encore un peu pour ton objectif principal..." required></textarea>
                <small style="color: #666; font-size: 12px;">
                    Votre explication aidera ${wallet.childName} à mieux comprendre l'épargne
                </small>
            </div>
            
            <div class="educational-tip">
                <h4>💡 Conseils pour refuser une demande</h4>
                <ul style="font-size: 14px; color: #666; margin: 8px 0; padding-left: 20px;">
                    <li>Expliquez le "pourquoi" de manière constructive</li>
                    <li>Proposez une alternative ou un délai</li>
                    <li>Rappelez l'objectif d'épargne principal</li>
                    <li>Encouragez la patience et la persévérance</li>
                </ul>
            </div>
            
            <div class="modal-actions">
                <button class="btn" onclick="app.closeModal()">Annuler</button>
                <button class="btn btn-danger" onclick="app.rejectWithdrawalRequest('${walletId}', '${requestId}')">
                    ❌ Confirmer le refus
                </button>
            </div>
        `);
    }

    rejectWithdrawalRequest(walletId, requestId) {
        const wallet = this.wallets.find(w => w.id === walletId);
        const rejectionReason = document.getElementById('rejectionReason').value.trim();
        
        if (!wallet || !wallet.savingsAccount || !rejectionReason) {
            this.showNotification('❌ Veuillez expliquer le refus');
            return;
        }
        
        const requestIndex = wallet.savingsAccount.transactions.findIndex(t => t.id === requestId);
        if (requestIndex === -1) return;
        
        const request = wallet.savingsAccount.transactions[requestIndex];
        
        // Marquer la demande comme refusée
        request.status = 'rejected';
        request.rejectedDate = new Date().toISOString();
        request.rejectionReason = rejectionReason;
        
        this.saveData();
        this.closeModal();
        this.render();
        this.showNotification(`❌ Demande de retrait refusée. ${wallet.childName} recevra votre explication.`);
    }

    renderSettings() {
        return `
            <div class="settings-container">
                <h2>⚙️ Réglages</h2>

                ${this.wallets.length > 0 ? `
                    <div class="settings-section">
                        <h3>📋 Tâches mensuelles automatiques</h3>
                        <p style="color: #666; font-size: 14px; margin-bottom: 16px;">
                            Chaque mois, des tâches adaptées à l'âge sont automatiquement créées. Vous pouvez les personnaliser.
                        </p>
                        ${this.wallets.map(wallet => {
                            const ageCategory = this.getAgeCategory(wallet.monthlyAllocation);
                            const ageCategoryText = {
                                'young': '6-10 ans (tâches simples)',
                                'teen': '11-14 ans (tâches intermédiaires)', 
                                'older': '15+ ans (tâches avancées)'
                            };
                            const monthlyTasks = (wallet.tasks || []).filter(t => t.isMonthlyDefault && !t.completed);
                            const completedMonthlyTasks = (wallet.tasks || []).filter(t => t.isMonthlyDefault && t.completed);
                            const totalEarned = completedMonthlyTasks.reduce((sum, t) => sum + t.reward, 0);
                            
                            return `
                                <div class="setting-item monthly-tasks-item">
                                    <div class="monthly-tasks-info">
                                        <label>${wallet.childName}</label>
                                        <div class="monthly-tasks-details">
                                            <span class="age-category">${ageCategoryText[ageCategory]}</span>
                                            <div class="monthly-progress">
                                                ${monthlyTasks.length} tâches disponibles • ${completedMonthlyTasks.length} terminées • ${totalEarned.toFixed(2)}€ gagnés ce mois
                                            </div>
                                        </div>
                                    </div>
                                    <div class="monthly-tasks-actions">
                                        <button class="btn btn-primary btn-small" onclick="app.showMonthlyTasksModal('${wallet.id}')">
                                            📋 Voir les tâches
                                        </button>
                                        <button class="btn btn-secondary btn-small" onclick="app.showTaskSelectionModal('${wallet.id}')">
                                            ⚙️ Personnaliser
                                        </button>
                                        <button class="btn btn-secondary btn-small" onclick="app.regenerateMonthlyTasks('${wallet.id}')">
                                            🔄 Régénérer
                                        </button>
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>

                    <div class="settings-section">
                        <h3>💰 Allocations mensuelles</h3>
                        <p style="color: #666; font-size: 14px; margin-bottom: 16px;">
                            Personnalisez l'allocation mensuelle pour chaque enfant selon son âge et ses besoins.
                        </p>
                        ${this.wallets.map(wallet => `
                            <div class="setting-item allocation-item">
                                <div class="allocation-info">
                                    <label>${wallet.childName}</label>
                                    <span class="current-allocation">${(wallet.monthlyAllocation || 20).toFixed(2)}€/mois</span>
                                </div>
                                <button class="btn btn-primary btn-small" onclick="app.showEditAllocationModal('${wallet.id}')">
                                    Modifier
                                </button>
                            </div>
                        `).join('')}
                    </div>

                    <div class="settings-section">
                        <h3>👥 Gestion des portefeuilles</h3>
                        <p style="color: #666; font-size: 14px; margin-bottom: 16px;">
                            Gérez les portefeuilles de vos enfants. La suppression est définitive.
                        </p>
                        ${this.wallets.map(wallet => {
                            const totalTransactions = (wallet.transactions || []).length;
                            const totalTasks = (wallet.tasks || []).filter(t => t.completed).length;
                            const totalGoals = (wallet.goals || []).length;
                            
                            return `
                                <div class="setting-item wallet-management-item">
                                    <div class="wallet-management-info">
                                        <label>${wallet.childName}</label>
                                        <div class="wallet-stats">
                                            ${wallet.balance.toFixed(2)}€ • ${totalTransactions} transactions • ${totalTasks} tâches • ${totalGoals} objectifs
                                        </div>
                                    </div>
                                    <button class="btn btn-danger btn-small" onclick="app.showDeleteWalletModal('${wallet.id}')">
                                        🗑️ Supprimer
                                    </button>
                                </div>
                            `;
                        }).join('')}
                    </div>
                ` : ''}

                <div class="settings-section">
                    <h3>🔒 Sécurité</h3>
                    <div class="setting-item">
                        <label>Code PIN parental</label>
                        <button class="btn ${this.parentPin ? 'btn-danger' : 'btn-primary'}" 
                                onclick="app.${this.parentPin ? 'removeParentPin' : 'setParentPin'}()">
                            ${this.parentPin ? 'Supprimer le PIN' : 'Définir un PIN'}
                        </button>
                    </div>
                    ${this.parentPin ? `
                        <div class="setting-item">
                            <label>PIN actuel défini</label>
                            <span style="color: #34C759; font-weight: 600;">✅ Actif</span>
                        </div>
                    ` : `
                        <div class="setting-item">
                            <label>Aucun PIN défini</label>
                            <span style="color: #FF3B30; font-weight: 600;">⚠️ Mode parent libre</span>
                        </div>
                    `}
                </div>

                ${this.syncService && window.KidsWalletConfig && window.KidsWalletConfig.syncEnabled ? `
                    <div class="settings-section">
                        <h3>🔄 Synchronisation</h3>
                        <div class="setting-item">
                            <button class="btn btn-primary" onclick="app.showSyncModal()">📱 Gérer la synchronisation</button>
                        </div>
                    </div>
                ` : ''}

                <div class="settings-section">
                    <h3>📊 Données</h3>
                    <div class="setting-item">
                        <button class="btn btn-danger" onclick="app.resetAllData()">🗑️ Réinitialiser tout</button>
                    </div>
                </div>
            </div>
        `;
    }

    // Navigation methods
    setView(view) {
        // Animation de transition
        const mainContent = document.getElementById('mainContent');
        mainContent.style.opacity = '0.7';
        mainContent.style.transform = 'translateY(10px)';
        
        setTimeout(() => {
            this.currentView = view;
            this.render();
            
            // Animation d'entrée
            setTimeout(() => {
                mainContent.style.opacity = '1';
                mainContent.style.transform = 'translateY(0)';
            }, 50);
        }, 150);
        
        // Feedback haptique
        if (navigator.vibrate) {
            navigator.vibrate(30);
        }
    }

    // Centrer l'élément actif dans le carousel de navigation
    centerActiveCarouselItem() {
        const carousel = document.getElementById('navCarousel');
        const activeItem = carousel?.querySelector('.nav-carousel-item.active');
        
        if (carousel && activeItem) {
            const carouselRect = carousel.getBoundingClientRect();
            const itemRect = activeItem.getBoundingClientRect();
            
            const scrollLeft = activeItem.offsetLeft - (carouselRect.width / 2) + (itemRect.width / 2);
            
            carousel.scrollTo({
                left: scrollLeft,
                behavior: 'smooth'
            });
        }
    }

    // Navigation dans la roue
    navigateWheel(direction) {
        const menuItems = ['wallets', 'savings', 'goals', 'tasks'];
        if (this.currentMode === 'parent') {
            menuItems.push('settings');
        }
        
        const currentIndex = menuItems.indexOf(this.currentView);
        let newIndex = currentIndex + direction;
        
        // Boucle circulaire
        if (newIndex < 0) newIndex = menuItems.length - 1;
        if (newIndex >= menuItems.length) newIndex = 0;
        
        this.setView(menuItems[newIndex]);
    }

    // Méthodes de navigation spécifiques
    goToTasks() {
        // S'assurer qu'on n'est pas dans une vue détaillée
        this.currentWallet = null;
        this.setView('tasks');
    }

    goToGoals() {
        // S'assurer qu'on n'est pas dans une vue détaillée
        this.currentWallet = null;
        this.setView('goals');
    }

    goToWalletTransactions(walletId) {
        // Aller directement au détail du portefeuille
        this.currentWallet = null; // Reset d'abord
        this.selectWallet(walletId);
    }

    selectWallet(walletId) {
        this.currentWallet = this.wallets.find(w => w.id === walletId);
        this.render();
    }

    goBack() {
        this.currentWallet = null;
        this.render();
    }

    bindWalletEvents() {
        // Events are bound via onclick in HTML for simplicity
    }

    // Modal methods
    showCreateWalletModal() {
        this.showModal(`
            <div class="modal-header">
                <h2>Créer un porte‑monnaie</h2>
            </div>
            <div class="form-group">
                <label>Nom de l'enfant</label>
                <input type="text" id="childName" placeholder="Entrez le nom">
            </div>
            <div class="form-group">
                <label>Allocation mensuelle (€)</label>
                <div class="slider-container">
                    <input type="range" id="monthlyAllocation" min="5" max="100" step="5" value="20" class="slider" oninput="app.updateSliderValue('monthlyAllocation', this.value)">
                    <div class="slider-value">
                        <span id="monthlyAllocationValue">20</span>€
                    </div>
                </div>
                <small style="color: #666; font-size: 12px;">Montant automatiquement ajouté chaque mois</small>
            </div>
            <div class="modal-actions">
                <button class="btn" onclick="app.closeModal()">Annuler</button>
                <button class="btn btn-primary" onclick="app.createWallet()">Créer</button>
            </div>
        `);
    }

    showCreateGoalModal() {
        this.showModal(`
            <div class="modal-header">
                <h2>🎯 Nouvel objectif</h2>
            </div>
            <div class="form-group">
                <label>Nom de l'objectif</label>
                <input type="text" id="goalName" placeholder="Ex: Nouveau vélo">
            </div>
            <div class="form-group">
                <label>Montant à économiser (€)</label>
                <div class="slider-container">
                    <input type="range" id="goalAmount" min="5" max="500" step="5" value="50" class="slider" oninput="app.updateSliderValue('goalAmount', this.value)">
                    <div class="slider-value">
                        <span id="goalAmountValue">50</span>€
                    </div>
                </div>
            </div>
            <div class="form-group">
                <label>Emoji</label>
                <input type="text" id="goalEmoji" placeholder="🚲" maxlength="2">
            </div>
            <div class="form-group">
                <label>Description (optionnel)</label>
                <input type="text" id="goalDescription" placeholder="Pour aller à l'école">
            </div>
            <div class="modal-actions">
                <button class="btn" onclick="app.closeModal()">Annuler</button>
                <button class="btn btn-primary" onclick="app.createGoal()">Créer</button>
            </div>
        `);
    }

    showCreateTaskModal() {
        // Toujours afficher le formulaire complet avec sélection de portefeuille
        this.showModal(`
            <div class="modal-header">
                <h2>✅ Nouvelle tâche</h2>
            </div>
            <div class="form-group">
                <label>Portefeuille *</label>
                <select id="taskWallet">
                    <option value="global">Tous les portefeuilles</option>
                    ${this.wallets.map(w => `<option value="${w.id}">${w.childName}</option>`).join('')}
                </select>
            </div>
            <div class="form-group">
                <label>Nom de la tâche *</label>
                <input type="text" id="taskName" placeholder="Ex: Ranger sa chambre">
            </div>
            <div class="form-group">
                <label>Description (optionnel)</label>
                <input type="text" id="taskDescription" placeholder="Détails de la tâche">
            </div>
            <div class="form-group">
                <label>Récompense (€) *</label>
                <div class="slider-container">
                    <input type="range" id="taskReward" min="0.5" max="5" step="0.5" value="1" class="slider" oninput="app.updateSliderValue('taskReward', this.value)">
                    <div class="slider-value">
                        <span id="taskRewardValue">1,00</span>€
                    </div>
                </div>
            </div>
            <div class="form-group">
                <label>Emoji</label>
                <input type="text" id="taskEmoji" placeholder="🧹" maxlength="2">
            </div>
            <div class="modal-actions">
                <button class="btn" onclick="app.closeModal()">Annuler</button>
                <button class="btn btn-primary" onclick="app.createTask()">Créer</button>
            </div>
        `);
    }

    showAddFundsModal() {
        this.showModal(`
            <div class="modal-header">
                <h2>Ajouter des fonds</h2>
            </div>
            <div class="form-group">
                <label>Montant (€)</label>
                <input type="number" id="amount" placeholder="0.00" step="0.50" min="0.50">
            </div>
            <div class="form-group">
                <label>Description</label>
                <input type="text" id="description" placeholder="Raison de l'ajout">
            </div>
            <div class="modal-actions">
                <button class="btn" onclick="app.closeModal()">Annuler</button>
                <button class="btn btn-success" onclick="app.addFunds()">Ajouter</button>
            </div>
        `);
    }

    showDeductFundsModal() {
        this.showModal(`
            <div class="modal-header">
                <h2>Retirer des fonds</h2>
            </div>
            <div class="form-group">
                <label>Montant (€)</label>
                <input type="number" id="amount" placeholder="0.00" step="0.50" min="0.50" max="${this.currentWallet.balance}">
            </div>
            <div class="form-group">
                <label>Description</label>
                <input type="text" id="description" placeholder="Raison du retrait">
            </div>
            <div class="modal-actions">
                <button class="btn" onclick="app.closeModal()">Annuler</button>
                <button class="btn btn-danger" onclick="app.deductFunds()">Retirer</button>
            </div>
        `);
    }

    showAllTransactions() {
        const wallet = this.currentWallet;
        const transactions = wallet.transactions || [];
        
        this.showModal(`
            <div class="modal-header">
                <h2>📊 Toutes les transactions</h2>
            </div>
            <div style="max-height: 400px; overflow-y: auto;">
                ${transactions.length === 0 ? `
                    <p style="text-align: center; color: #666;">Aucune transaction</p>
                ` : transactions.map(transaction => {
                    let icon = '💰';
                    let typeLabel = '';
                    
                    switch(transaction.type) {
                        case 'task':
                            icon = '✅';
                            typeLabel = 'Tâche';
                            break;
                        case 'allocation':
                            icon = '📅';
                            typeLabel = 'Allocation';
                            break;
                        case 'addition':
                            icon = '➕';
                            typeLabel = 'Ajout';
                            break;
                        case 'deduction':
                            icon = '➖';
                            typeLabel = 'Retrait';
                            break;
                        default:
                            icon = '💰';
                            typeLabel = 'Transaction';
                    }
                    
                    return `
                        <div class="transaction-item" style="margin-bottom: 8px; padding: 12px; background: #f8f9fa; border-radius: 8px;">
                            <div class="transaction-info">
                                <h4 style="margin: 0 0 4px 0;">${icon} ${transaction.description}</h4>
                                <div class="transaction-date" style="font-size: 12px;">
                                    ${typeLabel} • ${new Date(transaction.date).toLocaleDateString('fr-FR')} à ${new Date(transaction.date).toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'})}
                                </div>
                            </div>
                            <div class="transaction-amount ${transaction.amount >= 0 ? 'positive' : 'negative'}" style="font-weight: 600;">
                                ${transaction.amount >= 0 ? '+' : ''}${transaction.amount.toFixed(2)}€
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
            <div class="modal-actions">
                <button class="btn btn-primary" onclick="app.closeModal()">Fermer</button>
            </div>
        `);
    }

    showModal(content) {
        const modal = document.createElement('div');
        modal.className = 'modal show';
        modal.innerHTML = `
            <div class="modal-content">
                ${content}
            </div>
        `;
        document.body.appendChild(modal);
    }

    closeModal() {
        const modal = document.querySelector('.modal');
        if (modal) {
            modal.remove();
        }
    }

    // CRUD operations - Version sécurisée
    createWallet() {
        const childName = document.getElementById('childName').value;
        const monthlyAllocation = parseFloat(document.getElementById('monthlyAllocation').value) || 20.00;
        
        // Validation sécurisée du nom
        if (!this.security.validateChildName(childName)) {
            this.showNotification('❌ Nom invalide. Utilisez uniquement des lettres et espaces (1-50 caractères)');
            this.security.logSecurityEvent('wallet_creation_failed', { reason: 'invalid_name' });
            return;
        }

        // Validation du montant d'allocation
        if (!this.security.validateAmount(monthlyAllocation)) {
            this.showNotification('❌ Montant d\'allocation invalide (0-10000€)');
            this.security.logSecurityEvent('wallet_creation_failed', { reason: 'invalid_allocation' });
            return;
        }

        // Sanitiser le nom
        const sanitizedName = this.security.sanitizeInput(childName);

        const wallet = {
            id: Date.now().toString(),
            childName: sanitizedName,
            balance: 0,
            monthlyAllocation: monthlyAllocation,
            lastAllocation: null,
            lastTaskGeneration: null,
            transactions: [],
            goals: [],
            tasks: []
        };

        this.wallets.push(wallet);
        
        // Générer immédiatement les tâches mensuelles pour le nouveau portefeuille
        const monthlyTasks = this.generateMonthlyTasks(wallet);
        wallet.tasks.push(...monthlyTasks);
        wallet.lastTaskGeneration = new Date().toISOString();
        
        this.security.logSecurityEvent('wallet_created', { 
            walletId: wallet.id, 
            childName: sanitizedName 
        });
        
        this.saveData();
        this.closeModal();
        this.render();
        this.showNotification(`👶 Porte‑monnaie créé pour ${childName} avec ${monthlyAllocation}€/mois et ${monthlyTasks.length} tâches mensuelles !`);
    }

    createGoal() {
        const name = document.getElementById('goalName').value.trim();
        const amount = parseFloat(document.getElementById('goalAmount').value);
        const emoji = document.getElementById('goalEmoji').value.trim() || '🎯';
        const description = document.getElementById('goalDescription').value.trim();
        
        if (!name || !amount || amount <= 0) {
            this.showNotification('❌ Veuillez remplir tous les champs obligatoires');
            return;
        }

        const wallet = this.wallets[0];
        if (!wallet.goals) wallet.goals = [];
        
        const goal = {
            id: Date.now().toString(),
            name,
            amount,
            emoji,
            description,
            createdDate: new Date().toISOString()
        };

        wallet.goals.push(goal);
        this.saveData();
        this.closeModal();
        this.render();
        this.showNotification(`🎯 Objectif "${name}" créé !`);
    }

    createTask() {
        const walletId = document.getElementById('taskWallet').value;
        const name = document.getElementById('taskName').value.trim();
        const description = document.getElementById('taskDescription').value.trim();
        const reward = parseFloat(document.getElementById('taskReward').value);
        const emoji = document.getElementById('taskEmoji').value.trim() || '✅';
        
        if (!walletId || !name || !reward || reward <= 0) {
            this.showNotification('❌ Veuillez remplir tous les champs obligatoires');
            return;
        }

        const task = {
            id: Date.now().toString(),
            name,
            description,
            reward,
            emoji,
            completed: false,
            createdDate: new Date().toISOString(),
            isGlobal: walletId === 'global'
        };

        if (walletId === 'global') {
            // Tâche globale : ajouter à tous les portefeuilles
            this.wallets.forEach(wallet => {
                if (!wallet.tasks) wallet.tasks = [];
                wallet.tasks.push({
                    ...task,
                    id: Date.now().toString() + '_' + wallet.id // ID unique par portefeuille
                });
            });
            this.saveData();
            this.closeModal();
            this.render();
            this.showNotification(`✅ Tâche globale "${name}" créée pour tous les portefeuilles !`);
        } else {
            // Tâche spécifique à un portefeuille
            const wallet = this.wallets.find(w => w.id === walletId);
            if (!wallet) {
                this.showNotification('❌ Portefeuille introuvable');
                return;
            }

            if (!wallet.tasks) wallet.tasks = [];
            wallet.tasks.push(task);
            this.saveData();
            this.closeModal();
            this.render();
            this.showNotification(`✅ Tâche "${name}" créée pour ${wallet.childName} !`);
        }
    }

    requestTaskApproval(taskId) {
        // Trouver la tâche dans tous les portefeuilles
        let targetWallet = null;
        let targetTask = null;
        
        for (const wallet of this.wallets) {
            if (wallet.tasks) {
                const task = wallet.tasks.find(t => t.id === taskId);
                if (task) {
                    targetWallet = wallet;
                    targetTask = task;
                    break;
                }
            }
        }
        
        if (targetTask && !targetTask.completed && !targetTask.pendingApproval && targetWallet) {
            targetTask.pendingApproval = true;
            targetTask.requestedDate = new Date().toISOString();
            
            this.saveData();
            this.render();
            this.showNotification(`📝 Demande de validation envoyée pour "${targetTask.name}"`);
        }
    }

    approveTask(taskId) {
        // Trouver la tâche dans tous les portefeuilles
        let targetWallet = null;
        let targetTask = null;
        
        for (const wallet of this.wallets) {
            if (wallet.tasks) {
                const task = wallet.tasks.find(t => t.id === taskId);
                if (task) {
                    targetWallet = wallet;
                    targetTask = task;
                    break;
                }
            }
        }
        
        if (targetTask && targetTask.pendingApproval && !targetTask.completed && targetWallet) {
            targetTask.completed = true;
            targetTask.completedDate = new Date().toISOString();
            targetTask.pendingApproval = false;
            
            // Add reward to balance
            targetWallet.balance += targetTask.reward;
            
            // Add transaction to the correct wallet
            const transaction = {
                id: Date.now().toString(),
                amount: targetTask.reward,
                type: 'task',
                description: `Tâche validée: ${targetTask.name}`,
                date: new Date().toISOString()
            };
            
            if (!targetWallet.transactions) targetWallet.transactions = [];
            targetWallet.transactions.unshift(transaction);
            
            this.saveData();
            this.render();
            this.showNotification(`✅ Tâche validée ! +${targetTask.reward}€ pour ${targetWallet.childName}`);
            this.checkGoalsProgress();
        }
    }

    rejectTask(taskId) {
        // Trouver la tâche dans tous les portefeuilles
        let targetWallet = null;
        let targetTask = null;
        
        for (const wallet of this.wallets) {
            if (wallet.tasks) {
                const task = wallet.tasks.find(t => t.id === taskId);
                if (task) {
                    targetWallet = wallet;
                    targetTask = task;
                    break;
                }
            }
        }
        
        if (targetTask && targetTask.pendingApproval && !targetTask.completed && targetWallet) {
            targetTask.pendingApproval = false;
            delete targetTask.requestedDate;
            
            this.saveData();
            this.render();
            this.showNotification(`❌ Tâche "${targetTask.name}" rejetée - peut être refaite`);
        }
    }

    completeTask(taskId) {
        // Cette méthode est maintenant réservée aux parents uniquement
        if (this.currentMode !== 'parent') {
            this.showNotification('❌ Seuls les parents peuvent valider directement les tâches');
            return;
        }
        
        // Trouver la tâche dans tous les portefeuilles
        let targetWallet = null;
        let targetTask = null;
        
        for (const wallet of this.wallets) {
            if (wallet.tasks) {
                const task = wallet.tasks.find(t => t.id === taskId);
                if (task) {
                    targetWallet = wallet;
                    targetTask = task;
                    break;
                }
            }
        }
        
        if (targetTask && !targetTask.completed && targetWallet) {
            targetTask.completed = true;
            targetTask.completedDate = new Date().toISOString();
            targetTask.pendingApproval = false;
            
            // Add reward to balance
            targetWallet.balance += targetTask.reward;
            
            // Add transaction to the correct wallet
            const transaction = {
                id: Date.now().toString(),
                amount: targetTask.reward,
                type: 'task',
                description: `Tâche validée: ${targetTask.name}`,
                date: new Date().toISOString()
            };
            
            if (!targetWallet.transactions) targetWallet.transactions = [];
            targetWallet.transactions.unshift(transaction);
            
            this.saveData();
            this.render();
            this.showNotification(`🎉 Tâche validée ! +${targetTask.reward}€ pour ${targetWallet.childName}`);
            this.checkGoalsProgress();
        }
    }

    editTask(taskId) {
        // Trouver la tâche dans tous les portefeuilles
        let targetWallet = null;
        let targetTask = null;
        
        for (const wallet of this.wallets) {
            if (wallet.tasks) {
                const task = wallet.tasks.find(t => t.id === taskId);
                if (task) {
                    targetWallet = wallet;
                    targetTask = task;
                    break;
                }
            }
        }
        
        if (!targetTask) {
            this.showNotification('❌ Tâche introuvable');
            return;
        }
        
        // Afficher le modal d'édition avec les valeurs actuelles
        this.showModal(`
            <div class="modal-header">
                <h2>✏️ Modifier la tâche</h2>
            </div>
            <div class="form-group">
                <label>Nom de la tâche *</label>
                <input type="text" id="editTaskName" value="${targetTask.name}" placeholder="Ex: Ranger sa chambre">
            </div>
            <div class="form-group">
                <label>Description (optionnel)</label>
                <input type="text" id="editTaskDescription" value="${targetTask.description || ''}" placeholder="Détails de la tâche">
            </div>
            <div class="form-group">
                <label>Récompense (€) *</label>
                <div class="slider-container">
                    <input type="range" id="editTaskReward" min="0.5" max="5" step="0.5" value="${targetTask.reward}" class="slider" oninput="app.updateSliderValue('editTaskReward', this.value)">
                    <div class="slider-value">
                        <span id="editTaskRewardValue">${targetTask.reward.toFixed(2).replace('.', ',')}</span>€
                    </div>
                </div>
            </div>
            <div class="form-group">
                <label>Emoji</label>
                <input type="text" id="editTaskEmoji" value="${targetTask.emoji || '✅'}" placeholder="🧹" maxlength="2">
            </div>
            <div class="modal-actions">
                <button class="btn" onclick="app.closeModal()">Annuler</button>
                <button class="btn btn-primary" onclick="app.updateTask('${taskId}')">Sauvegarder</button>
            </div>
        `);
    }

    updateTask(taskId) {
        const name = document.getElementById('editTaskName').value.trim();
        const description = document.getElementById('editTaskDescription').value.trim();
        const reward = parseFloat(document.getElementById('editTaskReward').value);
        const emoji = document.getElementById('editTaskEmoji').value.trim() || '✅';
        
        if (!name || !reward || reward <= 0) {
            this.showNotification('❌ Veuillez remplir tous les champs obligatoires');
            return;
        }

        // Validation sécurisée
        if (!this.security.validateDescription(name)) {
            this.showNotification('❌ Nom de tâche invalide (1-200 caractères)');
            return;
        }

        if (!this.security.validateAmount(reward)) {
            this.showNotification('❌ Montant de récompense invalide (0.5-5€)');
            return;
        }

        // Trouver et mettre à jour la tâche
        for (const wallet of this.wallets) {
            if (wallet.tasks) {
                const task = wallet.tasks.find(t => t.id === taskId);
                if (task) {
                    task.name = this.security.sanitizeInput(name);
                    task.description = this.security.sanitizeInput(description);
                    task.reward = reward;
                    task.emoji = emoji;
                    task.modifiedDate = new Date().toISOString();
                    
                    this.saveData();
                    this.closeModal();
                    this.render();
                    this.showNotification(`✏️ Tâche "${task.name}" modifiée avec succès`);
                    return;
                }
            }
        }
        
        this.showNotification('❌ Erreur lors de la modification de la tâche');
    }

    deleteTask(taskId) {
        // Trouver et supprimer la tâche dans tous les portefeuilles
        for (const wallet of this.wallets) {
            if (wallet.tasks) {
                const taskIndex = wallet.tasks.findIndex(t => t.id === taskId);
                if (taskIndex !== -1) {
                    const taskName = wallet.tasks[taskIndex].name;
                    wallet.tasks.splice(taskIndex, 1);
                    this.saveData();
                    this.render();
                    this.showNotification(`🗑️ Tâche "${taskName}" supprimée`);
                    return;
                }
            }
        }
    }

    deleteGoal(goalId) {
        const wallet = this.wallets[0];
        wallet.goals = wallet.goals.filter(g => g.id !== goalId);
        this.saveData();
        this.render();
        this.showNotification('🗑️ Objectif supprimé');
    }

    checkGoalsProgress() {
        this.wallets.forEach(wallet => {
            if (wallet.goals) {
                wallet.goals.forEach(goal => {
                    if (wallet.balance >= goal.amount && !goal.notified) {
                        this.showNotification(`🎉 Objectif "${goal.name}" atteint !`);
                        goal.notified = true;
                    }
                });
            }
        });
        this.saveData();
    }

    addFunds() {
        const amount = parseFloat(document.getElementById('amount').value);
        const description = document.getElementById('description').value;
        
        // Validation sécurisée du montant
        if (!this.security.validateAmount(amount)) {
            this.showNotification('❌ Montant invalide (0-10000€, max 2 décimales)');
            this.security.logSecurityEvent('add_funds_failed', { reason: 'invalid_amount', amount });
            return;
        }

        // Validation sécurisée de la description
        if (!this.security.validateDescription(description)) {
            this.showNotification('❌ Description invalide (1-200 caractères, pas de caractères spéciaux)');
            this.security.logSecurityEvent('add_funds_failed', { reason: 'invalid_description' });
            return;
        }

        const sanitizedDescription = this.security.sanitizeInput(description);

        this.currentWallet.balance += amount;
        this.addTransaction(amount, 'addition', sanitizedDescription);
        
        this.security.logSecurityEvent('funds_added', { 
            walletId: this.currentWallet.id,
            amount,
            description: sanitizedDescription
        });
        
        this.saveData();
        this.closeModal();
        this.render();
    }

    deductFunds() {
        const amount = parseFloat(document.getElementById('amount').value);
        const description = document.getElementById('description').value;
        
        // Validation sécurisée du montant
        if (!this.security.validateAmount(amount)) {
            this.showNotification('❌ Montant invalide (0-10000€, max 2 décimales)');
            this.security.logSecurityEvent('deduct_funds_failed', { reason: 'invalid_amount', amount });
            return;
        }

        // Validation sécurisée de la description
        if (!this.security.validateDescription(description)) {
            this.showNotification('❌ Description invalide (1-200 caractères, pas de caractères spéciaux)');
            this.security.logSecurityEvent('deduct_funds_failed', { reason: 'invalid_description' });
            return;
        }

        const sanitizedDescription = this.security.sanitizeInput(description);

        this.currentWallet.balance = Math.max(0, this.currentWallet.balance - amount);
        this.addTransaction(-amount, 'deduction', sanitizedDescription);
        
        this.security.logSecurityEvent('funds_deducted', { 
            walletId: this.currentWallet.id,
            amount,
            description: sanitizedDescription
        });
        
        this.saveData();
        this.closeModal();
        this.render();
    }

    addTransaction(amount, type, description, targetWallet = null) {
        const wallet = targetWallet || this.currentWallet;
        if (!wallet) return;
        
        const transaction = {
            id: Date.now().toString(),
            amount,
            type,
            description,
            date: new Date().toISOString()
        };

        if (!wallet.transactions) wallet.transactions = [];
        wallet.transactions.unshift(transaction);
    }

    // Security methods - Version sécurisée
    async setParentPin() {
        const pin = prompt('Définissez un code PIN parental (4 chiffres minimum):');
        
        if (pin === null) return; // Utilisateur a annulé
        
        if (!this.security.validatePin(pin)) {
            this.showNotification('❌ Le PIN doit contenir entre 4 et 20 caractères (lettres et chiffres uniquement)');
            this.security.logSecurityEvent('pin_validation_failed', { reason: 'invalid_format' });
            return;
        }

        try {
            const hashedPin = await this.security.hashPin(pin);
            this.parentPin = hashedPin;
            localStorage.setItem('parentPin', hashedPin);
            
            this.security.logSecurityEvent('pin_set', { success: true });
            this.render();
            this.showNotification('🔒 Code PIN défini et chiffré !');
        } catch (error) {
            console.error('Erreur lors de la définition du PIN:', error);
            this.showNotification('❌ Erreur lors de la définition du PIN');
            this.security.logSecurityEvent('pin_set_error', { error: error.message });
        }
    }

    async removeParentPin() {
        const pin = prompt('Entrez le code PIN actuel pour le supprimer:');
        
        if (pin === null) return; // Utilisateur a annulé
        
        try {
            const isValid = await this.security.verifyPin(pin, this.parentPin);
            
            if (isValid) {
                this.parentPin = null;
                localStorage.removeItem('parentPin');
                
                this.security.logSecurityEvent('pin_removed', { success: true });
                this.render();
                this.showNotification('🔓 Code PIN supprimé !');
            } else {
                this.security.logSecurityEvent('pin_removal_failed', { reason: 'incorrect_pin' });
                this.showNotification('❌ Code PIN incorrect');
            }
        } catch (error) {
            console.error('Erreur lors de la suppression du PIN:', error);
            this.showNotification('❌ Erreur lors de la vérification du PIN');
            this.security.logSecurityEvent('pin_removal_error', { error: error.message });
        }
    }

    resetAllData() {
        if (confirm('⚠️ Êtes-vous sûr de vouloir tout supprimer ? Cette action est irréversible.')) {
            localStorage.clear();
            location.reload();
        }
    }

    // Utility methods
    getNextGoal(wallet) {
        const goals = wallet.goals || [];
        return goals.find(g => wallet.balance < g.amount);
    }

    checkMonthlyAllocations() {
        const now = new Date();
        
        this.wallets.forEach(wallet => {
            if (this.shouldAllocateMonthlyFunds(wallet, now)) {
                this.allocateMonthlyFunds(wallet);
            }
        });
        
        this.saveData();
    }

    shouldAllocateMonthlyFunds(wallet, now) {
        if (!wallet.lastAllocation) return true;
        
        const lastAllocation = new Date(wallet.lastAllocation);
        return now.getMonth() !== lastAllocation.getMonth() || 
               now.getFullYear() !== lastAllocation.getFullYear();
    }

    allocateMonthlyFunds(wallet) {
        const allocation = wallet.monthlyAllocation || 20.00;
        wallet.balance += allocation;
        wallet.lastAllocation = new Date().toISOString();
        
        const transaction = {
            id: Date.now().toString(),
            amount: allocation,
            type: 'allocation',
            description: 'Allocation mensuelle automatique',
            date: new Date().toISOString()
        };
        
        if (!wallet.transactions) wallet.transactions = [];
        wallet.transactions.unshift(transaction);
    }

    saveData() {
        // Valider et nettoyer les données avant sauvegarde
        if (this.security) {
            // Nettoyer chaque portefeuille avant sauvegarde
            this.wallets = this.wallets
                .map(wallet => this.security.sanitizeWalletData(wallet))
                .filter(Boolean); // Supprimer les portefeuilles invalides
            
            // Vérifier l'intégrité globale des données
            if (!this.security.validateDataIntegrity({ wallets: this.wallets })) {
                console.error('❌ Données corrompues détectées, sauvegarde annulée');
                this.security.logSecurityEvent('save_data_failed', { 
                    reason: 'data_integrity_violation',
                    walletsCount: this.wallets.length 
                });
                return;
            }
        }
        
        // Ajouter un timestamp de dernière modification
        this.wallets.forEach(wallet => {
            wallet.lastModified = new Date().toISOString();
        });
        
        try {
            localStorage.setItem('wallets', JSON.stringify(this.wallets));
            
            // Log de sécurité pour la sauvegarde
            if (this.security) {
                this.security.logSecurityEvent('data_saved', { 
                    walletsCount: this.wallets.length,
                    timestamp: new Date().toISOString()
                });
            }
            
        } catch (error) {
            console.error('❌ Erreur sauvegarde localStorage:', error);
            if (this.security) {
                this.security.logSecurityEvent('save_data_error', { 
                    error: error.message,
                    type: 'localStorage'
                });
            }
            return;
        }
        
        // Sauvegarder sur Firebase directement si disponible
        if (window.firebaseDb) {
            this.saveToFirebase().catch(error => {
                console.log('⚠️ Erreur sauvegarde Firebase (données locales sauvées):', error);
                if (this.security) {
                    this.security.logSecurityEvent('firebase_save_error', { 
                        error: error.message,
                        walletsCount: this.wallets.length
                    });
                }
            });
        }
        
        // Ajouter à la synchronisation si disponible
        try {
            if (this.syncService && this.syncService.syncEnabled) {
                this.syncService.addPendingChange('data_update', {
                    wallets: this.wallets,
                    timestamp: new Date().toISOString()
                });
            }
        } catch (error) {
            console.log('Erreur lors de l\'ajout à la sync:', error);
            if (this.security) {
                this.security.logSecurityEvent('sync_service_error', { 
                    error: error.message
                });
            }
        }
    }

    async saveToFirebase() {
        if (!window.firebaseDb) {
            console.log('🔒 Firebase non disponible pour la sauvegarde');
            return;
        }

        try {
            console.log('💾 Sauvegarde sur Firebase...');
            
            // Utiliser systématiquement le document famille spécifique
            const familyId = this.FAMILY_DOCUMENT_ID;
            console.log('🔗 Utilisation du document famille:', familyId);

            // Préparer les données à sauvegarder - nettoyer les valeurs undefined
            const currentTime = new Date().toISOString();
            
            // Fonction pour nettoyer les objets des valeurs undefined
            const cleanObject = (obj) => {
                if (Array.isArray(obj)) {
                    return obj.map(item => cleanObject(item));
                } else if (obj !== null && typeof obj === 'object') {
                    const cleaned = {};
                    for (const [key, value] of Object.entries(obj)) {
                        if (value !== undefined) {
                            cleaned[key] = cleanObject(value);
                        }
                    }
                    return cleaned;
                } else {
                    return obj === undefined ? null : obj;
                }
            };
            
            const cleanedWallets = cleanObject(this.wallets);
            
            const data = {
                wallets: cleanedWallets,
                lastSyncTime: currentTime,
                syncedFrom: navigator.userAgent.substring(0, 50),
                version: '1.0',
                deviceId: localStorage.getItem('deviceId') || this.generateDeviceId()
            };
            
            console.log('📊 Données à sauvegarder:', { 
                walletsCount: cleanedWallets.length, 
                familyId,
                timestamp: currentTime
            });
            
            // Sauvegarder sur Firebase
            const docRef = window.firebaseDb.collection('families').doc(familyId);
            await docRef.set(data, { merge: true });
            
            // Mettre à jour le timestamp local
            localStorage.setItem('lastSyncTime', currentTime);
            
            console.log('✅ Sauvegarde Firebase réussie');
            this.showNotification('☁️ Données sauvegardées sur le cloud');
            
            // Log de sécurité
            if (this.security) {
                this.security.logSecurityEvent('firebase_save_success', {
                    familyId: familyId.substring(0, 10) + '...',
                    walletsCount: this.wallets.length,
                    timestamp: currentTime
                });
            }
            
        } catch (error) {
            console.error('❌ Erreur sauvegarde Firebase:', error);
            this.showNotification('⚠️ Erreur de sauvegarde cloud - Données locales préservées');
            
            // Log de sécurité
            if (this.security) {
                this.security.logSecurityEvent('firebase_save_error', {
                    error: error.message,
                    code: error.code
                });
            }
            
            throw error;
        }
    }

    generateDeviceId() {
        const deviceId = 'device_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 9);
        localStorage.setItem('deviceId', deviceId);
        return deviceId;
    }

    async initializeFirebaseSync() {
        // Vérifier si la synchronisation est activée
        if (!window.KidsWalletConfig?.syncEnabled) {
            console.log('🔒 Synchronisation désactivée par configuration');
            // En mode local uniquement, charger les données locales
            this.loadSecureData();
            this.cleanupDeletedWallets();
            this.migrateWallets();
            this.checkMonthlyAllocations();
            this.checkMonthlyTasks();
            this.checkGoalsProgress();
            this.render();
            return;
        }

        // Attendre que Firebase soit disponible
        let attempts = 0;
        while (!window.firebaseDb && attempts < 10) {
            console.log(`⏳ Attente Firebase (tentative ${attempts + 1}/10)...`);
            await new Promise(resolve => setTimeout(resolve, 1000));
            attempts++;
        }

        if (!window.firebaseDb) {
            console.log('🔒 Firebase non disponible après 10 tentatives - Mode local uniquement');
            this.showNotification('💾 Mode local activé - Firebase indisponible');
            // En mode local uniquement, charger les données locales
            this.loadSecureData();
            this.cleanupDeletedWallets();
            this.migrateWallets();
            this.checkMonthlyAllocations();
            this.checkMonthlyTasks();
            this.checkGoalsProgress();
            this.render();
            return;
        }

        try {
            console.log('🔄 Initialisation de la synchronisation Firebase...');
            
            // Utiliser systématiquement le document famille spécifique
            const familyId = this.FAMILY_DOCUMENT_ID;
            console.log('🔗 Utilisation du document famille:', familyId);

            // Charger les données depuis Firebase
            const docRef = window.firebaseDb.collection('families').doc(familyId);
            const doc = await docRef.get();

            if (doc.exists) {
                const data = doc.data();
                console.log('📥 Données Firebase trouvées:', { 
                    walletsCount: data.wallets?.length || 0,
                    lastSync: data.lastSyncTime 
                });

                if (data.wallets && Array.isArray(data.wallets) && data.wallets.length > 0) {
                    console.log('☁️ Chargement des données depuis Firebase (priorité absolue)');
                    
                    // TOUJOURS charger les données Firebase en priorité - JAMAIS les données locales
                    const cleanWallets = data.wallets
                        .map(wallet => this.security ? this.security.sanitizeWalletData(wallet) : wallet)
                        .filter(Boolean);
                    
                    this.wallets = cleanWallets;
                    localStorage.setItem('wallets', JSON.stringify(cleanWallets));
                    localStorage.setItem('lastSyncTime', data.lastSyncTime || new Date().toISOString());
                    
                    // Nettoyer les portefeuilles supprimés après chargement Firebase
                    this.cleanupDeletedWallets();
                    
                    // Effectuer les vérifications après chargement Firebase
                    this.migrateWallets();
                    this.checkMonthlyAllocations();
                    this.checkMonthlyTasks();
                    this.checkGoalsProgress();
                    this.render();
                    
                    this.showNotification(`☁️ ${cleanWallets.length} portefeuilles chargés depuis le cloud`);
                    
                    // Log de sécurité
                    if (this.security) {
                        this.security.logSecurityEvent('firebase_sync_loaded', {
                            walletsCount: cleanWallets.length,
                            source: 'firebase'
                        });
                    }
                } else {
                    // Pas de données Firebase valides, mais le document existe
                    console.log('📱 Document Firebase vide, vérification des données locales comme fallback');
                    this.loadSecureData();
                    this.cleanupDeletedWallets();
                    
                    if (this.wallets.length > 0) {
                        console.log('📤 Sauvegarde des données locales sur Firebase');
                        this.migrateWallets();
                        await this.saveToFirebase();
                        this.showNotification('☁️ Données locales sauvegardées sur le cloud');
                    }
                    
                    this.checkMonthlyAllocations();
                    this.checkMonthlyTasks();
                    this.checkGoalsProgress();
                    this.render();
                }

                // Configurer la synchronisation en temps réel
                this.setupRealtimeSync(docRef);
                console.log('🔄 Synchronisation temps réel activée');
                
            } else {
                console.log('📄 Aucun document Firebase, vérification des données locales');
                this.loadSecureData();
                this.cleanupDeletedWallets();
                
                if (this.wallets.length > 0) {
                    console.log('📤 Première synchronisation vers Firebase');
                    this.migrateWallets();
                    await this.saveToFirebase();
                    this.showNotification('☁️ Première synchronisation terminée');
                } else {
                    this.showNotification('💾 Aucune donnée - Créez votre premier portefeuille');
                }
                
                this.checkMonthlyAllocations();
                this.checkMonthlyTasks();
                this.checkGoalsProgress();
                this.render();
            }

        } catch (error) {
            console.error('❌ Erreur lors de l\'initialisation Firebase:', error);
            console.log('🔒 Basculement en mode local uniquement');
            this.showNotification('💾 Mode local activé - Erreur de synchronisation');
            
            // En cas d'erreur Firebase, charger les données locales
            this.loadSecureData();
            this.cleanupDeletedWallets();
            this.migrateWallets();
            this.checkMonthlyAllocations();
            this.checkMonthlyTasks();
            this.checkGoalsProgress();
            this.render();
            
            // Log de sécurité
            if (this.security) {
                this.security.logSecurityEvent('firebase_init_failed', { 
                    error: error.message,
                    code: error.code,
                    fallback: 'local_mode'
                });
            }
        }
    }

    setupRealtimeSync(docRef) {
        console.log('🔄 Configuration de la synchronisation temps réel...');
        
        // Éviter les multiples listeners
        if (this.realtimeUnsubscribe) {
            this.realtimeUnsubscribe();
        }
        
        this.realtimeUnsubscribe = docRef.onSnapshot((doc) => {
            if (doc.exists) {
                const data = doc.data();
                
                if (data.wallets && data.lastSyncTime) {
                    const firebaseTime = new Date(data.lastSyncTime);
                    const localTime = new Date(localStorage.getItem('lastSyncTime') || '1970-01-01');
                    const deviceId = localStorage.getItem('deviceId');

                    // Éviter les boucles de synchronisation en vérifiant l'origine
                    if (firebaseTime > localTime && data.deviceId !== deviceId) {
                        console.log('📱 Mise à jour depuis un autre appareil');
                        console.log('🕒 Timestamps:', {
                            firebase: firebaseTime.toISOString(),
                            local: localTime.toISOString(),
                            fromDevice: data.deviceId?.substring(0, 10) + '...'
                        });
                        
                        // Nettoyer et valider les données
                        const cleanWallets = data.wallets
                            .map(wallet => this.security ? this.security.sanitizeWalletData(wallet) : wallet)
                            .filter(Boolean);
                        
                        this.wallets = cleanWallets;
                        localStorage.setItem('wallets', JSON.stringify(cleanWallets));
                        localStorage.setItem('lastSyncTime', data.lastSyncTime);
                        
                        this.render();
                        this.showNotification(`🔄 Synchronisé: ${cleanWallets.length} portefeuilles mis à jour`);
                        
                        // Log de sécurité
                        if (this.security) {
                            this.security.logSecurityEvent('realtime_sync_received', {
                                walletsCount: cleanWallets.length,
                                fromDevice: data.deviceId?.substring(0, 10) + '...',
                                timestamp: data.lastSyncTime
                            });
                        }
                    }
                }
            }
        }, (error) => {
            console.error('❌ Erreur synchronisation temps réel:', error);
            console.log('🔒 Synchronisation temps réel désactivée');
            this.showNotification('⚠️ Synchronisation temps réel indisponible');
            
            // Log de sécurité
            if (this.security) {
                this.security.logSecurityEvent('realtime_sync_error', {
                    error: error.message,
                    code: error.code
                });
            }
        });
        
        console.log('✅ Synchronisation temps réel configurée');
    }

    showEditAllocationModal(walletId) {
        const wallet = this.wallets.find(w => w.id === walletId);
        if (!wallet) return;

        this.showModal(`
            <div class="modal-header">
                <h2>💰 Modifier l'allocation</h2>
                <p style="color: #666; font-size: 14px; margin: 8px 0 0 0;">
                    Allocation mensuelle pour ${wallet.childName}
                </p>
            </div>
            <div class="form-group">
                <label>Montant mensuel (€)</label>
                <div class="slider-container">
                    <input type="range" id="newAllocation" min="5" max="100" step="5" value="${Math.round((wallet.monthlyAllocation || 20) / 5) * 5}" class="slider" oninput="app.updateSliderValue('newAllocation', this.value)">
                    <div class="slider-value">
                        <span id="newAllocationValue">${Math.round((wallet.monthlyAllocation || 20) / 5) * 5}</span>€
                    </div>
                </div>
                <small style="color: #666; font-size: 12px;">
                    Suggestions : 6-10 ans: 10-15€ • 11-14 ans: 20-30€ • 15+ ans: 40-60€
                </small>
            </div>
            <div class="modal-actions">
                <button class="btn" onclick="app.closeModal()">Annuler</button>
                <button class="btn btn-primary" onclick="app.updateAllocation('${walletId}')">Modifier</button>
            </div>
        `);
    }

    updateAllocation(walletId) {
        const wallet = this.wallets.find(w => w.id === walletId);
        const newAllocation = parseInt(document.getElementById('newAllocation').value);
        
        if (!wallet || !newAllocation || newAllocation < 5) {
            this.showNotification('❌ Montant invalide (minimum 5€)');
            return;
        }

        const oldAllocation = wallet.monthlyAllocation || 20;
        wallet.monthlyAllocation = newAllocation;
        
        this.saveData();
        this.closeModal();
        this.render();
        this.showNotification(`💰 Allocation de ${wallet.childName} modifiée : ${oldAllocation}€ → ${newAllocation}€/mois`);
    }

    updateSliderValue(sliderId, value) {
        const valueElement = document.getElementById(sliderId + 'Value');
        if (valueElement) {
            // Pour les récompenses de tâches, afficher avec 2 décimales
            if (sliderId === 'taskReward') {
                const displayValue = parseFloat(value).toFixed(2);
                valueElement.textContent = displayValue;
            } else {
                // Pour les autres curseurs, afficher en entier
                const displayValue = parseInt(value);
                valueElement.textContent = displayValue;
            }
        }
    }

    showTaskSelectionModal(walletId) {
        const wallet = this.wallets.find(w => w.id === walletId);
        if (!wallet) return;

        const ageCategory = this.getAgeCategory(wallet.monthlyAllocation);
        const templates = this.getDefaultTaskTemplates()[ageCategory];
        const currentMonthlyTasks = (wallet.tasks || []).filter(t => t.isMonthlyDefault && !t.completed);
        
        // Calculer le total actuel
        const currentTotal = currentMonthlyTasks.reduce((sum, t) => sum + t.reward, 0);

        this.showModal(`
            <div class="modal-header">
                <h2>⚙️ Personnaliser les tâches mensuelles</h2>
                <div class="task-selection-info">
                    <div class="wallet-name">${wallet.childName}</div>
                    <div class="age-category-badge">${this.getAgeCategoryText(ageCategory)}</div>
                </div>
                <div class="task-budget" id="taskBudget">
                    <span class="current-total" id="currentTotal">
                        ${currentTotal.toFixed(2)}€
                    </span>
                    <span class="budget-separator">total sélectionné</span>
                </div>
            </div>
            
            <div class="task-selection-content">
                <!-- Tâches actuellement sélectionnées -->
                <div class="selected-tasks-section">
                    <h3>📋 Tâches sélectionnées ce mois</h3>
                    <div class="selected-tasks-list" id="selectedTasksList">
                        ${currentMonthlyTasks.length === 0 ? `
                            <div class="no-tasks-selected">
                                <p>✨ Aucune tâche sélectionnée</p>
                                <small>Choisissez des tâches ci-dessous</small>
                            </div>
                        ` : currentMonthlyTasks.map(task => `
                            <div class="selected-task-item" data-task-id="${task.id}">
                                <div class="task-info">
                                    <div class="task-emoji">${task.emoji}</div>
                                    <div class="task-details">
                                        <div class="task-name">${task.name}</div>
                                        <div class="task-description">${task.description}</div>
                                    </div>
                                </div>
                                <div class="task-reward">
                                    <input type="range" min="0.5" max="5" step="0.5" value="${task.reward}" 
                                           class="reward-slider" data-task-id="${task.id}"
                                           onchange="app.updateTaskReward('${task.id}', this.value)">
                                    <div class="reward-value">${task.reward.toFixed(2)}€</div>
                                </div>
                                <button class="btn-remove-task" onclick="app.removeSelectedTask('${task.id}')" title="Supprimer cette tâche">
                                    ❌
                                </button>
                            </div>
                        `).join('')}
                    </div>
                </div>

                <!-- Templates disponibles -->
                <div class="available-tasks-section">
                    <h3>✨ Tâches disponibles pour ${this.getAgeCategoryText(ageCategory)}</h3>
                    <div class="age-info-banner">
                        ${ageCategory === 'teen' ? 
                            '<p><strong>💡 Bonus :</strong> Les 11-14 ans peuvent faire toutes les tâches des 6-10 ans + leurs tâches spécifiques !</p>' : 
                            ageCategory === 'older' ? 
                            '<p><strong>💡 Bonus :</strong> Les 15+ ans ont accès à toutes les tâches (6-10 ans + 11-14 ans + avancées) !</p>' : 
                            '<p><strong>💡 Info :</strong> Tâches adaptées aux enfants de 6-10 ans.</p>'
                        }
                    </div>
                    <div class="task-templates-grid">
                        ${templates.map(template => {
                            const isSelected = currentMonthlyTasks.some(t => t.name === template.name);
                            return `
                                <div class="task-template-card ${isSelected ? 'selected' : ''}" 
                                     onclick="app.toggleTaskTemplate('${walletId}', ${JSON.stringify(template).replace(/"/g, '&quot;')})">
                                    <div class="template-emoji">${template.emoji}</div>
                                    <div class="template-info">
                                        <div class="template-name">${template.name}</div>
                                        <div class="template-description">${template.description}</div>
                                        <div class="template-reward">${template.reward.toFixed(2)}€</div>
                                    </div>
                                    <div class="template-status">
                                        ${isSelected ? '✅' : '➕'}
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>

                <!-- Tâche personnalisée -->
                <div class="custom-task-section">
                    <h3>🎨 Créer une tâche personnalisée</h3>
                    <div class="custom-task-form">
                        <div class="form-row">
                            <input type="text" id="customTaskName" placeholder="Nom de la tâche (ex: Nettoyer la voiture)" class="custom-input">
                            <input type="text" id="customTaskEmoji" placeholder="🧹" maxlength="2" class="custom-input emoji-input">
                        </div>
                        <div class="form-row">
                            <input type="text" id="customTaskDescription" placeholder="Description détaillée de la tâche" class="custom-input">
                            <div class="reward-input-group">
                                <input type="range" id="customTaskReward" min="0.5" max="5" step="0.5" value="1" 
                                       class="reward-slider" onchange="app.updateCustomRewardDisplay(this.value)">
                                <div class="reward-display" id="customRewardDisplay">1,00€</div>
                            </div>
                        </div>
                        <button class="btn btn-primary btn-small" onclick="app.addCustomTask('${walletId}')">
                            ➕ Ajouter cette tâche personnalisée
                        </button>
                    </div>
                </div>
            </div>

            <div class="modal-actions">
                <button class="btn" onclick="app.closeModal()">❌ Annuler</button>
                <button class="btn btn-success" onclick="app.saveTaskSelection('${walletId}')" id="saveButton">
                    💾 Sauvegarder les tâches
                </button>
            </div>
        `);

        // Ajouter des animations d'entrée
        setTimeout(() => {
            const cards = document.querySelectorAll('.task-template-card, .selected-task-item');
            cards.forEach((card, index) => {
                card.style.opacity = '0';
                card.style.transform = 'translateY(20px)';
                setTimeout(() => {
                    card.style.transition = 'all 0.4s ease';
                    card.style.opacity = '1';
                    card.style.transform = 'translateY(0)';
                }, index * 50);
            });
        }, 100);
    }

    getAgeCategoryText(ageCategory) {
        const texts = {
            'young': '6-10 ans (8 tâches de base)',
            'teen': '11-14 ans (16 tâches : base + intermédiaires)', 
            'older': '15+ ans (24 tâches : toutes disponibles)'
        };
        return texts[ageCategory] || 'Inconnu';
    }

    toggleTaskTemplate(walletId, template) {
        const wallet = this.wallets.find(w => w.id === walletId);
        if (!wallet) return;

        let currentMonthlyTasks = (wallet.tasks || []).filter(t => t.isMonthlyDefault && !t.completed);
        const existingTaskIndex = currentMonthlyTasks.findIndex(t => t.name === template.name);
        
        // Trouver la carte cliquée pour l'animation
        const templateCards = document.querySelectorAll('.task-template-card');
        let clickedCard = null;
        templateCards.forEach(card => {
            if (card.querySelector('.template-name').textContent === template.name) {
                clickedCard = card;
            }
        });

        if (existingTaskIndex !== -1) {
            // Supprimer la tâche avec animation
            const taskToRemove = currentMonthlyTasks[existingTaskIndex];
            wallet.tasks = wallet.tasks.filter(t => t.id !== taskToRemove.id);
            
            // Animation de désélection
            if (clickedCard) {
                clickedCard.style.transform = 'scale(0.95)';
                clickedCard.classList.remove('selected');
                clickedCard.querySelector('.template-status').textContent = '➕';
                setTimeout(() => {
                    clickedCard.style.transform = 'scale(1)';
                }, 200);
            }

            // Supprimer de la liste des tâches sélectionnées avec animation
            const selectedTaskElement = document.querySelector(`[data-task-id="${taskToRemove.id}"]`);
            if (selectedTaskElement) {
                selectedTaskElement.style.transform = 'translateX(-100%)';
                selectedTaskElement.style.opacity = '0';
                setTimeout(() => {
                    selectedTaskElement.remove();
                    this.updateTaskSelectionBudget();
                    
                    // Vérifier s'il n'y a plus de tâches
                    const selectedTasksList = document.getElementById('selectedTasksList');
                    if (selectedTasksList && selectedTasksList.children.length === 0) {
                        selectedTasksList.innerHTML = `
                            <div class="no-tasks-selected">
                                <p>✨ Aucune tâche sélectionnée</p>
                                <small>Choisissez des tâches ci-dessous</small>
                            </div>
                        `;
                    }
                }, 300);
            }
            
            this.showNotification(`➖ ${template.name} supprimée`);
        } else {
            // Ajouter la tâche avec animation
            const newTask = {
                ...template,
                id: Date.now().toString() + '_' + Math.random().toString(36).substr(2, 9),
                completed: false,
                pendingApproval: false,
                createdDate: new Date().toISOString(),
                isMonthlyDefault: true
            };
            
            if (!wallet.tasks) wallet.tasks = [];
            wallet.tasks.push(newTask);

            // Animation de sélection
            if (clickedCard) {
                clickedCard.style.transform = 'scale(1.05)';
                clickedCard.classList.add('selected');
                clickedCard.querySelector('.template-status').textContent = '✅';
                setTimeout(() => {
                    clickedCard.style.transform = 'scale(1)';
                }, 200);
            }

            // Ajouter à la liste des tâches sélectionnées
            const selectedTasksList = document.getElementById('selectedTasksList');
            if (selectedTasksList) {
                // Supprimer le message "aucune tâche" s'il existe
                const noTasksMessage = selectedTasksList.querySelector('.no-tasks-selected');
                if (noTasksMessage) {
                    noTasksMessage.remove();
                }

                // Créer le nouvel élément
                const newTaskElement = document.createElement('div');
                newTaskElement.className = 'selected-task-item';
                newTaskElement.setAttribute('data-task-id', newTask.id);
                newTaskElement.style.opacity = '0';
                newTaskElement.style.transform = 'translateY(20px)';
                
                newTaskElement.innerHTML = `
                    <div class="task-info">
                        <div class="task-emoji">${newTask.emoji}</div>
                        <div class="task-details">
                            <div class="task-name">${newTask.name}</div>
                            <div class="task-description">${newTask.description}</div>
                        </div>
                    </div>
                    <div class="task-reward">
                        <input type="range" min="0.5" max="5" step="0.5" value="${newTask.reward}" 
                               class="reward-slider" data-task-id="${newTask.id}"
                               onchange="app.updateTaskReward('${newTask.id}', this.value)">
                        <div class="reward-value">${newTask.reward.toFixed(2)}€</div>
                    </div>
                    <button class="btn-remove-task" onclick="app.removeSelectedTask('${newTask.id}')" title="Supprimer cette tâche">
                        ❌
                    </button>
                `;

                selectedTasksList.appendChild(newTaskElement);

                // Animation d'entrée
                setTimeout(() => {
                    newTaskElement.style.transition = 'all 0.4s ease';
                    newTaskElement.style.opacity = '1';
                    newTaskElement.style.transform = 'translateY(0)';
                }, 50);
            }

            this.updateTaskSelectionBudget();
            this.showNotification(`➕ ${template.name} ajoutée`);
        }

        // Effet haptique
        if (navigator.vibrate) {
            navigator.vibrate(30);
        }
    }

    updateTaskReward(taskId, newReward) {
        const reward = parseFloat(newReward);
        
        // Trouver la tâche dans tous les portefeuilles
        for (const wallet of this.wallets) {
            if (wallet.tasks) {
                const task = wallet.tasks.find(t => t.id === taskId);
                if (task) {
                    task.reward = reward;
                    break;
                }
            }
        }

        // Mettre à jour l'affichage du curseur
        const rewardValueSpan = document.querySelector(`[data-task-id="${taskId}"] .reward-value`);
        if (rewardValueSpan) {
            rewardValueSpan.textContent = reward.toFixed(2) + '€';
        }

        // Recalculer le total
        this.updateTaskSelectionBudget();
    }

    removeSelectedTask(taskId) {
        // Animation de sortie
        const taskElement = document.querySelector(`[data-task-id="${taskId}"]`);
        if (taskElement) {
            taskElement.style.transform = 'translateX(-100%)';
            taskElement.style.opacity = '0';
            
            setTimeout(() => {
                // Trouver et supprimer la tâche
                for (const wallet of this.wallets) {
                    if (wallet.tasks) {
                        const taskIndex = wallet.tasks.findIndex(t => t.id === taskId);
                        if (taskIndex !== -1) {
                            wallet.tasks.splice(taskIndex, 1);
                            break;
                        }
                    }
                }

                // Supprimer l'élément de l'interface
                taskElement.remove();

                // Recalculer le budget
                this.updateTaskSelectionBudget();

                // Vérifier s'il n'y a plus de tâches sélectionnées
                const selectedTasksList = document.getElementById('selectedTasksList');
                if (selectedTasksList && selectedTasksList.children.length === 0) {
                    selectedTasksList.innerHTML = `
                        <div class="no-tasks-selected">
                            <p>✨ Aucune tâche sélectionnée</p>
                            <small>Choisissez des tâches ci-dessous</small>
                        </div>
                    `;
                }

                // Notification de suppression
                this.showNotification('🗑️ Tâche supprimée');
            }, 300);
        }
    }

    updateCustomRewardDisplay(value) {
        const display = document.getElementById('customRewardDisplay');
        if (display) {
            display.textContent = parseFloat(value).toFixed(2) + '€';
        }
    }

    addCustomTask(walletId) {
        const wallet = this.wallets.find(w => w.id === walletId);
        if (!wallet) return;

        const name = document.getElementById('customTaskName').value.trim();
        const emoji = document.getElementById('customTaskEmoji').value.trim() || '✨';
        const description = document.getElementById('customTaskDescription').value.trim();
        const reward = parseFloat(document.getElementById('customTaskReward').value);

        if (!name) {
            this.showNotification('❌ Veuillez entrer un nom pour la tâche');
            return;
        }

        // Vérifier si une tâche avec ce nom existe déjà
        const currentMonthlyTasks = (wallet.tasks || []).filter(t => t.isMonthlyDefault && !t.completed);
        if (currentMonthlyTasks.some(t => t.name === name)) {
            this.showNotification('❌ Une tâche avec ce nom existe déjà');
            return;
        }

        const customTask = {
            emoji,
            name,
            description: description || `Tâche personnalisée: ${name}`,
            reward,
            id: Date.now().toString() + '_custom_' + Math.random().toString(36).substr(2, 9),
            completed: false,
            pendingApproval: false,
            createdDate: new Date().toISOString(),
            isMonthlyDefault: true,
            isCustom: true
        };

        if (!wallet.tasks) wallet.tasks = [];
        wallet.tasks.push(customTask);

        // Vider le formulaire
        document.getElementById('customTaskName').value = '';
        document.getElementById('customTaskEmoji').value = '';
        document.getElementById('customTaskDescription').value = '';
        document.getElementById('customTaskReward').value = '1';
        document.getElementById('customRewardDisplay').textContent = '1,00€';

        // Rafraîchir l'affichage
        this.refreshTaskSelectionModal(walletId);
        this.showNotification('✅ Tâche personnalisée ajoutée !');
    }

    updateTaskSelectionBudget() {
        // Recalculer le total des tâches sélectionnées
        const selectedTasks = document.querySelectorAll('.selected-task-item');
        let currentTotal = 0;
        
        selectedTasks.forEach(taskElement => {
            const rewardValue = taskElement.querySelector('.reward-value');
            if (rewardValue) {
                const reward = parseFloat(rewardValue.textContent.replace('€', ''));
                currentTotal += reward;
            }
        });

        // Mettre à jour l'affichage du budget avec animations
        const currentTotalElement = document.getElementById('currentTotal');
        const saveButton = document.getElementById('saveButton');
        const budgetContainer = document.getElementById('taskBudget');

        if (currentTotalElement) {
            // Animation du changement de montant
            currentTotalElement.style.transform = 'scale(1.1)';
            currentTotalElement.textContent = currentTotal.toFixed(2) + '€';
            
            setTimeout(() => {
                currentTotalElement.style.transform = 'scale(1)';
            }, 200);
        }

        if (budgetContainer) {
            // Mettre à jour la classe du conteneur budget
            budgetContainer.className = 'task-budget';
        }

        if (saveButton) {
            // Le bouton est toujours activé maintenant
            saveButton.disabled = false;
            saveButton.innerHTML = '💾 Sauvegarder les tâches';
        }

        // Effet de feedback haptique sur mobile
        if (navigator.vibrate) {
            navigator.vibrate(30);
        }
    }

    refreshTaskSelectionModal(walletId) {
        // Fermer et rouvrir le modal pour rafraîchir
        this.closeModal();
        setTimeout(() => {
            this.showTaskSelectionModal(walletId);
        }, 100);
    }

    saveTaskSelection(walletId) {
        const wallet = this.wallets.find(w => w.id === walletId);
        if (!wallet) return;

        // Marquer la sélection comme sauvegardée
        wallet.lastTaskGeneration = new Date().toISOString();
        
        this.saveData();
        this.closeModal();
        this.render();
        this.showNotification(`💾 Tâches mensuelles sauvegardées pour ${wallet.childName} !`);
    }

    showMonthlyTasksModal(walletId) {
        const wallet = this.wallets.find(w => w.id === walletId);
        if (!wallet) return;

        const monthlyTasks = (wallet.tasks || []).filter(t => t.isMonthlyDefault);
        const pendingTasks = monthlyTasks.filter(t => !t.completed && !t.pendingApproval);
        const pendingApprovalTasks = monthlyTasks.filter(t => t.pendingApproval && !t.completed);
        const completedTasks = monthlyTasks.filter(t => t.completed);
        const totalEarned = completedTasks.reduce((sum, t) => sum + t.reward, 0);
        const totalPossible = monthlyTasks.reduce((sum, t) => sum + t.reward, 0);

        this.showModal(`
            <div class="modal-header">
                <h2>📋 Tâches mensuelles - ${wallet.childName}</h2>
                <p style="color: #666; font-size: 14px; margin: 8px 0 0 0;">
                    ${totalEarned.toFixed(2)}€ gagnés sur ${totalPossible.toFixed(2)}€ possibles ce mois
                </p>
            </div>
            <div style="max-height: 400px; overflow-y: auto;">
                ${monthlyTasks.length === 0 ? `
                    <div style="text-align: center; padding: 20px; color: #666;">
                        <p>Aucune tâche mensuelle générée</p>
                        <button class="btn btn-primary" onclick="app.closeModal(); app.regenerateMonthlyTasks('${walletId}')">
                            📋 Générer les tâches du mois
                        </button>
                    </div>
                ` : `
                    ${pendingTasks.length > 0 ? `
                        <div class="monthly-tasks-section">
                            <h4 style="color: #007AFF; margin-bottom: 12px;">✅ Tâches disponibles (${pendingTasks.length})</h4>
                            ${pendingTasks.map(task => `
                                <div class="monthly-task-item" style="margin-bottom: 8px; padding: 12px; background: #f0f8ff; border-radius: 8px; border-left: 4px solid #007AFF;">
                                    <div style="display: flex; justify-content: space-between; align-items: center;">
                                        <div>
                                            <div style="font-weight: 600; margin-bottom: 4px;">
                                                ${task.emoji} ${task.name}
                                            </div>
                                            <div style="font-size: 12px; color: #666;">
                                                ${task.description}
                                            </div>
                                        </div>
                                        <div style="text-align: right;">
                                            <div style="color: #34C759; font-weight: 700;">+${task.reward}€</div>
                                        </div>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    ` : ''}

                    ${pendingApprovalTasks.length > 0 ? `
                        <div class="monthly-tasks-section">
                            <h4 style="color: #FF9500; margin-bottom: 12px;">⏳ En attente de validation (${pendingApprovalTasks.length})</h4>
                            ${pendingApprovalTasks.map(task => `
                                <div class="monthly-task-item" style="margin-bottom: 8px; padding: 12px; background: #fff8e1; border-radius: 8px; border-left: 4px solid #FF9500;">
                                    <div style="display: flex; justify-content: space-between; align-items: center;">
                                        <div>
                                            <div style="font-weight: 600; margin-bottom: 4px;">
                                                ${task.emoji} ${task.name}
                                            </div>
                                            <div style="font-size: 12px; color: #666;">
                                                ${task.description}
                                            </div>
                                        </div>
                                        <div style="text-align: right;">
                                            <div style="color: #FF9500; font-weight: 700;">+${task.reward}€</div>
                                        </div>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    ` : ''}

                    ${completedTasks.length > 0 ? `
                        <div class="monthly-tasks-section">
                            <h4 style="color: #34C759; margin-bottom: 12px;">🎉 Tâches terminées (${completedTasks.length})</h4>
                            ${completedTasks.map(task => `
                                <div class="monthly-task-item" style="margin-bottom: 8px; padding: 12px; background: #f0fff4; border-radius: 8px; border-left: 4px solid #34C759;">
                                    <div style="display: flex; justify-content: space-between; align-items: center;">
                                        <div>
                                            <div style="font-weight: 600; margin-bottom: 4px;">
                                                ${task.emoji} ${task.name}
                                            </div>
                                            <div style="font-size: 12px; color: #666;">
                                                Terminée le ${new Date(task.completedDate).toLocaleDateString('fr-FR')}
                                            </div>
                                        </div>
                                        <div style="text-align: right;">
                                            <div style="color: #34C759; font-weight: 700;">+${task.reward}€</div>
                                        </div>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    ` : ''}
                `}
            </div>
            <div class="modal-actions">
                <button class="btn" onclick="app.closeModal()">Fermer</button>
                ${monthlyTasks.length > 0 ? `
                    <button class="btn btn-secondary" onclick="app.closeModal(); app.regenerateMonthlyTasks('${walletId}')">
                        🔄 Régénérer
                    </button>
                ` : ''}
            </div>
        `);
    }

    regenerateMonthlyTasks(walletId) {
        const wallet = this.wallets.find(w => w.id === walletId);
        if (!wallet) return;

        // Confirmer la régénération
        if (!confirm(`Voulez-vous régénérer les tâches mensuelles pour ${wallet.childName} ?\n\nCela supprimera toutes les tâches mensuelles non terminées et en créera de nouvelles.`)) {
            return;
        }

        // Supprimer les tâches mensuelles non terminées
        if (wallet.tasks) {
            wallet.tasks = wallet.tasks.filter(t => !t.isMonthlyDefault || t.completed);
        }

        // Générer de nouvelles tâches
        const newTasks = this.generateMonthlyTasks(wallet);
        if (!wallet.tasks) wallet.tasks = [];
        wallet.tasks.push(...newTasks);

        // Marquer la régénération
        wallet.lastTaskGeneration = new Date().toISOString();

        this.saveData();
        this.render();
        this.showNotification(`📋 Nouvelles tâches mensuelles générées pour ${wallet.childName} !`);
    }

    showDeleteWalletModal(walletId) {
        const wallet = this.wallets.find(w => w.id === walletId);
        if (!wallet) return;

        const totalTransactions = (wallet.transactions || []).length;
        const totalTasks = (wallet.tasks || []).filter(t => t.completed).length;
        const totalGoals = (wallet.goals || []).length;

        this.showModal(`
            <div class="modal-header">
                <h2>🗑️ Supprimer le portefeuille</h2>
                <p style="color: #dc3545; font-size: 14px; margin: 8px 0 0 0;">
                    ⚠️ Cette action est définitive et irréversible !
                </p>
            </div>
            <div class="wallet-delete-info">
                <h3>${wallet.childName}</h3>
                <div class="delete-stats">
                    <div class="delete-stat">
                        <strong>Solde actuel :</strong> ${wallet.balance.toFixed(2)}€
                    </div>
                    <div class="delete-stat">
                        <strong>Transactions :</strong> ${totalTransactions}
                    </div>
                    <div class="delete-stat">
                        <strong>Tâches terminées :</strong> ${totalTasks}
                    </div>
                    <div class="delete-stat">
                        <strong>Objectifs :</strong> ${totalGoals}
                    </div>
                </div>
                <div class="delete-warning">
                    <p><strong>Toutes ces données seront perdues définitivement.</strong></p>
                    <p>Tapez "<strong>${wallet.childName}</strong>" pour confirmer :</p>
                    <input type="text" id="confirmDelete" placeholder="Nom de l'enfant" style="width: 100%; margin-top: 8px; padding: 8px; border: 2px solid #e0e0e0; border-radius: 4px;">
                </div>
            </div>
            <div class="modal-actions">
                <button class="btn" onclick="app.closeModal()">Annuler</button>
                <button class="btn btn-danger" onclick="app.deleteWallet('${walletId}')">🗑️ Supprimer définitivement</button>
            </div>
        `);
    }

    deleteWallet(walletId) {
        const wallet = this.wallets.find(w => w.id === walletId);
        const confirmText = document.getElementById('confirmDelete').value.trim();
        
        if (!wallet) {
            this.showNotification('❌ Portefeuille introuvable');
            return;
        }

        if (confirmText !== wallet.childName) {
            this.showNotification('❌ Nom incorrect. Tapez exactement le nom de l\'enfant pour confirmer.');
            return;
        }

        // Marquer la suppression pour la synchronisation AVANT de supprimer localement
        try {
            if (this.syncService && this.syncService.syncEnabled) {
                this.syncService.addPendingChange('wallet_delete', {
                    walletId: walletId,
                    childName: wallet.childName,
                    timestamp: new Date().toISOString()
                });
                
                // Ajouter à la liste des suppressions
                const deletedWallets = JSON.parse(localStorage.getItem('deletedWallets')) || [];
                deletedWallets.push({
                    id: walletId,
                    childName: wallet.childName,
                    deletedAt: new Date().toISOString()
                });
                localStorage.setItem('deletedWallets', JSON.stringify(deletedWallets));
            }
        } catch (error) {
            console.log('Erreur lors de l\'ajout de la suppression à la sync:', error);
        }

        // Supprimer le portefeuille
        const walletIndex = this.wallets.findIndex(w => w.id === walletId);
        if (walletIndex !== -1) {
            this.wallets.splice(walletIndex, 1);
            
            // Si on était dans le détail de ce portefeuille, retourner à la liste
            if (this.currentWallet && this.currentWallet.id === walletId) {
                this.currentWallet = null;
            }
            
            this.saveData();
            this.closeModal();
            this.render();
            this.showNotification(`🗑️ Portefeuille de ${wallet.childName} supprimé définitivement`);
        }
    }

    // Fonction utilitaire pour forcer le nettoyage (pour le débogage)
    forceCleanupDeletedWallets() {
        console.log('🧹 Nettoyage forcé des portefeuilles supprimés...');
        this.cleanupDeletedWallets();
        this.render();
        this.showNotification('🧹 Nettoyage des portefeuilles supprimés effectué');
    }

    // Fonction pour afficher les statistiques de suppression (pour le débogage)
    showDeletionStats() {
        const deletedWallets = JSON.parse(localStorage.getItem('deletedWallets')) || [];
        const stats = {
            activeWallets: this.wallets.length,
            deletedWallets: deletedWallets.length,
            deletedList: deletedWallets.map(w => ({
                name: w.childName,
                deletedAt: new Date(w.deletedAt).toLocaleString()
            }))
        };
        
        console.log('📊 Statistiques de suppression:', stats);
        return stats;
    }

    applyTheme() {
        document.body.classList.toggle('dark-mode', this.isDarkMode);
    }

    showNotification(message) {
        // Remove existing notifications
        const existingNotifications = document.querySelectorAll('.notification');
        existingNotifications.forEach(n => n.remove());
        
        const notification = document.createElement('div');
        notification.className = 'notification';
        notification.textContent = message;
        document.body.appendChild(notification);
        
        // Add haptic feedback simulation
        if (navigator.vibrate) {
            navigator.vibrate(50);
        }
        
        setTimeout(() => notification.classList.add('show'), 100);
        setTimeout(() => {
            notification.classList.remove('show');
            setTimeout(() => notification.remove(), 400);
        }, 3000);
    }

    registerServiceWorker() {
        if (location.protocol === 'file:') {
            console.log('Service Worker désactivé en mode file://');
            return;
        }
        
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.register('sw.js')
                .then(registration => console.log('SW registered'))
                .catch(error => console.log('SW registration failed'));
        }
    }

    // Méthodes de synchronisation
    bindSyncEvents() {
        if (!this.syncService) {
            console.log('Pas de service de synchronisation - mode local uniquement');
            return;
        }
        
        try {
            // Écouter les événements de synchronisation
            window.addEventListener('dataSync', (event) => {
                console.log('📡 Données synchronisées:', event.detail);
                
                // Recharger les données depuis localStorage (mises à jour par le sync)
                this.wallets = JSON.parse(localStorage.getItem('wallets')) || [];
                this.render();
                
                // Afficher une notification discrète
                this.showNotification('🔄 Données synchronisées');
            });
        } catch (error) {
            console.log('Erreur lors de la liaison des événements de sync:', error);
        }
    }

    getSyncStatus() {
        if (!this.syncService) {
            return { enabled: false, message: 'Service non disponible' };
        }
        return this.syncService.getSyncStatus();
    }

    async forcSync() {
        if (!this.syncService) {
            this.showNotification('❌ Service de synchronisation non disponible');
            return;
        }

        try {
            this.showNotification('🔄 Synchronisation en cours...');
            await this.syncService.forcSync();
            this.showNotification('✅ Synchronisation terminée');
        } catch (error) {
            console.error('Erreur sync:', error);
            this.showNotification('❌ Erreur de synchronisation');
        }
    }

    getFamilyShareCode() {
        if (!this.syncService) {
            return null;
        }
        return this.syncService.generateShareCode();
    }

    async joinFamily(shareCode) {
        if (!this.syncService) {
            this.showNotification('❌ Service de synchronisation non disponible');
            return;
        }

        try {
            this.showNotification('👨‍👩‍👧‍👦 Rejoindre la famille...');
            await this.syncService.joinWithShareCode(shareCode);
            
            // Recharger les données
            this.wallets = JSON.parse(localStorage.getItem('wallets')) || [];
            this.render();
            
            this.showNotification('✅ Famille rejointe avec succès !');
        } catch (error) {
            console.error('Erreur join family:', error);
            this.showNotification('❌ Erreur lors de la connexion à la famille');
        }
    }

    showSyncModal() {
        const syncStatus = this.getSyncStatus();
        const shareCode = this.getFamilyShareCode();
        
        this.showModal(`
            <div class="modal-header">
                <h2>🔄 Synchronisation Multi-Appareils</h2>
            </div>
            
            <div class="sync-status">
                <h3>📊 État de la synchronisation</h3>
                <div class="status-grid">
                    <div class="status-item">
                        <span class="status-label">Statut:</span>
                        <span class="status-value ${syncStatus.enabled ? 'online' : 'offline'}">
                            ${syncStatus.enabled ? '✅ Activée' : '❌ Désactivée'}
                        </span>
                    </div>
                    <div class="status-item">
                        <span class="status-label">Connexion:</span>
                        <span class="status-value ${syncStatus.online ? 'online' : 'offline'}">
                            ${syncStatus.online ? '🌐 En ligne' : '📴 Hors ligne'}
                        </span>
                    </div>
                    <div class="status-item">
                        <span class="status-label">Modifications en attente:</span>
                        <span class="status-value">${syncStatus.pendingChanges || 0}</span>
                    </div>
                    <div class="status-item">
                        <span class="status-label">Dernière sync:</span>
                        <span class="status-value">
                            ${syncStatus.lastSync ? new Date(syncStatus.lastSync).toLocaleString('fr-FR') : 'Jamais'}
                        </span>
                    </div>
                </div>
            </div>

            <div class="sync-actions">
                <h3>🔗 Partager avec d'autres appareils</h3>
                <p>Utilisez ce code pour synchroniser vos données sur d'autres appareils :</p>
                <div class="share-code-container">
                    <div class="share-code" id="shareCode">${shareCode || 'N/A'}</div>
                    <button class="btn btn-small" onclick="app.copyShareCode()">📋 Copier</button>
                </div>
                
                <h3>👨‍👩‍👧‍👦 Rejoindre une famille</h3>
                <p>Entrez le code partagé par un autre appareil :</p>
                <div class="join-family-form">
                    <input type="text" id="joinCode" placeholder="Code famille (ex: ABC12345)" maxlength="8" style="text-transform: uppercase;">
                    <button class="btn btn-primary" onclick="app.joinFamilyFromModal()">Rejoindre</button>
                </div>
            </div>

            <div class="modal-actions">
                <button class="btn btn-primary" onclick="app.forcSync()">🔄 Synchroniser maintenant</button>
                <button class="btn" onclick="app.closeModal()">Fermer</button>
            </div>
        `);
    }

    copyShareCode() {
        const shareCode = document.getElementById('shareCode').textContent;
        if (navigator.clipboard) {
            navigator.clipboard.writeText(shareCode).then(() => {
                this.showNotification('📋 Code copié dans le presse-papiers');
            });
        } else {
            // Fallback pour les navigateurs plus anciens
            const textArea = document.createElement('textarea');
            textArea.value = shareCode;
            document.body.appendChild(textArea);
            textArea.select();
            document.execCommand('copy');
            document.body.removeChild(textArea);
            this.showNotification('📋 Code copié');
        }
    }

    joinFamilyFromModal() {
        const joinCode = document.getElementById('joinCode').value.trim().toUpperCase();
        if (!joinCode) {
            this.showNotification('❌ Veuillez entrer un code famille');
            return;
        }
        
        if (joinCode.length !== 8) {
            this.showNotification('❌ Le code doit contenir 8 caractères');
            return;
        }
        
        this.closeModal();
        this.joinFamily(joinCode);
    }

    showWelcomeMessage() {
        this.showModal(`
            <div class="modal-header">
                <h2>👋 Bienvenue dans KidsWallet</h2>
            </div>
            <div style="text-align: center; padding: 20px;">
                <p style="margin-bottom: 16px;">🎉 Votre porte‑monnaie virtuel est prêt !</p>
                
                <div style="background: #f8f9fa; padding: 16px; border-radius: 12px; margin: 16px 0; text-align: left;">
                    <h4>🚀 Pour commencer :</h4>
                    <p>1. Cliquez sur <strong>"👨‍👩‍👧‍👦 Parent"</strong> pour accéder au mode parent</p>
                    <p>2. Créez votre premier porte‑monnaie</p>
                    <p>3. Explorez toutes les fonctionnalités !</p>
                </div>
                
                <div style="background: #fff3cd; padding: 12px; border-radius: 8px; margin: 16px 0; font-size: 14px;">
                    <strong>💡 Astuce :</strong> Aucun PIN n'est défini par défaut.<br>
                    Vous pouvez en créer un dans les réglages pour sécuriser l'accès parent.
                </div>
            </div>
            <div class="modal-actions">
                <button class="btn btn-primary" onclick="app.closeModal(); app.setMode('parent');">
                    👨‍👩‍👧‍👦 Commencer en mode parent
                </button>
                <button class="btn" onclick="app.closeModal()">
                    Plus tard
                </button>
            </div>
        `);
    }

    // Effet ripple pour les boutons
    addRippleEffect(element) {
        const ripple = document.createElement('span');
        const rect = element.getBoundingClientRect();
        const size = Math.max(rect.width, rect.height);
        const x = event.clientX - rect.left - size / 2;
        const y = event.clientY - rect.top - size / 2;
        
        ripple.style.cssText = `
            position: absolute;
            width: ${size}px;
            height: ${size}px;
            left: ${x}px;
            top: ${y}px;
            background: rgba(255,255,255,0.5);
            border-radius: 50%;
            transform: scale(0);
            animation: ripple 0.6s linear;
            pointer-events: none;
            z-index: 1000;
        `;
        
        element.style.position = 'relative';
        element.style.overflow = 'hidden';
        element.appendChild(ripple);
        
        setTimeout(() => ripple.remove(), 600);
    }

    // Navigation par onglets avec gestes
    navigateTab(direction) {
        const tabs = ['wallets', 'goals', 'tasks'];
        if (this.currentMode === 'parent') tabs.push('settings');
        
        const currentIndex = tabs.indexOf(this.currentView);
        let newIndex = currentIndex + direction;
        
        if (newIndex < 0) newIndex = tabs.length - 1;
        if (newIndex >= tabs.length) newIndex = 0;
        
        this.setView(tabs[newIndex]);
        this.showNotification(`📱 ${tabs[newIndex].charAt(0).toUpperCase() + tabs[newIndex].slice(1)}`);
    }

    // Animation de chargement
    showLoading(element) {
        element.classList.add('loading');
        setTimeout(() => element.classList.remove('loading'), 1000);
    }

    // Validation en temps réel des formulaires
    validateForm(formId) {
        const form = document.getElementById(formId);
        if (!form) return false;
        
        const inputs = form.querySelectorAll('input[required]');
        let isValid = true;
        
        inputs.forEach(input => {
            if (!input.value.trim()) {
                input.style.borderColor = '#FF3B30';
                input.style.boxShadow = '0 0 0 4px rgba(255,59,48,0.1)';
                isValid = false;
            } else {
                input.style.borderColor = '#34C759';
                input.style.boxShadow = '0 0 0 4px rgba(52,199,89,0.1)';
            }
        });
        
        return isValid;
    }

    // Création rapide d'objectifs prédéfinis
    quickCreateGoal(emoji, name, amount) {
        const wallet = this.wallets[0];
        if (!wallet.goals) wallet.goals = [];
        
        const goal = {
            id: Date.now().toString(),
            name,
            amount,
            emoji,
            description: `Objectif ${name} créé rapidement`,
            createdDate: new Date().toISOString()
        };

        wallet.goals.push(goal);
        this.saveData();
        this.render();
        this.showNotification(`🎯 Objectif "${name}" créé rapidement !`);
    }

    // Création rapide de tâches prédéfinies
    quickCreateTask(emoji, name, reward) {
        if (this.wallets.length === 0) {
            this.showNotification('❌ Créez d\'abord un porte‑monnaie');
            return;
        }

        // Toujours demander le choix du portefeuille, même s'il n'y en a qu'un
        this.showModal(`
            <div class="modal-header">
                <h2>✅ Création rapide : ${name}</h2>
            </div>
            <div class="form-group">
                <label>Choisir le portefeuille :</label>
                <select id="quickTaskWallet">
                    <option value="global">Tous les portefeuilles</option>
                    ${this.wallets.map(w => `<option value="${w.id}">${w.childName}</option>`).join('')}
                </select>
            </div>
            <div style="text-align: center; margin: 16px 0;">
                <div style="font-size: 32px; margin-bottom: 8px;">${emoji}</div>
                <div style="font-weight: 600; margin-bottom: 4px;">${name}</div>
                <div style="color: #34C759; font-weight: 700;">Récompense: ${reward}€</div>
            </div>
            <div class="modal-actions">
                <button class="btn" onclick="app.closeModal()">Annuler</button>
                <button class="btn btn-primary" onclick="app.createQuickTask('${emoji}', '${name}', ${reward})">Créer</button>
            </div>
        `);
    }

    // Créer une tâche rapide avec le portefeuille sélectionné
    createQuickTask(emoji, name, reward) {
        const walletId = document.getElementById('quickTaskWallet').value;
        
        const task = {
            id: Date.now().toString(),
            name,
            description: `Tâche ${name}`,
            reward,
            emoji,
            completed: false,
            createdDate: new Date().toISOString(),
            isGlobal: walletId === 'global'
        };

        if (walletId === 'global') {
            // Tâche globale : ajouter à tous les portefeuilles
            this.wallets.forEach(wallet => {
                if (!wallet.tasks) wallet.tasks = [];
                wallet.tasks.push({
                    ...task,
                    id: Date.now().toString() + '_' + wallet.id // ID unique par portefeuille
                });
            });
            this.saveData();
            this.closeModal();
            this.render();
            this.showNotification(`✅ Tâche globale "${name}" créée pour tous les portefeuilles !`);
        } else {
            // Tâche spécifique à un portefeuille
            const wallet = this.wallets.find(w => w.id === walletId);
            
            if (!wallet) {
                this.showNotification('❌ Portefeuille introuvable');
                return;
            }

            if (!wallet.tasks) wallet.tasks = [];
            wallet.tasks.push(task);
            this.saveData();
            this.closeModal();
            this.render();
            this.showNotification(`✅ Tâche "${name}" créée pour ${wallet.childName} !`);
        }
    }

    // Afficher toutes les tâches terminées
    showAllCompletedTasks() {
        // Récupérer toutes les tâches terminées de tous les portefeuilles
        let allCompletedTasks = [];
        this.wallets.forEach(wallet => {
            if (wallet.tasks) {
                const completedTasks = wallet.tasks.filter(t => t.completed);
                completedTasks.forEach(task => {
                    allCompletedTasks.push({
                        ...task,
                        walletName: wallet.childName
                    });
                });
            }
        });
        
        // Trier par date de completion (plus récent en premier)
        allCompletedTasks.sort((a, b) => new Date(b.completedDate) - new Date(a.completedDate));
        
        this.showModal(`
            <div class="modal-header">
                <h2>🏆 Toutes les tâches terminées</h2>
            </div>
            <div style="max-height: 400px; overflow-y: auto;">
                ${allCompletedTasks.length === 0 ? `
                    <p style="text-align: center; color: #666;">Aucune tâche terminée</p>
                ` : allCompletedTasks.map(task => {
                    const completedDate = new Date(task.completedDate);
                    const isToday = completedDate.toDateString() === new Date().toDateString();
                    const isYesterday = completedDate.toDateString() === new Date(Date.now() - 86400000).toDateString();
                    
                    let dateText = completedDate.toLocaleDateString('fr-FR');
                    if (isToday) dateText = "Aujourd'hui";
                    else if (isYesterday) dateText = "Hier";
                    
                    return `
                        <div class="completed-task-item" style="margin-bottom: 12px; padding: 16px; background: #f8f9fa; border-radius: 12px; display: flex; justify-content: space-between; align-items: center;">
                            <div class="completed-task-info">
                                <div class="completed-task-header" style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px;">
                                    <span class="task-icon-small" style="font-size: 16px;">${task.emoji}</span>
                                    <span class="completed-task-name" style="font-weight: 600;">${task.name}</span>
                                    <span class="completed-task-reward" style="color: #34C759; font-weight: 700;">+${task.reward}€</span>
                                </div>
                                <div class="completed-task-date" style="font-size: 12px; color: #666;">
                                    ${task.walletName} • ${dateText} à ${completedDate.toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'})}
                                </div>
                            </div>
                            <div class="completed-task-status" style="font-size: 20px;">✅</div>
                        </div>
                    `;
                }).join('')}
            </div>
            <div class="modal-actions">
                <button class="btn btn-primary" onclick="app.closeModal()">Fermer</button>
            </div>
        `);
    }

    showAllTransactions() {
        const wallet = this.currentWallet;
        const transactions = wallet.transactions || [];
        
        this.showModal(`
            <div class="modal-header">
                <h2>📊 Toutes les transactions</h2>
            </div>
            <div style="max-height: 400px; overflow-y: auto;">
                ${transactions.length === 0 ? `
                    <p style="text-align: center; color: #666;">Aucune transaction</p>
                ` : transactions.map(transaction => {
                    let icon = '💰';
                    let typeLabel = '';
                    
                    switch(transaction.type) {
                        case 'task':
                            icon = '✅';
                            typeLabel = 'Tâche';
                            break;
                        case 'allocation':
                            icon = '📅';
                            typeLabel = 'Allocation';
                            break;
                        case 'addition':
                            icon = '➕';
                            typeLabel = 'Ajout';
                            break;
                        case 'deduction':
                            icon = '➖';
                            typeLabel = 'Retrait';
                            break;
                        default:
                            icon = '💰';
                            typeLabel = 'Transaction';
                    }
                    
                    return `
                        <div class="transaction-item" style="margin-bottom: 8px; padding: 12px; background: #f8f9fa; border-radius: 8px;">
                            <div class="transaction-info">
                                <h4 style="margin: 0 0 4px 0;">${icon} ${transaction.description}</h4>
                                <div class="transaction-date" style="font-size: 12px;">
                                    ${typeLabel} • ${new Date(transaction.date).toLocaleDateString('fr-FR')} à ${new Date(transaction.date).toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'})}
                                </div>
                            </div>
                            <div class="transaction-amount ${transaction.amount >= 0 ? 'positive' : 'negative'}" style="font-weight: 600;">
                                ${transaction.amount >= 0 ? '+' : ''}${transaction.amount.toFixed(2)}€
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
            <div class="modal-actions">
                <button class="btn btn-primary" onclick="app.closeModal()">Fermer</button>
            </div>
        `);
    }
}

// Initialize app
const app = new KidsWallet();