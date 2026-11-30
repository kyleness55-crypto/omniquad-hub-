// Most tests run with a personal "My quad" profile (locks on), like an existing install.
// Tests for a fresh install set EMPTY_PROFILE themselves.
import { beforeEach } from 'vitest';
import { LEGACY_PROFILE, setQuadProfile } from '../src/core/quadprofile';
beforeEach(() => setQuadProfile(LEGACY_PROFILE));
