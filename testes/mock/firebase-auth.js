const auth = { currentUser: JSON.parse(sessionStorage.getItem('__mockUser') || 'null'), authStateReady: async () => {} };
export function getAuth() { return auth; }
export async function signInWithEmailAndPassword(a, email, senha) {
  if (senha !== 'teste123') { const e = new Error('bad'); e.code = 'auth/invalid-credential'; throw e; }
  a.currentUser = { email }; sessionStorage.setItem('__mockUser', JSON.stringify(a.currentUser)); return { user: a.currentUser };
}
export async function signOut(a) { a.currentUser = null; sessionStorage.removeItem('__mockUser'); }
