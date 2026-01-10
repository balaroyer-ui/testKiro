/**
 * Module de sécurité pour KidsWallet
 * Phase 1: Sanitisation XSS + Chiffrement PIN + Validation
 */

class SecurityManager {
    constructor() {
        this.saltKey = 'kidswallet_security_2024';
    }

    /**
     * Sanitise les entrées utilisateur pour prévenir les attaques XSS
     */
    sanitizeInput(input) {
        if (typeof input !== 'string') return input;
        
        return input
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#x27;')
            .replace(/\//g, '&#x2F;')
            .replace(/\\/g, '&#x5C;')
            .trim();
    }

    /**
     * Sanitise les entrées HTML pour l'affichage sécurisé
     */
    sanitizeHtml(html) {
        const div = document.createElement('div');
        div.textContent = html;
        return div.innerHTML;
    }

    /**
     * Valide un nom d'enfant
     */
    validateChildName(name) {
        if (!name || typeof name !== 'string') return false;
        
        const sanitized = this.sanitizeInput(name);
        
        // Nom entre 1 et 50 caractères, lettres et espaces uniquement
        const nameRegex = /^[a-zA-ZÀ-ÿ\u00C0-\u017F\s]{1,50}$/;
        
        return nameRegex.test(sanitized) && sanitized.length >= 1;
    }

    /**
     * Valide un montant financier
     */
    validateAmount(amount) {
        const num = parseFloat(amount);
        
        // Montant entre 0 et 10000€, avec maximum 2 décimales
        return !isNaN(num) && 
               num >= 0 && 
               num <= 10000 && 
               Number.isFinite(num) &&
               (num * 100) % 1 === 0; // Vérifier max 2 décimales
    }

    /**
     * Valide une description
     */
    validateDescription(description) {
        if (!description || typeof description !== 'string') return false;
        
        const sanitized = this.sanitizeInput(description);
        
        // Description entre 1 et 200 caractères
        return sanitized.length >= 1 && 
               sanitized.length <= 200 &&
               !/[<>{}]/.test(sanitized); // Pas de caractères dangereux
    }

    /**
     * Valide un PIN parental
     */
    validatePin(pin) {
        if (!pin || typeof pin !== 'string') return false;
        
        // PIN entre 4 et 20 caractères, chiffres et lettres
        const pinRegex = /^[a-zA-Z0-9]{4,20}$/;
        
        return pinRegex.test(pin);
    }

    /**
     * Valide un taux d'intérêt
     */
    validateInterestRate(rate) {
        const num = parseFloat(rate);
        
        // Taux entre 0.1% et 10%
        return !isNaN(num) && 
               num >= 0.1 && 
               num <= 10 && 
               Number.isFinite(num);
    }

    /**
     * Hache un PIN de manière sécurisée
     */
    async hashPin(pin) {
        try {
            if (!this.validatePin(pin)) {
                throw new Error('PIN invalide');
            }

            const encoder = new TextEncoder();
            const data = encoder.encode(pin + this.saltKey);
            const hashBuffer = await crypto.subtle.digest('SHA-256', data);
            
            return Array.from(new Uint8Array(hashBuffer))
                .map(b => b.toString(16).padStart(2, '0'))
                .join('');
        } catch (error) {
            console.error('Erreur lors du hachage du PIN:', error);
            // Fallback pour les navigateurs plus anciens
            return this.fallbackHash(pin);
        }
    }

    /**
     * Hachage de secours pour les navigateurs sans crypto.subtle
     */
    fallbackHash(pin) {
        let hash = 0;
        const str = pin + this.saltKey;
        
        for (let i = 0; i < str.length; i++) {
            const char = str.charCodeAt(i);
            hash = ((hash << 5) - hash) + char;
            hash = hash & hash; // Convertir en 32bit
        }
        
        return Math.abs(hash).toString(16);
    }

    /**
     * Vérifie un PIN contre son hash
     */
    async verifyPin(pin, hash) {
        try {
            const pinHash = await this.hashPin(pin);
            return pinHash === hash;
        } catch (error) {
            console.error('Erreur lors de la vérification du PIN:', error);
            return false;
        }
    }

    /**
     * Nettoie et valide les données d'un portefeuille
     */
    sanitizeWalletData(wallet) {
        if (!wallet || typeof wallet !== 'object') return null;

        const sanitized = {
            id: wallet.id, // ID technique, pas de sanitisation
            childName: this.sanitizeInput(wallet.childName || ''),
            balance: this.validateAmount(wallet.balance) ? parseFloat(wallet.balance) : 0,
            monthlyAllocation: this.validateAmount(wallet.monthlyAllocation) ? parseFloat(wallet.monthlyAllocation) : 20,
            transactions: Array.isArray(wallet.transactions) ? 
                wallet.transactions.map(t => this.sanitizeTransaction(t)).filter(Boolean) : [],
            goals: Array.isArray(wallet.goals) ? 
                wallet.goals.map(g => this.sanitizeGoal(g)).filter(Boolean) : [],
            tasks: Array.isArray(wallet.tasks) ? 
                wallet.tasks.map(t => this.sanitizeTask(t)).filter(Boolean) : [],
            lastAllocation: wallet.lastAllocation,
            lastTaskGeneration: wallet.lastTaskGeneration,
            savingsAccount: wallet.savingsAccount ? this.sanitizeSavingsAccount(wallet.savingsAccount) : null
        };

        // Valider le nom d'enfant
        if (!this.validateChildName(sanitized.childName)) {
            console.warn('Nom d\'enfant invalide détecté:', wallet.childName);
            return null;
        }

        return sanitized;
    }

    /**
     * Nettoie et valide une transaction
     */
    sanitizeTransaction(transaction) {
        if (!transaction || typeof transaction !== 'object') return null;

        return {
            id: transaction.id,
            amount: this.validateAmount(Math.abs(transaction.amount)) ? parseFloat(transaction.amount) : 0,
            type: this.sanitizeInput(transaction.type || 'unknown'),
            description: this.validateDescription(transaction.description || '') ? 
                this.sanitizeInput(transaction.description) : 'Transaction',
            date: transaction.date,
            status: this.sanitizeInput(transaction.status || 'completed')
        };
    }

    /**
     * Nettoie et valide un objectif
     */
    sanitizeGoal(goal) {
        if (!goal || typeof goal !== 'object') return null;

        const description = goal.description || '';
        
        return {
            id: goal.id,
            name: this.validateDescription(goal.name || '') ? 
                this.sanitizeInput(goal.name) : 'Objectif',
            amount: this.validateAmount(goal.amount) ? parseFloat(goal.amount) : 0,
            emoji: this.sanitizeInput(goal.emoji || '🎯').substring(0, 4), // Limiter les emojis
            description: this.validateDescription(description) ? 
                this.sanitizeInput(description) : '',
            createdDate: goal.createdDate,
            notified: Boolean(goal.notified)
        };
    }

    /**
     * Nettoie et valide une tâche
     */
    sanitizeTask(task) {
        if (!task || typeof task !== 'object') return null;

        return {
            id: task.id,
            name: this.validateDescription(task.name || '') ? 
                this.sanitizeInput(task.name) : 'Tâche',
            description: this.validateDescription(task.description || '') ? 
                this.sanitizeInput(task.description) : '',
            reward: this.validateAmount(task.reward) ? parseFloat(task.reward) : 0,
            emoji: this.sanitizeInput(task.emoji || '✅').substring(0, 4),
            completed: Boolean(task.completed),
            createdDate: task.createdDate,
            completedDate: task.completedDate,
            approvalStatus: this.sanitizeInput(task.approvalStatus || 'none'),
            approvalDate: task.approvalDate
        };
    }

    /**
     * Nettoie et valide un compte d'épargne
     */
    sanitizeSavingsAccount(savings) {
        if (!savings || typeof savings !== 'object') return null;

        return {
            id: savings.id,
            name: this.validateDescription(savings.name || '') ? 
                this.sanitizeInput(savings.name) : 'Mon épargne',
            balance: this.validateAmount(savings.balance) ? parseFloat(savings.balance) : 0,
            interestRate: this.validateInterestRate(savings.interestRate) ? 
                parseFloat(savings.interestRate) : 2.0,
            interestType: ['simple', 'compound'].includes(savings.interestType) ? 
                savings.interestType : 'compound',
            frequency: ['weekly', 'monthly'].includes(savings.frequency) ? 
                savings.frequency : 'monthly',
            isActive: Boolean(savings.isActive),
            maxBalance: savings.maxBalance && this.validateAmount(savings.maxBalance) ? 
                parseFloat(savings.maxBalance) : null,
            createdDate: savings.createdDate,
            lastInterestDate: savings.lastInterestDate,
            transactions: Array.isArray(savings.transactions) ? 
                savings.transactions.map(t => this.sanitizeTransaction(t)).filter(Boolean) : []
        };
    }

    /**
     * Log sécurisé des actions sensibles
     */
    logSecurityEvent(action, details = {}) {
        const logEntry = {
            timestamp: new Date().toISOString(),
            action: this.sanitizeInput(action),
            userAgent: navigator.userAgent.substring(0, 100),
            url: window.location.href,
            ...details
        };

        console.log('🔒 Security Event:', logEntry);
        
        // Stocker les logs de sécurité (limité à 50 entrées)
        try {
            const logs = JSON.parse(localStorage.getItem('security_logs') || '[]');
            logs.push(logEntry);
            
            if (logs.length > 50) {
                logs.splice(0, logs.length - 50);
            }
            
            localStorage.setItem('security_logs', JSON.stringify(logs));
        } catch (error) {
            console.error('Erreur lors de l\'enregistrement du log de sécurité:', error);
        }
    }

    /**
     * Vérifie l'intégrité des données
     */
    validateDataIntegrity(data) {
        if (!data || typeof data !== 'object') return false;
        
        // Vérifications de base
        if (!Array.isArray(data.wallets)) return false;
        
        // Vérifier chaque portefeuille
        for (const wallet of data.wallets) {
            if (!this.sanitizeWalletData(wallet)) {
                this.logSecurityEvent('data_integrity_violation', {
                    walletId: wallet?.id,
                    issue: 'invalid_wallet_data'
                });
                return false;
            }
        }
        
        return true;
    }
}

// Instance globale du gestionnaire de sécurité
window.SecurityManager = new SecurityManager();

// Export pour utilisation dans d'autres modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = SecurityManager;
}