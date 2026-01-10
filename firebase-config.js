// Configuration Firebase pour KidsWallet

// Configuration Firebase
const firebaseConfig = {
    apiKey: "AIzaSyAhmoRybwBDFpfEoc0SWmFjNsf8tcHbTK8",
    authDomain: "kidswallet-b0ba3.firebaseapp.com",
    projectId: "kidswallet-b0ba3",
    storageBucket: "kidswallet-b0ba3.firebasestorage.app",
    messagingSenderId: "1048820811306",
    appId: "1:1048820811306:web:ba34a9adeb556b91bbe553",
    measurementId: "G-9RJDVW91PH"
};

// Fonction pour initialiser Firebase (sera appelée automatiquement)
function initializeFirebase() {
    try {
        console.log('🔥 Initialisation de Firebase...');
        
        // Vérifier que Firebase est chargé
        if (typeof firebase === 'undefined') {
            console.error('❌ Firebase SDK non chargé');
            return null;
        }
        
        // Initialiser Firebase
        const app = firebase.initializeApp(firebaseConfig);
        console.log('✅ Firebase app initialisée');
        
        // Initialiser Firestore
        const db = firebase.firestore();
        console.log('✅ Firestore initialisé');
        
        // Rendre disponible globalement
        window.firebaseApp = app;
        window.firebaseDb = db;
        
        console.log('🔥 Firebase initialisé avec succès');
        console.log('📊 Projet:', firebaseConfig.projectId);
        
        return { app, db };
    } catch (error) {
        console.error('❌ Erreur lors de l\'initialisation Firebase:', error);
        return null;
    }
}

// Exporter la configuration et la fonction
window.firebaseConfig = firebaseConfig;
window.initializeFirebase = initializeFirebase;

// Initialiser automatiquement quand le DOM est prêt
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        setTimeout(initializeFirebase, 100);
    });
} else {
    // DOM déjà chargé
    setTimeout(initializeFirebase, 100);
}

console.log('📋 Configuration Firebase chargée pour le projet:', firebaseConfig.projectId);