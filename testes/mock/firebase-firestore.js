// Firestore falso em memória (apenas para testes locais)
const S = (globalThis.__FS ||= {});
const seed = globalThis.__SEED || {};
function banco(db) { return (S[db.k] ||= JSON.parse(JSON.stringify(seed[db.k] || {}))); }
function ts(v) { return v && v.__ts ? { toDate: () => new Date(v.__ts), seconds: Math.floor(v.__ts / 1000) } : v; }
export function getFirestore(app, dbId) { return { k: app.name === 'pedagogico' ? 'ped' : 'eref', dbId }; }
export function collection(db, nome) { return { db, nome }; }
export function doc(db, nome, id) { return { db, nome, id }; }
export async function getDocs(col) {
  if (globalThis.__FALHAR) throw new Error('offline');
  const arr = banco(col.db)[col.nome] || [];
  return { docs: arr.map(d => ({ id: d.id, data: () => Object.fromEntries(Object.entries(d).filter(([k]) => k !== 'id').map(([k, v]) => [k, ts(v)])) })) };
}
export async function addDoc(col, dados) {
  const b = banco(col.db); const id = 'id' + Math.random().toString(36).slice(2, 10);
  const limpo = JSON.parse(JSON.stringify(dados, (k, v) => (v && v.__server ? { __ts: Date.now() } : v)));
  (b[col.nome] ||= []).push({ id, ...limpo }); (globalThis.__WRITES ||= []).push(['add', col.db.k, col.nome, limpo]);
  return { id };
}
export async function updateDoc(ref, campos) {
  const item = (banco(ref.db)[ref.nome] || []).find(d => d.id === ref.id);
  if (!item) throw new Error('not found'); Object.assign(item, campos); (globalThis.__WRITES ||= []).push(['update', ref.db.k, ref.nome, ref.id, campos]);
}
export async function deleteDoc(ref) {
  const b = banco(ref.db); b[ref.nome] = (b[ref.nome] || []).filter(d => d.id !== ref.id); (globalThis.__WRITES ||= []).push(['delete', ref.db.k, ref.nome, ref.id]);
}
export function serverTimestamp() { return { __server: true }; }
