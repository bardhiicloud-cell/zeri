import { describe, expect, it } from 'vitest';
import {
  AD_FREE_SECTIONS,
  AD_SECTIONS,
  getAdSectionFromPath,
  getAdSectionLabel,
  stripLocalePrefix,
} from '../../src/lib/adSections';

describe('src/lib/adSections', () => {
  it('strips supported locale prefixes and trailing slashes cleanly', () => {
    expect(stripLocalePrefix('')).toBe('/');
    expect(stripLocalePrefix('/')).toBe('/');
    expect(stripLocalePrefix('/en')).toBe('/');
    expect(stripLocalePrefix('/en/lajme/')).toBe('/lajme');
    expect(stripLocalePrefix('/de/komunat')).toBe('/komunat');
    expect(stripLocalePrefix('/sr/kontakt-numrat')).toBe('/kontakt-numrat');
    expect(stripLocalePrefix('kosova/vizitore/')).toBe('/kosova/vizitore');
  });

  it('resolves all public routes including localized URLs without prefix collisions', () => {
    expect(getAdSectionFromPath('/')).toBe('ballina');
    expect(getAdSectionFromPath('/en/ballina')).toBe('ballina');
    expect(getAdSectionFromPath('/historia-e-uck')).toBe('historia-e-uck');
    expect(getAdSectionFromPath('/en/historia-e-uck/timeline')).toBe('historia-e-uck');
    expect(getAdSectionFromPath('/kontakt-numrat')).toBe('numrat');
    expect(getAdSectionFromPath('/de/kontakt-numrat')).toBe('numrat');
    expect(getAdSectionFromPath('/kontakt')).toBe('kontakt');
    expect(getAdSectionFromPath('/kontakte')).toBe('kontakt');
    expect(getAdSectionFromPath('/lajmero')).toBe('lajmero');
    expect(getAdSectionFromPath('/lajme')).toBe('lajme');
    expect(getAdSectionFromPath('/en/lajmet')).toBe('lajme');
    expect(getAdSectionFromPath('/trackid')).toBe('trackid');
    expect(getAdSectionFromPath('/raportet-e-mia')).toBe('trackid');
    expect(getAdSectionFromPath('/raporto')).toBe('raporto');
    expect(getAdSectionFromPath('/detailed-registry')).toBe('raportimet');
    expect(getAdSectionFromPath('/regjistri')).toBe('raportimet');
    expect(getAdSectionFromPath('/harta')).toBe('harta');
    expect(getAdSectionFromPath('/komunat')).toBe('komunat');
    expect(getAdSectionFromPath('/statistikat')).toBe('statistikat');
    expect(getAdSectionFromPath('/transparenca')).toBe('transparenca');
    expect(getAdSectionFromPath('/shendetesia')).toBe('shendetesia');
    expect(getAdSectionFromPath('/sondazhet')).toBe('sondazhet');
    expect(getAdSectionFromPath('/donacion')).toBe('donacione');
    expect(getAdSectionFromPath('/sherbimet')).toBe('sherbimet');
    expect(getAdSectionFromPath('/projektet')).toBe('projektet');
    expect(getAdSectionFromPath('/Idea')).toBe('idea');
    expect(getAdSectionFromPath('/kosova')).toBe('kosova');
    expect(getAdSectionFromPath('/partneret')).toBe('partneret');
    expect(getAdSectionFromPath('/zeri-qytetar')).toBe('zeri-qytetar');
    expect(getAdSectionFromPath('/ndihma')).toBe('ndihma');
    expect(getAdSectionFromPath('/rreth-projektit')).toBe('rreth-projektit');
    expect(getAdSectionFromPath('/kushtet-e-perdorimit')).toBe('kushtet');
    expect(getAdSectionFromPath('/privatesia')).toBe('privatesia');
    expect(getAdSectionFromPath('/unknown-path')).toBe('ballina');
  });

  it('marks memorial and legal sections as ad-free and resolves labels cleanly', () => {
    expect(AD_FREE_SECTIONS.has('historia-e-uck')).toBe(true);
    expect(AD_FREE_SECTIONS.has('kushtet')).toBe(true);
    expect(AD_FREE_SECTIONS.has('privatesia')).toBe(true);
    expect(AD_FREE_SECTIONS.has('kosova')).toBe(false);

    expect(AD_SECTIONS.length).toBeGreaterThanOrEqual(15);
    expect(getAdSectionLabel()).toBe(AD_SECTIONS[0].label);
    expect(getAdSectionLabel('global')).toBe(AD_SECTIONS[0].label);
    expect(getAdSectionLabel('news')).toBe('Lajme');
    expect(getAdSectionLabel('kosova')).toContain('Kosova');
    expect(getAdSectionLabel('custom-key')).toBe('custom-key');
  });
});
