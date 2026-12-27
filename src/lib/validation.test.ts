import { describe, expect, it } from 'vitest';
import { botTokenError, emailError, passwordError, usernameError } from './validation';

describe('validation', () => {
  it('matches the API password rule', () => {
    expect(passwordError('Abcdef12')).toBeNull();
    expect(passwordError('abcdef12')).toMatch(/uppercase/);
    expect(passwordError('Ab1')).toMatch(/8–32/);
    expect(passwordError('A'.repeat(20) + 'b1' + 'x'.repeat(20))).toMatch(/8–32/);
  });
  it('matches the API username rule', () => {
    expect(usernameError('alice_1')).toBeNull();
    expect(usernameError('abc')).toMatch(/4–16/);
    expect(usernameError('1alice')).toMatch(/letter/);
    expect(usernameError('ali ce')).toMatch(/underscores/);
  });
  it('checks emails and bot tokens loosely but sensibly', () => {
    expect(emailError('a@b.co')).toBeNull();
    expect(emailError('nope')).not.toBeNull();
    expect(botTokenError('123456789:' + 'A'.repeat(35))).toBeNull();
    expect(botTokenError('123:abc')).not.toBeNull();
  });
});
