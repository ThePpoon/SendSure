/** Files the deployment wizard hands to IT admins. Pure functions, unit-tested (tests/unit/policyFiles.test.ts). */

export const UPDATE_URL = 'https://clients2.google.com/service/update2/crx';

/** Values of the extension's managed policy (see public/managed_schema.json). Arrays go in as JSON text. */
export interface PolicyValues {
  license: string;
  rules?: unknown[];
  allow?: unknown[];
}

const asRegString = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/** A .reg file: the extension's policy values plus force-install, for Windows (Group Policy preferences, scripts, Intune). */
export function registryFile(extensionId: string, v: PolicyValues): string {
  const base = 'HKEY_LOCAL_MACHINE\\SOFTWARE\\Policies\\Google\\Chrome';
  const lines = ['Windows Registry Editor Version 5.00', '', `[${base}\\3rdparty\\extensions\\${extensionId}\\policy]`, `"license"=${asRegString(v.license)}`];
  if (v.rules) lines.push(`"rules"=${asRegString(JSON.stringify(v.rules))}`);
  if (v.allow) lines.push(`"allow"=${asRegString(JSON.stringify(v.allow))}`);
  lines.push('', `[${base}\\ExtensionInstallForcelist]`, `"1"=${asRegString(`${extensionId};${UPDATE_URL}`)}`, '');
  return lines.join('\r\n'); // .reg files use CRLF
}

/** Google Admin console's "Policy for extensions" box wants {"key": {"Value": …}}. */
export const googleAdminPolicy = (v: PolicyValues) => Object.fromEntries(Object.entries(v).map(([k, val]) => [k, { Value: val }]));

/** Linux and macOS managed-policy JSON for Chrome (3rdparty block + force-install). */
export function managedJson(extensionId: string, v: PolicyValues) {
  return { ExtensionInstallForcelist: [`${extensionId};${UPDATE_URL}`], '3rdparty': { extensions: { [extensionId]: v } } };
}
