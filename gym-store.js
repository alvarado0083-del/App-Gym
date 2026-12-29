const GYM_STORE_KEY = "gym_store_v1";
const GYM_MEMBERS_MIRROR_KEY = "gym_shared_members_v1";
const GYM_STORE_EVENT = "gym-store-updated";

// Rellena estos dos datos de tu proyecto en Supabase para sincronizar entre equipos distintos.
// Si los dejas vacíos, funciona 100% en modo local (mismo equipo).
const GYM_SUPABASE_CONFIG = {
  url: "", // Ej: "https://TU-PROYECTO.supabase.co"
  anonKey: "", // Tu clave pública anon key
  membersTable: "gym_members",
  benefitsTable: "gym_benefits"
};

const DEFAULT_MEMBERS = [
  {
    rut: "11.111.111-1",
    name: "Camila Rojas",
    plan: "Plan Full / Black",
    status: "ACTIVO",
    validUntil: "2027-04-30",
    benefits: [
      "Acceso habilitado al gimnasio y sala de pesas",
      "2 pases de invitado al mes",
      "1 evaluación física y ajuste de rutina mensual"
    ]
  },
  {
    rut: "22.222.222-2",
    name: "Matías Fuentes",
    plan: "Plan Estándar",
    status: "POR VENCER",
    validUntil: "2026-12-20",
    benefits: [
      "Acceso habilitado (renueva antes del 20-12-2026 para evitar corte)",
      "Acceso a máquinas y zona cardio",
      "Uso libre de bitácora y rutinas"
    ]
  },
  {
    rut: "33.333.333-3",
    name: "Diego Sepúlveda",
    plan: "Plan Estándar",
    status: "INACTIVO",
    validUntil: "2026-11-15",
    benefits: [
      "Acceso restringido por mensualidad pendiente",
      "Acércate a recepción o caja para regularizar tu plan y reactivar beneficios"
    ]
  }
];

function cleanRutDigits(raw) {
  return String(raw || "").replace(/[^0-9kK]/g, "").toUpperCase();
}

function normalizeRut(raw) {
  const clean = cleanRutDigits(raw);
  if (clean.length < 2) return String(raw || "").trim().toUpperCase();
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
  const expectedDv = mod === 11 ? "0" : mod === 10 ? "K" : String(mod);
  return dv === expectedDv;
}

function hasSupabaseConfig() {
  return Boolean(
    GYM_SUPABASE_CONFIG.url &&
    GYM_SUPABASE_CONFIG.url.startsWith("https://") &&
    GYM_SUPABASE_CONFIG.anonKey
  );
}

function getSupabaseHeaders() {
  return {
    apikey: GYM_SUPABASE_CONFIG.anonKey,
    Authorization: `Bearer ${GYM_SUPABASE_CONFIG.anonKey}`,
    "Content-Type": "application/json"
  };
}

function normalizeStoreShape(raw) {
  const members = Array.isArray(raw?.members) ? raw.members : [];
  const benefits = Array.isArray(raw?.benefits) ? raw.benefits : [];
  return {
    members: members.map((m) => ({
      rut: normalizeRut(m.rut),
      name: String(m.name || "").trim(),
      plan: String(m.plan || "Plan Estándar").trim(),
      status: ["ACTIVO", "POR VENCER", "INACTIVO"].includes(m.status) ? m.status : "ACTIVO",
      validUntil: String(m.validUntil || m.valid_until || "").trim(),
      benefits: Array.isArray(m.benefits)
        ? m.benefits.map((b) => String(b).trim()).filter(Boolean)
        : []
    })),
    benefits: benefits.map((b) => String(b).trim()).filter(Boolean)
  };
}

function loadGymStore() {
  try {
    const rawStore = localStorage.getItem(GYM_STORE_KEY);
    if (rawStore) {
      return normalizeStoreShape(JSON.parse(rawStore));
    }
  } catch {
    // Continúa al espejo
  }

  try {
    const rawMirror = localStorage.getItem(GYM_MEMBERS_MIRROR_KEY);
    if (rawMirror) {
      const parsed = JSON.parse(rawMirror);
      const members = Array.isArray(parsed) ? parsed : [];
      return normalizeStoreShape({ members, benefits: [] });
    }
  } catch {
    // Continúa a valores por defecto
  }

  const initial = normalizeStoreShape({ members: DEFAULT_MEMBERS, benefits: [] });
  localStorage.setItem(GYM_STORE_KEY, JSON.stringify(initial));
  localStorage.setItem(GYM_MEMBERS_MIRROR_KEY, JSON.stringify(initial.members));
  return initial;
}

function saveGymStore(nextStore, options = {}) {
  const normalized = normalizeStoreShape(nextStore);
  localStorage.setItem(GYM_STORE_KEY, JSON.stringify(normalized));
  localStorage.setItem(GYM_MEMBERS_MIRROR_KEY, JSON.stringify(normalized.members));

  if (!options.silent) {
    window.dispatchEvent(new CustomEvent(GYM_STORE_EVENT, { detail: normalized }));
  }

  if (options.syncRemote !== false && hasSupabaseConfig()) {
    syncStoreToSupabase(normalized).catch((err) => {
      console.warn("Sync Supabase pendiente:", err?.message || err);
    });
  }
  return normalized;
}

