import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HEALTH_PERMISSIONS = [
  'android.permission.health.READ_STEPS',
  'android.permission.health.READ_ACTIVE_CALORIES_BURNED',
  'android.permission.health.READ_EXERCISE',
  'android.permission.health.READ_SLEEP',
  'android.permission.health.READ_WEIGHT',
  'android.permission.health.READ_BODY_FAT',
];

const HEALTH_CONNECT_PACKAGE = 'com.google.android.apps.healthdata';
const SHOW_PERMISSIONS_RATIONALE_ACTION = 'androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE';
const VIEW_PERMISSION_USAGE_ACTION = 'android.intent.action.VIEW_PERMISSION_USAGE';
const HEALTH_PERMISSIONS_CATEGORY = 'android.intent.category.HEALTH_PERMISSIONS';
const MIN_SDK_VERSION = 26;
export const HEALTH_CONNECT_PRIVACY_POLICY_URL =
  'https://sazid-abdullah.github.io/Reprix/privacy.html';
export const AUTH_DEEP_LINK_SCHEME = 'com.sazid.reprix';
export const AUTH_DEEP_LINK_HOST = 'auth';

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function patchManifestXml(xml) {
  const eol = xml.includes('\r\n') ? '\r\n' : '\n';
  let result = xml;

  const appOpenRegex = /([ \t]*)<application\b/;
  const appOpenMatch = result.match(appOpenRegex);
  if (!appOpenMatch) {
    throw new Error('AndroidManifest.xml is missing <application> tag');
  }
  const appIndent = appOpenMatch[1];

  // 1. Read-only Health Connect <uses-permission> entries before <application>
  const missingPermissions = HEALTH_PERMISSIONS.filter((perm) => {
    const permRegex = new RegExp(
      `<uses-permission\\b[^>]*android:name=["']${escapeRegExp(perm)}["'][^>]*\\/?>`
    );
    return !permRegex.test(result);
  });

  if (missingPermissions.length > 0) {
    const permBlock = missingPermissions
      .map((perm) => `${appIndent}<uses-permission android:name="${perm}" />`)
      .join(eol);
    result = result.replace(appOpenRegex, (match) => `${permBlock}${eol}${match}`);
  }

  // 2. <queries> block for Health Connect package & rationale intent before <application>
  const pkgRegex = new RegExp(
    `<package\\b[^>]*android:name=["']${escapeRegExp(HEALTH_CONNECT_PACKAGE)}["'][^>]*\\/?>`
  );
  const rationaleActionRegex = new RegExp(
    `<action\\b[^>]*android:name=["']${escapeRegExp(SHOW_PERMISSIONS_RATIONALE_ACTION)}["'][^>]*\\/?>`
  );
  const queriesRegex = /([ \t]*)<queries\b[^>]*>[\s\S]*?<\/queries>/;
  const queriesMatch = result.match(queriesRegex);

  if (queriesMatch) {
    const [queriesBlock, queriesIndent] = queriesMatch;
    const itemIndent = `${queriesIndent}    `;
    const innerIndent = `${itemIndent}    `;
    const missingEntries = [];

    if (!pkgRegex.test(queriesBlock)) {
      missingEntries.push(`${itemIndent}<package android:name="${HEALTH_CONNECT_PACKAGE}" />`);
    }
    if (!rationaleActionRegex.test(queriesBlock)) {
      missingEntries.push(
        [
          `${itemIndent}<intent>`,
          `${innerIndent}<action android:name="${SHOW_PERMISSIONS_RATIONALE_ACTION}" />`,
          `${itemIndent}</intent>`,
        ].join(eol)
      );
    }

    if (missingEntries.length > 0) {
      const updatedQueries = queriesBlock.replace(
        /([ \t]*)<\/queries>/,
        (closeMatch) => `${missingEntries.join(eol)}${eol}${closeMatch}`
      );
      result = result.replace(queriesRegex, () => updatedQueries);
    }
  } else {
    const itemIndent = `${appIndent}    `;
    const innerIndent = `${itemIndent}    `;
    const newQueriesBlock = [
      `${appIndent}<queries>`,
      `${itemIndent}<package android:name="${HEALTH_CONNECT_PACKAGE}" />`,
      `${itemIndent}<intent>`,
      `${innerIndent}<action android:name="${SHOW_PERMISSIONS_RATIONALE_ACTION}" />`,
      `${itemIndent}</intent>`,
      `${appIndent}</queries>`,
    ].join(eol);
    result = result.replace(appOpenRegex, (match) => `${newQueriesBlock}${eol}${match}`);
  }

  // 3. Rationale <intent-filter> and OAuth deep-link <intent-filter> inside the main <activity>
  const mainActivityRegex =
    /([ \t]*)<activity(?=\s)[^>]*android:name=["'][^"']*MainActivity["'][^>]*>[\s\S]*?<\/activity>/;
  const activityMatch = result.match(mainActivityRegex);
  if (!activityMatch) {
    throw new Error('AndroidManifest.xml is missing MainActivity <activity> element');
  }
  const [activityBlock, activityIndent] = activityMatch;
  let updatedActivity = activityBlock;
  const filterIndent = `${activityIndent}    `;
  const actionIndent = `${filterIndent}    `;

  if (!rationaleActionRegex.test(updatedActivity)) {
    const intentFilterBlock = [
      `${filterIndent}<intent-filter>`,
      `${actionIndent}<action android:name="${SHOW_PERMISSIONS_RATIONALE_ACTION}" />`,
      `${filterIndent}</intent-filter>`,
    ].join(eol);
    updatedActivity = updatedActivity.replace(
      /([ \t]*)<\/activity>/,
      (closeMatch) => `${intentFilterBlock}${eol}${closeMatch}`
    );
  }

  const authDeepLinkDataRegex = new RegExp(
    `<data\\b(?=\\s)(?=[^>]*\\sandroid:scheme=["']${escapeRegExp(AUTH_DEEP_LINK_SCHEME)}["'])(?=[^>]*\\sandroid:host=["']${escapeRegExp(AUTH_DEEP_LINK_HOST)}["'])[^>]*\\/?>`
  );
  if (!authDeepLinkDataRegex.test(updatedActivity)) {
    const authIntentFilterBlock = [
      `${filterIndent}<intent-filter>`,
      `${actionIndent}<action android:name="android.intent.action.VIEW" />`,
      `${actionIndent}<category android:name="android.intent.category.DEFAULT" />`,
      `${actionIndent}<category android:name="android.intent.category.BROWSABLE" />`,
      `${actionIndent}<data android:scheme="${AUTH_DEEP_LINK_SCHEME}" android:host="${AUTH_DEEP_LINK_HOST}" />`,
      `${filterIndent}</intent-filter>`,
    ].join(eol);
    updatedActivity = updatedActivity.replace(
      /([ \t]*)<\/activity>/,
      (closeMatch) => `${authIntentFilterBlock}${eol}${closeMatch}`
    );
  }

  if (updatedActivity !== activityBlock) {
    result = result.replace(mainActivityRegex, () => updatedActivity);
  }

  // 4. ViewPermissionUsageActivity <activity-alias> before </application>
  const appCloseRegex = /([ \t]*)<\/application>/;
  if (!appCloseRegex.test(result)) {
    throw new Error('AndroidManifest.xml is missing </application> tag');
  }
  const aliasExists =
    /<activity-alias\b[^>]*android:name=["'][^"']*ViewPermissionUsageActivity["']/.test(result) ||
    result.includes(VIEW_PERMISSION_USAGE_ACTION);

  if (!aliasExists) {
    const aliasIndent = `${appIndent}    `;
    const attrIndent = `${aliasIndent}    `;
    const actionIndent = `${attrIndent}    `;
    const aliasBlock = [
      `${aliasIndent}<activity-alias`,
      `${attrIndent}android:name="ViewPermissionUsageActivity"`,
      `${attrIndent}android:exported="true"`,
      `${attrIndent}android:targetActivity=".MainActivity"`,
      `${attrIndent}android:permission="android.permission.START_VIEW_PERMISSION_USAGE">`,
      `${attrIndent}<intent-filter>`,
      `${actionIndent}<action android:name="${VIEW_PERMISSION_USAGE_ACTION}" />`,
      `${actionIndent}<category android:name="${HEALTH_PERMISSIONS_CATEGORY}" />`,
      `${attrIndent}</intent-filter>`,
      `${aliasIndent}</activity-alias>`,
    ].join(eol);
    result = result.replace(appCloseRegex, (closeMatch) => `${aliasBlock}${eol}${closeMatch}`);
  }

  return result;
}

