import { beforeEach, describe, expect, it, vi } from 'vitest';

const firestore = vi.hoisted(() => ({ addDoc: vi.fn(async () => ({ id: 'remote-1' })), updateDoc: vi.fn(async () => {}) }));
vi.mock('../lib/firebase', () => ({ db: {}, storage: {}, auth: {}, COLLECTIONS: { SESSIONS: 'sessions' }, STORAGE_PATHS: {} }));
vi.mock('firebase/auth', () => ({}));
vi.mock('firebase/storage', () => ({}));
vi.mock('firebase/firestore', () => ({ ...firestore, collection: vi.fn(), doc: vi.fn(), Timestamp: { now: () => ({}) } }));

import { useEEGStore } from './eegStore';
import { LOCAL_USER, useSessionStore } from './sessionStore';
import { useUserStore } from './userStore';
import type { ProcessedEEG } from '../types/eeg';

const reading: ProcessedEEG = {
  timestamp: 0,
  bands: { delta: 0, theta: 0, alpha: 100, beta: 0, gamma: 0 },
  dominant: 'alpha',
  coherence: 0.8,
  quality: 90,
};

async function record() {
  await useSessionStore.getState().startSession('simulated');
  useEEGStore.getState().addEEGData(reading);
  await useSessionStore.getState().endSession();
  return useSessionStore.getState().sessions[0];
}

beforeEach(() => {
  vi.clearAllMocks();
  useSessionStore.setState({ sessions: [], currentSession: null });
  useEEGStore.getState().clearBuffer();
});

describe('recording a session', () => {
  it('stays in the browser when nobody is signed in', async () => {
    useUserStore.setState({ user: null });
    const session = await record();
    expect(session.userId).toBe(LOCAL_USER);
    expect(session.summary).toMatchObject({ averageQuality: 90, peakCoherence: 0.8, totalDataPoints: 1 });
    expect(firestore.addDoc).not.toHaveBeenCalled();
    expect(firestore.updateDoc).not.toHaveBeenCalled();
  });

  it('is saved under the signed-in user', async () => {
    useUserStore.setState({ user: { uid: 'u1' } as never });
    const session = await record();
    expect(session).toMatchObject({ id: 'remote-1', userId: 'u1' });
    expect(firestore.updateDoc).toHaveBeenCalledOnce();
  });
});
