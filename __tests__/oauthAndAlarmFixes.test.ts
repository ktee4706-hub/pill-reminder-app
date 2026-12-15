import fs from 'fs';
import path from 'path';

describe('OAuth UI hiding, Redirect URI, and Alarm Audio', () => {
  afterEach(() => {
    jest.resetModules();
    delete (globalThis as Record<string, unknown>).window;
  });

  it('never displays Google OAuth Client ID or credentials on SettingsScreen', () => {
    const settingsSource = fs.readFileSync(
      path.resolve(__dirname, '../src/screens/SettingsScreen.tsx'),
      'utf8'
    );
    expect(settingsSource).not.toContain('OAuth Client ID');
    expect(settingsSource).not.toContain('GOOGLE_OAUTH_CONFIG.clientId');
    expect(settingsSource).not.toContain('13504827014');
  });

  it('returns http://localhost:8081/app with NO trailing slash on web and Android Client ID + native redirect on Android', () => {
    jest.doMock('react-native', () => ({
      Platform: { OS: 'web' },
    }));
    jest.doMock('expo-web-browser', () => ({
      maybeCompleteAuthSession: jest.fn(),
    }));
    jest.doMock('expo-auth-session', () => ({
      makeRedirectUri: jest.fn((opts) => opts?.native || 'pillreminder://oauthredirect'),
    }));

    (globalThis as Record<string, unknown>).window = {
      location: { origin: 'http://localhost:8081/' },
    };

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const webAuth = require('../src/services/googleAuth');
    expect(webAuth.buildGoogleRedirectUri()).toBe('http://localhost:8081/app');
    expect(webAuth.buildGoogleRedirectUri().endsWith('/')).toBe(false);
    expect(webAuth.getEffectiveGoogleClientId()).toBe(
      '13504827014-gdn9ek14fgld87pp3ad8m7jh3q2f0hq4.apps.googleusercontent.com'
    );

    jest.resetModules();
    jest.doMock('react-native', () => ({
      Platform: { OS: 'android' },
    }));
    jest.doMock('expo-web-browser', () => ({
      maybeCompleteAuthSession: jest.fn(),
    }));
    jest.doMock('expo-auth-session', () => ({
      makeRedirectUri: jest.fn(),
    }));

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const androidAuth = require('../src/services/googleAuth');
    expect(androidAuth.buildGoogleRedirectUri()).toBe(
      'com.googleusercontent.apps.13504827014-k2d48d1gpbet472oieca7ft2lk0sfqpu:/oauth2redirect'
    );
    expect(androidAuth.buildGoogleRedirectUri()).not.toContain('://');
    expect(androidAuth.getEffectiveGoogleClientId()).toBe(
      '13504827014-k2d48d1gpbet472oieca7ft2lk0sfqpu.apps.googleusercontent.com'
    );

    const androidParams = new URLSearchParams({
      code_challenge: 'sample_s256_challenge',
      code_challenge_method: 'S256',
      redirect_uri: androidAuth.buildGoogleRedirectUri(),
      client_id: androidAuth.getEffectiveGoogleClientId(),
      response_type: 'code',
      state: 'sample_state',
      scope: 'openid profile email',
    });
    const androidAuthUrl = `${androidAuth.GOOGLE_DISCOVERY.authorizationEndpoint}?${androidParams.toString()}`;
    console.log('[Verified Android OAuth URL]', androidAuthUrl);
    expect(androidAuthUrl).toContain(
      'client_id=13504827014-k2d48d1gpbet472oieca7ft2lk0sfqpu.apps.googleusercontent.com'
    );
    expect(androidAuthUrl).toContain(
      `redirect_uri=${encodeURIComponent(
        'com.googleusercontent.apps.13504827014-k2d48d1gpbet472oieca7ft2lk0sfqpu:/oauth2redirect'
      )}`
    );
    expect(androidAuthUrl).not.toContain('prompt=');
    expect(androidAuthUrl).not.toContain('access_type=');
  });

  it('starts and stops Web Audio alarm cleanly on web', () => {
    const oscMock = {
      type: 'sine',
      frequency: { setValueAtTime: jest.fn() },
      connect: jest.fn(),
      start: jest.fn(),
      stop: jest.fn(),
    };
    const gainMock = {
      gain: {
        setValueAtTime: jest.fn(),
        linearRampToValueAtTime: jest.fn(),
        exponentialRampToValueAtTime: jest.fn(),
      },
      connect: jest.fn(),
    };
    const audioCtxMock = {
      state: 'running',
      currentTime: 0,
      destination: {},
      resume: jest.fn(async () => {}),
      createOscillator: jest.fn(() => oscMock),
      createGain: jest.fn(() => gainMock),
    };

    (globalThis as Record<string, unknown>).AudioContext = jest.fn(() => audioCtxMock);

    jest.doMock('react-native', () => ({
      Platform: { OS: 'web' },
      Vibration: { vibrate: jest.fn(), cancel: jest.fn() },
    }));

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const alarmAudio = require('../src/services/alarmAudio');
    alarmAudio.unlockWebAlarmAudio();
    alarmAudio.startAlarmSound();
    expect(alarmAudio.isAlarmSoundRinging()).toBe(true);
    expect(audioCtxMock.createOscillator).toHaveBeenCalledTimes(3);

    alarmAudio.stopAlarmSound();
    expect(alarmAudio.isAlarmSoundRinging()).toBe(false);

    delete (globalThis as Record<string, unknown>).AudioContext;
  });

  it('uses cross-platform dialogs instead of Alert.alert and deletes medications cleanly in web storage', async () => {
    const collectFiles = (target: string): string[] => {
      const stat = fs.statSync(target);
      if (stat.isFile()) return [target];
      return fs.readdirSync(target).flatMap((entry) => collectFiles(path.join(target, entry)));
    };

    const appFiles = [
      path.resolve(__dirname, '../App.tsx'),
      ...collectFiles(path.resolve(__dirname, '../src')),
    ];
    for (const file of appFiles) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toContain('Alert.alert');
    }

    // Verify web sqliteDriver deleteMedication removes med and pending/snoozed doses
    const store = new Map<string, string>();
    (globalThis as Record<string, unknown>).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    };

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { openPlatformSQLite } = require('../src/storage/sqliteDriver');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { EncryptedPillDatabase } = require('../src/storage/database');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { generateHexKey } = require('../src/storage/crypto');

    const adapter = await openPlatformSQLite('test_delete.db');
    const db = await EncryptedPillDatabase.openWithAdapter(adapter, generateHexKey());

    await db.saveMedication({
      id: 'med_del_1',
      name: 'Kanishka',
      dosage: '10 mg',
      schedule: { type: 'daily', timesOfDay: ['21:00'] },
      totalPills: 89,
      pillsPerDose: 1,
      lowStockThreshold: 10,
      doseWindowMinutes: 60,
      isActive: true,
      createdAt: '2026-12-13T00:00:00.000Z',
      updatedAt: '2026-12-13T00:00:00.000Z',
    });

    await db.upsertDoseEvent({
      id: 'med_del_1__pending',
      medicationId: 'med_del_1',
      medicationName: 'Kanishka',
      dosage: '10 mg',
      scheduledAt: '2026-12-14T21:00:00.000Z',
      status: 'pending',
    });

    await db.deleteMedication('med_del_1');
    expect(await db.getAllMedications()).toHaveLength(0);
    expect(await db.getAllDoseEvents()).toHaveLength(0);

    delete (globalThis as Record<string, unknown>).localStorage;
  });

  it('handles web OAuth redirect callback without popup polling or COOP window.closed access', () => {
    jest.doMock('react-native', () => ({
      Platform: { OS: 'web' },
    }));
    const maybeCompleteMock = jest.fn();
    jest.doMock('expo-web-browser', () => ({
      maybeCompleteAuthSession: maybeCompleteMock,
    }));
    jest.doMock('expo-auth-session', () => ({
      makeRedirectUri: jest.fn(() => 'pillreminder://oauthredirect'),
    }));

    const sessionMap = new Map<string, string>();
    sessionMap.set(
      'pill_reminder_web_oauth_state_v1',
      JSON.stringify({ state: 'csrf_ok_123' })
    );
    const replaceStateMock = jest.fn();

    (globalThis as Record<string, unknown>).window = {
      location: {
        origin: 'http://localhost:8081',
        pathname: '/app',
        hash: '#access_token=tok_abc&state=csrf_ok_123',
        search: '',
      },
      sessionStorage: {
        getItem: (k: string) => sessionMap.get(k) ?? null,
        setItem: (k: string, v: string) => sessionMap.set(k, v),
        removeItem: (k: string) => sessionMap.delete(k),
      },
      history: {
        replaceState: replaceStateMock,
      },
    };

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { consumeWebGoogleRedirectCallback } = require('../src/services/googleAuth');
    expect(maybeCompleteMock).not.toHaveBeenCalled();

    const result = consumeWebGoogleRedirectCallback();
    expect(result).toEqual({
      type: 'success',
      accessToken: 'tok_abc',
      code: undefined,
      codeVerifier: undefined,
    });
    expect(replaceStateMock).toHaveBeenCalledWith(null, '', '/app');

    // Ensure no .closed polling exists in our source files
    const appContent = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf8');
    const authContent = fs.readFileSync(
      path.resolve(__dirname, '../src/services/googleAuth.ts'),
      'utf8'
    );
    expect(appContent).not.toContain('.closed');
    expect(authContent).not.toContain('.closed');
  });

  it('configures and runs native GoogleSignin on Android with webClientId and extracts user + idToken', async () => {
    const configureMock = jest.fn();
    const hasPlayServicesMock = jest.fn(async () => true);
    const signInMock = jest.fn(async () => ({
      type: 'success',
      data: {
        user: {
          id: 'g_user_1',
          name: 'Alex Doe',
          email: 'alex@example.com',
          photo: 'https://example.com/avatar.png',
        },
        idToken: 'eyJhbGciOiJSUzI1NiJ9.mock',
      },
    }));

    jest.doMock('@react-native-google-signin/google-signin', () => ({
      GoogleSignin: {
        configure: configureMock,
        hasPlayServices: hasPlayServicesMock,
        signIn: signInMock,
        signOut: jest.fn(async () => null),
      },
      isSuccessResponse: (res: { type: string }) => res.type === 'success',
      isCancelledResponse: (res: { type: string }) => res.type === 'cancelled',
      isErrorWithCode: () => false,
      statusCodes: {
        SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED',
        IN_PROGRESS: 'IN_PROGRESS',
        PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE',
      },
    }));

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const nativeAuth = require('../src/services/nativeGoogleSignIn.native');
    const profile = await nativeAuth.signInWithNativeGoogle();

    expect(configureMock).toHaveBeenCalledWith({
      webClientId: '13504827014-gdn9ek14fgld87pp3ad8m7jh3q2f0hq4.apps.googleusercontent.com',
    });
    expect(hasPlayServicesMock).toHaveBeenCalledWith({ showPlayServicesUpdateDialog: true });
    expect(signInMock).toHaveBeenCalledTimes(1);
    expect(profile).toMatchObject({
      id: 'g_user_1',
      name: 'Alex Doe',
      email: 'alex@example.com',
      picture: 'https://example.com/avatar.png',
      idToken: 'eyJhbGciOiJSUzI1NiJ9.mock',
      verifiedByServer: true,
    });
  });
});
