import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';

function requireDb(): Firestore {
  if (!db) {
    throw new Error('La sincronización en la nube no está configurada en este entorno.');
  }
  return db;
}
import type {
  AlertStatus,
  EarlyWarningAlert,
  EvidenceType,
  EvidenceVerificationStatus,
  PreventiveSolution,
  SolutionEvidence,
  SolutionStatus,
  TeamMemberProfile,
} from '../types/monitoring';

function cleanStr(value: string | undefined | null, maxLen: number, fallback = ''): string {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function cleanId(raw: string | undefined | null, maxLen = 64): string {
  const safe = (raw ?? '').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, maxLen);
  return safe.length >= 1 ? safe : `id-${Date.now()}`;
}

function getSafeAuthorName(user: User): string {
  const candidate = (user.displayName || user.email?.split('@')[0] || 'Especialista').trim();
  const normalized = candidate.length >= 2 ? candidate : 'Especialista';
  return normalized.slice(0, 80);
}

function validateHttpsUrl(rawUrl: string | undefined | null): string {
  const trimmed = (rawUrl ?? '').trim().slice(0, 500);
  if (!trimmed) return '';
  if (!trimmed.startsWith('https://')) {
    throw new Error('El enlace oficial de respaldo debe comenzar con https://');
  }
  return trimmed;
}

function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  return 0;
}

function timestampToIso(val: unknown): string | undefined {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  return undefined;
}

