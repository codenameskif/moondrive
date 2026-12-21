import { describe, expect, it } from 'vitest';
import type { PhoneContact } from '../types/launcher';
import { matchT9Contacts, textToT9Digits } from './phoneContacts';

const SAMPLE_CONTACTS: PhoneContact[] = [
  { id: '1', name: 'Анна Петрова', number: '+7 701 555 12 34', favorite: true },
  { id: '2', name: 'Иван Сидоров', number: '+7 777 339 00 11' },
  { id: '3', name: 'Anna Ferrari', number: '+39 02 1234 5678' },
  { id: '4', name: 'Сергей Волков', number: '8 705 999 88 77' },
];

describe('T9 phone contact matching', () => {
  it('converts Latin and Cyrillic names to T9 digits', () => {
    expect(textToT9Digits('Anna')).toBe('2662');
    expect(textToT9Digits('Анна')).toBe('2552');
    expect(textToT9Digits('Иван')).toBe('4225');
  });

  it('matches contacts by phone number digits and country code stripping', () => {
    expect(matchT9Contacts(SAMPLE_CONTACTS, '339').map((c) => c.id)).toEqual(['2']);
    expect(matchT9Contacts(SAMPLE_CONTACTS, '701555').map((c) => c.id)).toEqual(['1']);
    expect(matchT9Contacts(SAMPLE_CONTACTS, '705999').map((c) => c.id)).toEqual(['4']);
  });

  it('matches contacts by Latin and Cyrillic T9 name prefixes and words', () => {
    expect(matchT9Contacts(SAMPLE_CONTACTS, '2662').map((c) => c.id)).toEqual(['3']);
    expect(matchT9Contacts(SAMPLE_CONTACTS, '2552').map((c) => c.id)).toEqual(['1']);
    // Last name "Волков" starts with В(2) О(5) Л(4)
    expect(matchT9Contacts(SAMPLE_CONTACTS, '254').map((c) => c.id)).toContain('4');
  });

  it('returns empty array when dialed has no digits', () => {
    expect(matchT9Contacts(SAMPLE_CONTACTS, '')).toEqual([]);
    expect(matchT9Contacts(SAMPLE_CONTACTS, '+*#')).toEqual([]);
  });
});
