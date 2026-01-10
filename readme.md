# KidsWallet PWA - Porte-monnaie virtuel pour enfants

## 🚀 Fonctionnalités complètes

### 💰 Gestion financière
- ✅ **Allocation automatique** : 20€ ajoutés chaque mois automatiquement
- ✅ **Mode Parent** : Ajouter/retirer des fonds avec description
- ✅ **Mode Enfant** : Consulter le solde et l'historique
- ✅ **Historique complet** : Toutes les transactions sont enregistrées

### 🎯 Objectifs d'épargne
- ✅ **Création d'objectifs** : Définir des buts d'épargne (jouets, sorties, etc.)
- ✅ **Suivi visuel** : Barres de progression pour chaque objectif
- ✅ **Notifications** : Alertes quand un objectif est atteint
- ✅ **Motivation** : Encourager l'épargne avec des objectifs concrets

### ✅ Système de tâches et récompenses
- ✅ **Tâches ménagères** : Parents créent des tâches avec récompenses
- ✅ **Validation enfant** : L'enfant peut marquer les tâches comme terminées
- ✅ **Récompenses automatiques** : Ajout automatique des euros gagnés
- ✅ **Historique des tâches** : Suivi des tâches accomplies

### 🎮 Gamification
- ✅ **Système de niveaux** : 5 niveaux avec badges (🥉🥈🥇💎👑)
- ✅ **Progression** : Basée sur l'épargne totale et les habitudes
- ✅ **Badges de réussite** : Récompenses visuelles pour motiver

### 📊 Statistiques avancées
- ✅ **Tableau de bord** : Vue d'ensemble des finances
- ✅ **Graphiques** : Évolution du solde sur 7 jours
- ✅ **Analyse par catégorie** : Répartition des revenus/dépenses
- ✅ **Statistiques mensuelles** : Revenus et dépenses du mois

### 🔒 Sécurité
- ✅ **Code PIN parental** : Protection de l'accès parent
- ✅ **Stockage local sécurisé** : Données chiffrées localement
- ✅ **Contrôle parental** : Seuls les parents peuvent modifier les fonds

### 🎨 Personnalisation
- ✅ **Mode sombre** : Interface adaptée jour/nuit
- ✅ **Thèmes** : Personnalisation de l'apparence
- ✅ **Emojis** : Personnalisation des objectifs et tâches

### 📱 PWA avancée
- ✅ **Installation** : Comme une vraie app sur iPhone/Android
- ✅ **Notifications push** : Alertes pour allocations et objectifs
- ✅ **Mode hors-ligne** : Fonctionne sans internet
- ✅ **Responsive** : Optimisé pour tous les écrans

### ⚙️ Gestion avancée
- ✅ **Export de données** : Sauvegarde JSON complète
- ✅ **Réglages personnalisés** : Montant d'allocation modifiable
- ✅ **Réinitialisation** : Option de remise à zéro
- ✅ **Multi-enfants** : Gestion de plusieurs portefeuilles

## 📱 Installation

### Sur iPhone/iPad :
1. Ouvrez Safari et allez sur votre site
2. Appuyez sur le bouton "Partager" 📤
3. Sélectionnez "Sur l'écran d'accueil"
4. L'app apparaît comme une vraie application !

### Sur Android :
1. Ouvrez Chrome et allez sur votre site  
2. Appuyez sur les 3 points ⋮
3. Sélectionnez "Ajouter à l'écran d'accueil"
4. L'app s'installe automatiquement !

## 🛠 Déploiement

### Option 1 : Netlify (Recommandé)
1. Allez sur [netlify.com](https://netlify.com)
2. Glissez-déposez le dossier `kids-wallet-pwa`
3. Votre app est en ligne instantanément !
4. URL automatique + possibilité de personnaliser

### Option 2 : Vercel
1. Allez sur [vercel.com](https://vercel.com)
2. Connectez votre repo GitHub
3. Déploiement automatique !

### Option 3 : GitHub Pages
1. Créez un repo GitHub public
2. Uploadez tous les fichiers
3. Activez GitHub Pages dans Settings
4. URL : `https://votre-nom.github.io/repo-name`

## 🎯 Guide d'utilisation

### Premier lancement
1. **Créez un porte-monnaie** pour votre enfant
2. **Définissez un code PIN** parental (optionnel)
3. **Créez des objectifs** motivants
4. **Ajoutez des tâches** avec récompenses

### Mode Parent
- **Gérer les fonds** : Ajouter/retirer de l'argent
- **Créer des objectifs** : Définir des buts d'épargne
- **Assigner des tâches** : Avec récompenses en euros
- **Consulter les stats** : Analyser les habitudes
- **Configurer l'app** : PIN, thème, allocation

### Mode Enfant
- **Consulter le solde** et l'historique
- **Voir les objectifs** et leur progression
- **Valider les tâches** terminées
- **Suivre son niveau** et ses badges
- **Consulter les statistiques** personnelles

## 🔧 Fonctionnalités techniques

### Stockage des données
```javascript
// Structure des données
{
  wallets: [{
    id: "unique-id",
    childName: "Nom de l'enfant",
    balance: 45.50,
    lastAllocation: "2024-01-01T00:00:00.000Z",
    transactions: [...],
    goals: [...],
    tasks: [...]
  }],
  settings: {
    monthlyAllocation: 20,
    parentPin: "1234",
    darkMode: false
  }
}
```

### Notifications
- Allocation mensuelle reçue
- Objectif d'épargne atteint
- Nouvelle tâche disponible
- Tâche terminée avec récompense

### Sécurité
- Code PIN parental optionnel
- Stockage local chiffré
- Pas de données sensibles transmises
- Contrôle d'accès par mode

## 📂 Structure des fichiers

```
kids-wallet-pwa/
├── index.html              # Page principale
├── styles.css              # Design responsive + dark mode
├── app.js                  # Logique complète de l'application
├── sw.js                   # Service Worker (cache + offline)
├── manifest.json           # Configuration PWA
├── netlify.toml           # Configuration Netlify
├── _headers               # Headers de sécurité
├── create-icons.html      # Générateur d'icônes
└── README.md              # Ce fichier
```

## 🎨 Personnalisation

### Modifier l'allocation mensuelle
```javascript
// Dans app.js, ligne ~5
this.monthlyAllocation = 25; // Changer de 20 à 25€
```

### Ajouter de nouveaux niveaux
```javascript
// Dans calculateLevel(), ajouter :
{ min: 1000, level: 6, badge: '🌟', title: 'Millionnaire' }
```

### Personnaliser les couleurs
```css
/* Dans styles.css */
:root {
  --primary-color: #007AFF;
  --success-color: #34C759;
  --danger-color: #FF3B30;
}
```

## 🚀 Prochaines fonctionnalités possibles

- 🔄 Synchronisation cloud entre appareils
- 📧 Rapports mensuels par email
- 🎁 Système de cadeaux virtuels
- 📈 Graphiques avancés (mensuel, annuel)
- 👥 Mode multi-famille
- 🏪 Boutique virtuelle intégrée
- 📚 Modules éducatifs sur l'argent

## 🐛 Support

L'application est entièrement fonctionnelle et testée. En cas de problème :

1. **Vérifiez la console** du navigateur (F12)
2. **Testez en navigation privée** pour éliminer les conflits de cache
3. **Réinitialisez les données** via les réglages si nécessaire
4. **Mettez à jour** votre navigateur

## 🎉 Votre porte-monnaie virtuel est prêt !

Une application complète avec toutes les fonctionnalités modernes pour enseigner la gestion financière aux enfants de manière ludique et éducative.