export async function ensureTeamMemberProfile(user: User): Promise<TeamMemberProfile> {
  const database = requireDb();
  const path = `teamMembers/${user.uid}`;
  const ref = doc(database, 'teamMembers', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        uid: String(data.uid ?? user.uid),
        displayName: String(data.displayName ?? getSafeAuthorName(user)),
        organization: String(data.organization ?? ''),
        role: data.role === 'coordinador' ? 'coordinador' : 'observador',
      };
    }

    const displayName = getSafeAuthorName(user);
    await setDoc(ref, {
      uid: user.uid,
      displayName,
      organization: 'Equipo Ambiental Los Bronces',
      role: 'observador',
      visibility: 'team',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      uid: user.uid,
      displayName,
      organization: 'Equipo Ambiental Los Bronces',
      role: 'observador',
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function subscribeCloudSolutions(
  onData: (solutions: PreventiveSolution[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  if (!db) return () => {};
  const q = query(
    collection(db, 'preventiveSolutions'),
    where('visibility', '==', 'team'),
    limit(50)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          sortMs: timestampToMs(d.updatedAt) || timestampToMs(d.createdAt),
          item: {
            id: docSnap.id,
            code: String(d.code ?? 'PRE-00'),
            title: String(d.title ?? ''),
            sectorIds: Array.isArray(d.sectorIds) ? d.sectorIds.map(String) : [],
            hazardType: String(d.hazardType ?? ''),
            category: d.category as PreventiveSolution['category'],
            engineeringAction: String(d.engineeringAction ?? ''),
            monitoringVerification: String(d.monitoringVerification ?? ''),
            expectedRiskReductionPct: Number(d.expectedRiskReductionPct ?? 10),
            implementationHorizon: String(d.implementationHorizon ?? ''),
            status: d.status as SolutionStatus,
            isCustom: Boolean(d.isCustom),
            evidenceCount: Number(d.evidenceCount ?? 0),
            authorName: typeof d.authorName === 'string' ? d.authorName : undefined,
            isCloudSynced: true,
          } satisfies PreventiveSolution,
        };
      });

      rows.sort((a, b) => a.item.code.localeCompare(b.item.code) || b.sortMs - a.sortMs);
      onData(rows.map((r) => r.item));
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'preventiveSolutions');
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function seedBaseSolutionsToCloud(
  user: User,
  baseSolutions: PreventiveSolution[]
): Promise<void> {
  const path = 'preventiveSolutions';
  try {
    const database = requireDb();
    const batch = writeBatch(database);
    const authorName = getSafeAuthorName(user);
    const subset = (baseSolutions || []).slice(0, 10);

    for (const sol of subset) {
      const id = cleanId(sol.id, 128);
      const ref = doc(database, 'preventiveSolutions', id);
      batch.set(ref, {
        code: cleanId(sol.code, 24),
        title: cleanStr(sol.title, 160, 'Medida Preventiva'),
        sectorIds: (sol.sectorIds || []).slice(0, 6).map((s) => cleanId(s, 64)),
        hazardType: cleanStr(sol.hazardType, 160, 'Riesgo ambiental minero'),
        category: sol.category,
        engineeringAction: cleanStr(sol.engineeringAction, 1200, 'Acción preventiva de ingeniería'),
        monitoringVerification: cleanStr(
          sol.monitoringVerification,
          600,
          'Verificación satelital e in-situ'
        ),
        expectedRiskReductionPct: Math.min(60, Math.max(1, Number(sol.expectedRiskReductionPct) || 10)),
        implementationHorizon: cleanStr(sol.implementationHorizon, 120, 'Corto plazo'),
        status: sol.status,
        isCustom: Boolean(sol.isCustom),
        evidenceCount: 0,
        visibility: 'team',
        authorId: user.uid,
        authorName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function createCloudSolution(
  user: User,
  payload: Omit<PreventiveSolution, 'id' | 'code'>,
  nextSequenceNumber: number
): Promise<string> {
  const id = cleanId(`sol-custom-${Date.now()}`, 128);
  const code = cleanId(`PRE-${String(nextSequenceNumber).padStart(2, '0')}`, 24);
  const path = `preventiveSolutions/${id}`;
  try {
    const database = requireDb();
    await setDoc(doc(database, 'preventiveSolutions', id), {
      code,
      title: cleanStr(payload.title, 160, 'Medida Preventiva'),
      sectorIds: (payload.sectorIds || []).slice(0, 6).map((s) => cleanId(s, 64)),
      hazardType: cleanStr(payload.hazardType, 160, 'Riesgo ambiental de relaves o acopios'),
      category: payload.category,
      engineeringAction: cleanStr(payload.engineeringAction, 1200, 'Protocolo preventivo'),
      monitoringVerification: cleanStr(
        payload.monitoringVerification,
        600,
        'Verificación continua satelital e in-situ'
      ),
      expectedRiskReductionPct: Math.min(
        60,
        Math.max(1, Number(payload.expectedRiskReductionPct) || 15)
      ),
      implementationHorizon: cleanStr(payload.implementationHorizon, 120, 'Corto plazo'),
      status: payload.status,
      isCustom: true,
      evidenceCount: 0,
      visibility: 'team',
      authorId: user.uid,
      authorName: getSafeAuthorName(user),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateCloudSolutionStatus(
  solutionId: string,
  status: SolutionStatus
): Promise<void> {
  const path = `preventiveSolutions/${solutionId}`;
  try {
    const database = requireDb();
    await updateDoc(doc(database, 'preventiveSolutions', solutionId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeSolutionEvidences(
  solutionId: string,
  onData: (evidences: SolutionEvidence[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  if (!db) return () => {};
  const path = `preventiveSolutions/${solutionId}/evidences`;
  const q = query(
    collection(db, 'preventiveSolutions', solutionId, 'evidences'),
    where('visibility', '==', 'team'),
    where('solutionId', '==', solutionId),
    limit(50)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: SolutionEvidence[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          solutionId: String(d.solutionId ?? solutionId),
          sectorId: String(d.sectorId ?? ''),
          evidenceType: d.evidenceType as EvidenceType,
          title: String(d.title ?? ''),
          summary: String(d.summary ?? ''),
          referenceCode: String(d.referenceCode ?? ''),
          sourceUrl: String(d.sourceUrl ?? ''),
          observedDate: String(d.observedDate ?? ''),
          responsibleName: String(d.responsibleName ?? ''),
          responsibleOrg: String(d.responsibleOrg ?? ''),
          verificationStatus: d.verificationStatus as EvidenceVerificationStatus,
          lat: Number(d.lat ?? -33.145),
          lng: Number(d.lng ?? -70.285),
          authorId: String(d.authorId ?? ''),
          authorName: String(d.authorName ?? ''),
          createdAtIso: timestampToIso(d.createdAt),
        };
      });

      items.sort((a, b) => b.observedDate.localeCompare(a.observedDate));
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export interface CreateEvidenceInput {
  sectorId: string;
  evidenceType: EvidenceType;
  title: string;
  summary: string;
  referenceCode: string;
  sourceUrl: string;
  observedDate: string;
  responsibleName: string;
  responsibleOrg: string;
  lat: number;
  lng: number;
}

export async function addVerifiableEvidenceAtomic(
  user: User,
  solutionId: string,
  input: CreateEvidenceInput
): Promise<string> {
  const evidenceId = cleanId(`ev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, 128);
  const path = `preventiveSolutions/${solutionId}/evidences/${evidenceId}`;
  const cleanUrl = validateHttpsUrl(input.sourceUrl);
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(input.observedDate)
    ? input.observedDate
    : new Date().toISOString().slice(0, 10);

  try {
    const database = requireDb();
    const batch = writeBatch(database);
    const parentRef = doc(database, 'preventiveSolutions', solutionId);
    const evRef = doc(database, 'preventiveSolutions', solutionId, 'evidences', evidenceId);

    // Atomic batch satisfies Firestore Rules Pillar 7 getAfter(parent).data.updatedAt == request.time
    batch.update(parentRef, {
      evidenceCount: increment(1),
      updatedAt: serverTimestamp(),
    });

    batch.set(evRef, {
      solutionId,
      sectorId: cleanId(input.sectorId, 64),
      evidenceType: input.evidenceType,
      title: cleanStr(input.title, 160, 'Evidencia verificable'),
      summary: cleanStr(input.summary, 1200, 'Registro técnico verificado en campo o plataforma.'),
      referenceCode: cleanStr(input.referenceCode, 120, ''),
      sourceUrl: cleanUrl,
      observedDate: safeDate,
      responsibleName: cleanStr(input.responsibleName, 100, getSafeAuthorName(user)),
      responsibleOrg: cleanStr(input.responsibleOrg, 100, ''),
      verificationStatus: 'pendiente',
      lat: Math.min(90, Math.max(-90, Number(input.lat) || -33.145)),
      lng: Math.min(180, Math.max(-180, Number(input.lng) || -70.285)),
      visibility: 'team',
      authorId: user.uid,
      authorName: getSafeAuthorName(user),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return evidenceId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateCloudEvidenceStatus(
  solutionId: string,
  evidenceId: string,
  verificationStatus: EvidenceVerificationStatus
): Promise<void> {
  const path = `preventiveSolutions/${solutionId}/evidences/${evidenceId}`;
  try {
    const database = requireDb();
    await updateDoc(doc(database, 'preventiveSolutions', solutionId, 'evidences', evidenceId), {
      verificationStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeSharedAlerts(
  onData: (alerts: EarlyWarningAlert[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  if (!db) return () => {};
  const q = query(
    collection(db, 'sharedAlerts'),
    where('visibility', '==', 'team'),
    limit(50)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          sortMs: timestampToMs(d.createdAt),
          item: {
            id: docSnap.id,
            sectorId: String(d.sectorId ?? ''),
            sectorName: String(d.sectorName ?? ''),
            severity: d.severity as EarlyWarningAlert['severity'],
            category: String(d.category ?? ''),
            title: String(d.title ?? ''),
            detail: String(d.detail ?? ''),
            metricSummary: String(d.metricSummary ?? ''),
            regulatoryRef: String(d.regulatoryRef ?? ''),
            detectedAt: String(d.detectedAtLabel ?? ''),
            status: d.status as AlertStatus,
            coordinates: {
              lat: Number(d.lat ?? -33.145),
              lng: Number(d.lng ?? -70.285),
            },
            recommendedSolutionIds: Array.isArray(d.recommendedSolutionIds)
              ? d.recommendedSolutionIds.map(String)
              : [],
            operatorNotes: typeof d.operatorNotes === 'string' ? d.operatorNotes : undefined,
            isManual: Boolean(d.isManual),
            authorName: typeof d.authorName === 'string' ? d.authorName : undefined,
            isCloudSynced: true,
          } satisfies EarlyWarningAlert,
        };
      });

      rows.sort((a, b) => b.sortMs - a.sortMs);
      onData(rows.map((r) => r.item));
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'sharedAlerts');
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createCloudAlert(
  user: User,
  payload: Omit<EarlyWarningAlert, 'id' | 'detectedAt' | 'status'>
): Promise<string> {
  const id = cleanId(`alt-cloud-${Date.now()}`, 128);
  const path = `sharedAlerts/${id}`;
  const nowStr = new Date().toLocaleTimeString('es-CL', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const dateStr = new Date().toLocaleDateString('es-CL', {
    day: '2-digit',
    month: '2-digit',
  });

  try {
    const database = requireDb();
    await setDoc(doc(database, 'sharedAlerts', id), {
      sectorId: cleanId(payload.sectorId, 64),
      sectorName: cleanStr(payload.sectorName, 140, 'Sector Los Bronces'),
      severity: payload.severity,
      category: cleanStr(payload.category, 100, 'Alerta Ambiental'),
      title: cleanStr(payload.title, 160, 'Alerta Temprana'),
      detail: cleanStr(payload.detail, 1200, 'Hallazgo ambiental registrado.'),
      metricSummary: cleanStr(payload.metricSummary, 240, ''),
      regulatoryRef: cleanStr(payload.regulatoryRef, 120, ''),
      detectedAtLabel: `${dateStr} · ${nowStr} CLT`,
      status: 'activa',
      lat: Math.min(90, Math.max(-90, Number(payload.coordinates.lat) || -33.145)),
      lng: Math.min(180, Math.max(-180, Number(payload.coordinates.lng) || -70.285)),
      recommendedSolutionIds: (payload.recommendedSolutionIds || [])
        .slice(0, 6)
        .map((s) => cleanId(s, 128)),
      operatorNotes: cleanStr(payload.operatorNotes || '', 600, ''),
      isManual: true,
      visibility: 'team',
      authorId: user.uid,
      authorName: getSafeAuthorName(user),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateCloudAlertStatus(
  alertId: string,
  status: AlertStatus,
  operatorNotes?: string
): Promise<void> {
  const path = `sharedAlerts/${alertId}`;
  try {
    const database = requireDb();
    await updateDoc(doc(database, 'sharedAlerts', alertId), {
      status,
      operatorNotes: cleanStr(operatorNotes ?? '', 600, ''),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}
