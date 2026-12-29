const GYM_STORE_KEY = "gym_store_v1";

const DEFAULT_GYM_STORE = {
  members: [],
  benefits: []
};

const SUPABASE_URL = "https://knjypfliizlifopebfha.supabase.co";
const SUPABASE_ANON_KEY = "Sb_publishable_Nm-FtePEdxq351tL4iTmxA_bBpMvBoX";

const SB_HEADERS = {
  apikey: SUPABASE_ANON_KEY,
  Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
  "Content-Type": "application/json"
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

async function fetchMemberByRutCloud(rutStr) {
  const rutClean = cleanRutDigits(rutStr);
  if (!rutClean) return null;

  const url = `${SUPABASE_URL}/rest/v1/members?rut_clean=eq.${encodeURIComponent(rutClean)}&select=*`;
  const res = await fetch(url, { headers: SB_HEADERS });
  if (!res.ok) throw new Error(`Supabase read error: ${res.status}`);

  const rows = await res.json();
  return Array.isArray(rows) && rows.length ? rows[0] : null;
}

async function upsertMemberCloud(member) {
  const rutClean = cleanRutDigits(member.rut);
  const payload = {
    rut_clean: rutClean,
    rut: normalizeRut(member.rut),
    name: String(member.name || "").trim(),
    plan: String(member.plan || "Plan Base").trim(),
    status: String(member.status || "activo").trim().toLowerCase(),
    valid_until: member.validUntil || null,
    benefits: Array.isArray(member.benefits) ? member.benefits : [],
    updated_at: new Date().toISOString()
  };

  const url = `${SUPABASE_URL}/rest/v1/members?on_conflict=rut_clean`;
  const res = await fetch(url, {
    method: "POST",
    headers: { ...SB_HEADERS, Prefer: "resolution=merge-duplicates,return=representation" },
    body: JSON.stringify(payload)
  });

  if (!res.ok) throw new Error(`Supabase write error: ${res.status}`);
  const rows = await res.json();
  return Array.isArray(rows) ? rows[0] : payload;
}

async function listMembersCloud() {
  const url = `${SUPABASE_URL}/rest/v1/members?select=*&order=name.asc`;
  const res = await fetch(url, { headers: SB_HEADERS });
  if (!res.ok) throw new Error(`Supabase list error: ${res.status}`);
  return await res.json();
}

