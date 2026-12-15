import { describe, expect, it } from 'vitest';
import { googleAdminPolicy, managedJson, registryFile, UPDATE_URL } from '../../site/pages/app/policyFiles';

const ID = 'abcdefghijklmnopabcdefghijklmnop';
const v = { license: 'SS1.abc.def', rules: [{ name: 'โครงการ "ลับ"', terms: ['C:\\path'] }], allow: ['02-123-4567'] };

describe('deployment wizard files', () => {
  it('.reg: header, CRLF, the extension policy key, force-install, and correct escaping of quotes and backslashes', () => {
    const reg = registryFile(ID, v);
    expect(reg.startsWith('Windows Registry Editor Version 5.00\r\n')).toBe(true);
    expect(reg).toContain(`[HKEY_LOCAL_MACHINE\\SOFTWARE\\Policies\\Google\\Chrome\\3rdparty\\extensions\\${ID}\\policy]`);
    expect(reg).toContain('"license"="SS1.abc.def"');
    expect(reg).toContain(`"1"="${ID};${UPDATE_URL}"`);
    const line = reg.split('\r\n').find((l) => l.startsWith('"rules"='))!;
    const json = line.slice('"rules"='.length);
    // undo registry escaping: it must be the exact JSON the extension expects
    const unescaped = JSON.parse(json) as string; // a .reg string literal is a JSON-compatible string here
    expect(JSON.parse(unescaped)).toEqual(v.rules);
    expect(reg.includes('\n') && !/[^\r]\n/.test(reg)).toBe(true);
  });

  it('without rules the policy carries only the key (the extension then fetches rules itself)', () => {
    const reg = registryFile(ID, { license: 'SS1.x.y' });
    expect(reg).not.toContain('"rules"');
    expect(JSON.stringify(googleAdminPolicy({ license: 'k' }))).toBe('{"license":{"Value":"k"}}');
    expect(managedJson(ID, { license: 'k' })).toEqual({ ExtensionInstallForcelist: [`${ID};${UPDATE_URL}`], '3rdparty': { extensions: { [ID]: { license: 'k' } } } });
  });
});