export function patchVariablesGradle(gradle) {
  return gradle.replace(/(\bminSdkVersion\s*=\s*)(\d+)/g, (match, prefix, value) => {
    const version = Number.parseInt(value, 10);
    return version < MIN_SDK_VERSION ? `${prefix}${MIN_SDK_VERSION}` : match;
  });
}

export function patchStringsXml(xml) {
  const eol = xml.includes('\r\n') ? '\r\n' : '\n';
  const closeRegex = /([ \t]*)<\/resources>/;
  const closeMatch = xml.match(closeRegex);
  if (!closeMatch) {
    throw new Error('strings.xml is missing </resources> tag');
  }
  const existingRegex =
    /<string\b[^>]*\bname=["']health_connect_privacy_policy_url["'][^>]*>/;
  if (existingRegex.test(xml)) {
    return xml;
  }
  const baseIndent = closeMatch[1];
  const itemIndent = `${baseIndent}    `;
  const entry = `${itemIndent}<string name="health_connect_privacy_policy_url">${HEALTH_CONNECT_PRIVACY_POLICY_URL}</string>`;
  return xml.replace(closeRegex, (match) => `${entry}${eol}${match}`);
}

const isMain =
  typeof process.argv[1] === 'string' &&
  (process.platform === 'win32'
    ? resolve(process.argv[1]).toLowerCase() === resolve(fileURLToPath(import.meta.url)).toLowerCase()
    : resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url)));