function subscribeGymStore(callback) {
  const onCustom = (e) => callback(normalizeStoreShape(e.detail || loadGymStore()));
  const onStorage = (e) => {
    if (e.key === GYM_STORE_KEY || e.key === GYM_MEMBERS_MIRROR_KEY) {
      callback(loadGymStore());
    }
  };
  window.addEventListener(GYM_STORE_EVENT, onCustom);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(GYM_STORE_EVENT, onCustom);
    window.removeEventListener("storage", onStorage);
  };
}

function getAllMembers() {
  return loadGymStore().members;
}

function saveAllMembers(list) {
  const current = loadGymStore();
  return saveGymStore({ ...current, members: list }).members;
}

function findMemberByRut(rawRut) {
  const targetDigits = cleanRutDigits(rawRut);
  if (!targetDigits) return null;
  return (
    getAllMembers().find((m) => cleanRutDigits(m.rut) === targetDigits) || null
  );
}

function upsertMember(memberData) {
  const current = loadGymStore();
  const formattedRut = normalizeRut(memberData.rut);
  const targetDigits = cleanRutDigits(formattedRut);
  const list = [...current.members];
  const existingIdx = list.findIndex((m) => cleanRutDigits(m.rut) === targetDigits);

  const cleanBenefits = Array.isArray(memberData.benefits)
    ? memberData.benefits.map((b) => String(b).trim()).filter(Boolean)
    : String(memberData.benefits || "")
        .split("\n")
        .map((b) => b.trim())
        .filter(Boolean);

  const record = {
    rut: formattedRut,
    name: String(memberData.name || "").trim(),
    plan: String(memberData.plan || "Plan Estándar").trim(),
    status: memberData.status || "ACTIVO",
    validUntil: String(memberData.validUntil || "").trim(),
    benefits: cleanBenefits
  };

  if (existingIdx >= 0) list[existingIdx] = record;
  else list.push(record);

  saveGymStore({ ...current, members: list });
  return record;
}

function deleteMemberByRut(rut) {
  const targetDigits = cleanRutDigits(rut);
  const current = loadGymStore();
  const nextMembers = current.members.filter((m) => cleanRutDigits(m.rut) !== targetDigits);
  saveGymStore({ ...current, members: nextMembers });
}

async function syncStoreToSupabase(storeData) {
  if (!hasSupabaseConfig()) return false;
  const headers = {
    ...getSupabaseHeaders(),
    Prefer: "resolution=merge-duplicates,return=minimal"
  };

  const rows = storeData.members.map((m) => ({
    rut_clean: cleanRutDigits(m.rut),
    rut: m.rut,
    name: m.name,
    plan: m.plan,
    status: m.status,
    valid_until: m.validUntil,
    benefits: m.benefits
  }));

  if (rows.length > 0) {
    const res = await fetch(
      `${GYM_SUPABASE_CONFIG.url}/rest/v1/${GYM_SUPABASE_CONFIG.membersTable}?on_conflict=rut_clean`,
      {
        method: "POST",
        headers,
        body: JSON.stringify(rows)
      }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status} al subir socios`);
  }

  const benefitRows = storeData.benefits.map((name) => ({ name }));
  if (benefitRows.length > 0) {
    await fetch(
      `${GYM_SUPABASE_CONFIG.url}/rest/v1/${GYM_SUPABASE_CONFIG.benefitsTable}?on_conflict=name`,
      {
        method: "POST",
        headers,
        body: JSON.stringify(benefitRows)
      }
    );
  }
  return true;
}

async function pullStoreFromSupabase() {
  if (!hasSupabaseConfig()) return loadGymStore();
  const headers = getSupabaseHeaders();

  const [mRes, bRes] = await Promise.all([
    fetch(`${GYM_SUPABASE_CONFIG.url}/rest/v1/${GYM_SUPABASE_CONFIG.membersTable}?select=*`, { headers }),
    fetch(`${GYM_SUPABASE_CONFIG.url}/rest/v1/${GYM_SUPABASE_CONFIG.benefitsTable}?select=*`, { headers })
  ]);

  if (!mRes.ok) throw new Error(`HTTP ${mRes.status} al leer socios`);
  const membersRaw = await mRes.json();
  const benefitsRaw = bRes.ok ? await bRes.json() : [];

  const merged = normalizeStoreShape({
    members: (membersRaw || []).map((r) => ({
      rut: r.rut,
      name: r.name,
      plan: r.plan,
      status: r.status,
      validUntil: r.valid_until || r.validUntil || "",
      benefits: Array.isArray(r.benefits) ? r.benefits : []
    })),
    benefits: (benefitsRaw || []).map((r) => r.name || r)
  });

  saveGymStore(merged, { silent: false, syncRemote: false });
  return merged;
}

async function findMemberByRutRemoteFirst(rawRut) {
  const localMatch = findMemberByRut(rawRut);
  if (!hasSupabaseConfig()) return localMatch;

  try {
    const remoteStore = await pullStoreFromSupabase();
    const targetDigits = cleanRutDigits(rawRut);
    return remoteStore.members.find((m) => cleanRutDigits(m.rut) === targetDigits) || localMatch;
  } catch {
    return localMatch;
  }
}
