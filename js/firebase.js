// ============================================================================
// CONEXÃO COM O FIREBASE
// O sistema integrado conversa com os DOIS bancos que já existiam,
// então nenhum dado precisou ser migrado:
//   - "eref" → projeto erefif-20e2c (Secretaria + Biblioteca + login)
//   - "ped"  → projeto gen-lang-client-0113178044 (Pedagógico)
// ============================================================================
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.0/firebase-app.js';
import {
    getFirestore, collection, doc, getDocs, addDoc, updateDoc, deleteDoc, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/11.0.0/firebase-firestore.js';
import {
    getAuth, signInWithEmailAndPassword, signOut
} from 'https://www.gstatic.com/firebasejs/11.0.0/firebase-auth.js';

const configEref = {
    apiKey: 'AIzaSyC9Re8fIJitOsmiThVx0V2SAuTJjLf3hTg',
    authDomain: 'erefif-20e2c.firebaseapp.com',
    projectId: 'erefif-20e2c',
    storageBucket: 'erefif-20e2c.firebasestorage.app',
    messagingSenderId: '883192289689',
    appId: '1:883192289689:web:e64e163b0d968d655d1b08'
};

const configPedagogico = {
    apiKey: 'AIzaSyAurwNOe20E-ky9ThRMy3lGspdlJdH3XfY',
    authDomain: 'gen-lang-client-0113178044.firebaseapp.com',
    projectId: 'gen-lang-client-0113178044',
    storageBucket: 'gen-lang-client-0113178044.firebasestorage.app',
    messagingSenderId: '360412491290',
    appId: '1:360412491290:web:f8ed86bc3e74be7f092ba3'
};
const PEDAGOGICO_DATABASE_ID = 'ai-studio-c78956be-56e7-4b63-a053-09dc58b9de00';

const appEref = initializeApp(configEref);
const appPed = initializeApp(configPedagogico, 'pedagogico');

export const bancos = {
    eref: getFirestore(appEref),
    ped: getFirestore(appPed, PEDAGOGICO_DATABASE_ID)
};

export const auth = getAuth(appEref);

export const fs = { collection, doc, getDocs, addDoc, updateDoc, deleteDoc, serverTimestamp };
export const authApi = { signInWithEmailAndPassword, signOut };
