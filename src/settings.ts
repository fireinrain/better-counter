import * as vscode from 'vscode';

/**
 * Project settings modelled after the original plugin's `ProjectSettings`.
 * Defaults are taken verbatim from the decompiled Statistic 5.4.1 sources.
 */
export interface Settings {
  excludedFileTypes: string[];
  includedFileTypes: string[];
  separateTabsFileTypes: string[];
  excludedDirectoryNames: string[];
  excludedDirectories: string[];
  excludeCompilerOutput: boolean;
  excludeIdea9ArtifactDirectory: boolean;
  excludeNPMDirectory: boolean;
  excludePackageJsonPackage: boolean;
  excludePyCacheDirectory: boolean;
  excludeGitArtifactDirectory: boolean;
  excludeSubversionArtifactDirectory: boolean;
  excludeAndroidRJavaFile: boolean;
  excludeMinifiedJavascript: boolean;
  excludeMinifiedStyleSheet: boolean;
  excludeDotArtifactDirectory: boolean;
  excludeTargetDirectories: boolean;
  activateWhenOpenProject: boolean;
  maxFileSizeMB: number;
  maxLineLengthMB: number;
}

/**
 * Original default `fileTypes`: "class;svn-base;svn-work;Extra;gif;png;jpg;jpeg;
 * bmp;tga;tiff;ear;war;zip;jar;iml;iws;ipr;bz2;gz;pyc;ds_store;"
 */
export const DEFAULT_EXCLUDED_FILE_TYPES: string[] = [
  'class', 'svn-base', 'svn-work', 'extra', 'gif', 'png', 'jpg', 'jpeg',
  'bmp', 'tga', 'tiff', 'ear', 'war', 'zip', 'jar', 'iml', 'iws', 'ipr',
  'bz2', 'gz', 'pyc', 'ds_store',
];

/** Original default `separateTabsFileTypes`. */
export const DEFAULT_SEPARATE_TABS: string[] = [
  'java', 'xml', 'css', 'html', 'js', 'properties', 'jsp', 'txt', 'php',
  'php4', 'php5', 'phtml', 'inc', 'py', 'vue', 'kt',
];

/**
 * Original `StatisticFileService.KNOWN_EXTENSIONLESS_FILE_NAMES`. Files without
 * a dot are grouped under their lower-cased name when they match this list.
 */
export const KNOWN_EXTENSIONLESS_FILE_NAMES = new Set<string>([
  'dockerfile', 'containerfile', 'makefile', 'gnumakefile', 'jenkinsfile',
  'vagrantfile', 'procfile', 'gemfile', 'rakefile', 'podfile', 'fastfile',
  'brewfile', 'justfile', 'earthfile', 'tiltfile', 'caddyfile', 'snakefile',
]);

/** Common build/output directories excluded by `excludeCompilerOutput`. */
export const COMPILER_OUTPUT_DIRECTORIES = new Set<string>([
  'out', 'bin', 'obj', 'build', 'dist',
]);

/**
 * Normalises a semicolon/comma separated list or an array into a lower-cased,
 * de-duplicated list. Accepts both VS Code arrays and the original "a;b;c"
 * string style so settings can stay familiar.
 */
export function normaliseTypeList(value: string[] | string | undefined): string[] {
  const parts: string[] = [];
  if (Array.isArray(value)) {
    for (const item of value) {
      parts.push(...String(item).split(/[;,]/));
    }
  } else if (typeof value === 'string') {
    parts.push(...value.split(/[;,]/));
  }
  const result: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const trimmed = part.trim().toLowerCase();
    if (!trimmed || seen.has(trimmed)) {
      continue;
    }
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

export function readSettings(): Settings {
  const config = vscode.workspace.getConfiguration('betterCounter');
  return {
    excludedFileTypes: normaliseTypeList(
      config.get<string[] | string>('excludedFileTypes', DEFAULT_EXCLUDED_FILE_TYPES)
    ),
    includedFileTypes: normaliseTypeList(
      config.get<string[] | string>('includedFileTypes', [])
    ),
    separateTabsFileTypes: normaliseTypeList(
      config.get<string[] | string>('separateTabsFileTypes', DEFAULT_SEPARATE_TABS)
    ),
    excludedDirectoryNames: config
      .get<string[]>('excludedDirectoryNames', [])
      .map((value) => value.trim())
      .filter((value) => value.length > 0),
    excludedDirectories: config
      .get<string[]>('excludedDirectories', [])
      .map((value) => value.trim())
      .filter((value) => value.length > 0),
    excludeCompilerOutput: config.get<boolean>('excludeCompilerOutput', true),
    excludeIdea9ArtifactDirectory: config.get<boolean>('excludeIdea9ArtifactDirectory', true),
    excludeNPMDirectory: config.get<boolean>('excludeNPMDirectory', true),
    excludePackageJsonPackage: config.get<boolean>('excludePackageJsonPackage', true),
    excludePyCacheDirectory: config.get<boolean>('excludePyCacheDirectory', true),
    excludeGitArtifactDirectory: config.get<boolean>('excludeGitArtifactDirectory', true),
    excludeSubversionArtifactDirectory: config.get<boolean>('excludeSubversionArtifactDirectory', true),
    excludeAndroidRJavaFile: config.get<boolean>('excludeAndroidRJavaFile', true),
    excludeMinifiedJavascript: config.get<boolean>('excludeMinifiedJavascript', true),
    excludeMinifiedStyleSheet: config.get<boolean>('excludeMinifiedStyleSheet', true),
    excludeDotArtifactDirectory: config.get<boolean>('excludeDotArtifactDirectory', false),
    excludeTargetDirectories: config.get<boolean>('excludeTargetDirectories', true),
    activateWhenOpenProject: config.get<boolean>('activateWhenOpenProject', false),
    maxFileSizeMB: config.get<number>('maxFileSizeMB', 50),
    maxLineLengthMB: config.get<number>('maxLineLengthMB', 1),
  };
}
