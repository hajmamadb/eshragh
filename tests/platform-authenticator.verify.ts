import assert from 'node:assert/strict';
import { isPlatformAuthenticatorAvailable } from '../src/services/auth.service';

async function run() {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

  try {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { credentials: {} },
    });
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        isSecureContext: false,
        PublicKeyCredential: {
          isUserVerifyingPlatformAuthenticatorAvailable: async () => true,
        },
      },
    });
    assert.equal(await isPlatformAuthenticatorAvailable(), false);

    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        isSecureContext: true,
        PublicKeyCredential: {
          isUserVerifyingPlatformAuthenticatorAvailable: async () => true,
        },
      },
    });
    assert.equal(await isPlatformAuthenticatorAvailable(), true);

    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        isSecureContext: true,
        PublicKeyCredential: {
          isUserVerifyingPlatformAuthenticatorAvailable: async () => false,
        },
      },
    });
    assert.equal(await isPlatformAuthenticatorAvailable(), false);

    console.log('Platform authenticator availability verification passed.');
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (originalNavigator) {
      Object.defineProperty(globalThis, 'navigator', originalNavigator);
    } else {
      Reflect.deleteProperty(globalThis, 'navigator');
    }
  }
}

void run();