if (isMain) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const manifestPath = join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');

  if (!existsSync(manifestPath)) {
    console.log(
      '[patch-android-health] Skipping: android/app/src/main/AndroidManifest.xml not found.'
    );
    process.exit(0);
  }

  const originalManifest = readFileSync(manifestPath, 'utf8');
  const patchedManifest = patchManifestXml(originalManifest);
  if (patchedManifest !== originalManifest) {
    writeFileSync(manifestPath, patchedManifest, 'utf8');
    console.log('[patch-android-health] Patched android/app/src/main/AndroidManifest.xml');
  } else {
    console.log('[patch-android-health] android/app/src/main/AndroidManifest.xml already patched');
  }

  const variablesPath = join(root, 'android', 'variables.gradle');
  if (existsSync(variablesPath)) {
    const originalGradle = readFileSync(variablesPath, 'utf8');
    const patchedGradle = patchVariablesGradle(originalGradle);
    if (patchedGradle !== originalGradle) {
      writeFileSync(variablesPath, patchedGradle, 'utf8');
      console.log('[patch-android-health] Updated minSdkVersion in android/variables.gradle');
    } else {
      console.log('[patch-android-health] android/variables.gradle already meets minSdkVersion >= 26');
    }
  } else {
    console.log('[patch-android-health] Skipping variables.gradle: android/variables.gradle not found.');
  }

  const stringsPath = join(root, 'android', 'app', 'src', 'main', 'res', 'values', 'strings.xml');
  if (existsSync(stringsPath)) {
    const originalStrings = readFileSync(stringsPath, 'utf8');
    const patchedStrings = patchStringsXml(originalStrings);
    if (patchedStrings !== originalStrings) {
      writeFileSync(stringsPath, patchedStrings, 'utf8');
      console.log('[patch-android-health] Patched android/app/src/main/res/values/strings.xml');
    } else {
      console.log('[patch-android-health] android/app/src/main/res/values/strings.xml already patched');
    }
  } else {
    console.log(
      '[patch-android-health] Skipping strings.xml: android/app/src/main/res/values/strings.xml not found.'
    );
  }
}
