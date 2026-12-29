const GYM_STORE_KEY = "gym_store_v1";

const DEFAULT_GYM_STORE = {
  members: [],
  benefits: []
};

function cleanRutDigits(rutStr) {
  return String(rutStr || "").replace(/[^0-9kK]/g, "").toUpperCase();
}

function normalizeRut(rutStr) {
  const clean = cleanRutDigits(rutStr);
  if (clean.length < 2) return String(rutStr || "").trim().toUpperCase();
  const body = clean.slice(0, -1);
  const dv = clean.slice(-1);
  const bodyFormatted = body.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${bodyFormatted}-${dv}`;
}

function isValidChileanRut(rutStr) {
  const clean = cleanRutDigits(rutStr);
  if (!/^\d{7,8}[0-9K]$/.test(clean)) return false;
  const body = clean.slice(0, -1);
  const dv = clean.slice(-1);
  let sum = 0;
  let mul = 2;
  for (let i = body.length - 1; i >= 0; i--) {
    sum += Number(body[i]) * mul;
    mul = mul === 7 ? 2 : mul + 1;
  }
  const mod = 11 - (sum % 11);
  const expected = mod === 11 ? "0" : mod === 10 ? "K" : String(mod);
  return dv === expected;
}

function loadGymStore() {
  try {
    const raw = localStorage.getItem(GYM_STORE_KEY);
    if (!raw) {
      const fresh = { members: [], benefits: [] };
      localStorage.setItem(GYM_STORE_KEY, JSON.stringify(fresh));
      return fresh;
    }
    const parsed = JSON.parse(raw);
    return {
      members: Array.isArray(parsed?.members) ? parsed.members : [],
      benefits: Array.isArray(parsed?.benefits) ? parsed.benefits : []
    };
  } catch {
    return { members: [], benefits: [] };
  }
}

function saveGymStore(nextStore) {
  const normalized = {
    members: Array.isArray(nextStore?.members) ? nextStore.members : [],
    benefits: Array.isArray(nextStore?.benefits) ? nextStore.benefits : []
  };
  localStorage.setItem(GYM_STORE_KEY, JSON.stringify(normalized));
  return normalized;
}

function findMemberByRut(rutStr) {
  const target = cleanRutDigits(rutStr);
  if (!target) return null;
  const store = loadGymStore();
  return store.members.find((m) => cleanRutDigits(m.rut) === target) || null;
}
