/**
 * Configuration Manager for CodeGuard
 * 
 * Loads and manages extension configuration from multiple sources:
 * 1. .codeguardrc.json (highest priority)
 * 2. VSCode workspace settings
 * 3. VSCode user settings
 * 4. Default configuration (lowest priority)
 * 
 * Requirements: 12.1, 12.2, 12.3, 12.4, 12.5
 */

import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { AnalyzerConfig, CodeGuardConfig } from '../types';

function definedOnly(values: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Default configuration values
 */
const DEFAULT_CONFIG: CodeGuardConfig = {
  enabled: true,
  debounceMs: 500,
  maxAnalysisTimeMs: 5000,
  
  analyzers: {
    security: {
      enabled: true,
      severity: {},
    },
    performance: {
      enabled: true,
      severity: {},
    },
    secrets: {
      enabled: true,
      severity: {},
    },
    codeSmells: {
      enabled: true,
      severity: {},
    },
  },
  
  ai: {
    enabled: false,
    provider: 'none',
    maxTokens: 1000,
  },
  
  cache: {
    enabled: true,
    maxMemoryMB: 50,
    maxDiskMB: 500,
    ttlSeconds: 3600,
  },
  
  privacy: {
    disableNetworkFeatures: false,
    disableTelemetry: true,
  },
};

/**
 * Configuration Manager class
 * Handles loading and watching configuration changes from multiple sources
 */
export class ConfigurationManager {
  private config: CodeGuardConfig;
  private changeListeners: Array<(config: CodeGuardConfig) => void> = [];
  private fileWatcher?: vscode.FileSystemWatcher;

  constructor() {
    this.config = this.loadConfig();
    this.setupFileWatcher();
  }

  /**
   * Load configuration from all sources and merge with priority order:
   * .codeguardrc.json > workspace settings > user settings > defaults
   */
  private loadConfig(): CodeGuardConfig {
    // Start with default configuration
    let config = { ...DEFAULT_CONFIG };

    // Load and merge user settings (VSCode user settings)
    const userConfig = this.loadVSCodeConfig(vscode.ConfigurationTarget.Global);
    config = this.mergeConfigs(config, userConfig);

    // Load and merge workspace settings (VSCode workspace settings)
    const workspaceConfig = this.loadVSCodeConfig(vscode.ConfigurationTarget.Workspace);
    config = this.mergeConfigs(config, workspaceConfig);

    // Load and merge .codeguardrc.json (highest priority)
    const fileConfig = this.loadConfigFile();
    if (fileConfig) {
      config = this.mergeConfigs(config, fileConfig);
    }

    return config;
  }

  /**
   * Load configuration from VSCode settings
   */
  private loadVSCodeConfig(target: vscode.ConfigurationTarget): Partial<CodeGuardConfig> {
    const vscodeConfig = vscode.workspace.getConfiguration('codeguard');
    const config: Partial<CodeGuardConfig> = {};

    // Helper to safely inspect config values
    const inspect = <T>(key: string): T | undefined => {
      const inspection = vscodeConfig.inspect<T>(key);
      if (!inspection) return undefined;
      
      if (target === vscode.ConfigurationTarget.Global) {
        return inspection.globalValue;
      } else if (target === vscode.ConfigurationTarget.Workspace) {
        return inspection.workspaceValue;
      }
      return undefined;
    };

    // Load top-level settings
    const enabled = inspect<boolean>('enabled');
    if (enabled !== undefined) config.enabled = enabled;

    const debounceMs = inspect<number>('debounceMs');
    if (debounceMs !== undefined) config.debounceMs = debounceMs;

    const maxAnalysisTimeMs = inspect<number>('maxAnalysisTimeMs');
    if (maxAnalysisTimeMs !== undefined) config.maxAnalysisTimeMs = maxAnalysisTimeMs;

    // Load analyzer settings
    const analyzers: Partial<CodeGuardConfig['analyzers']> = {};
    for (const analyzerName of ['security', 'performance', 'secrets', 'codeSmells'] as const) {
      const analyzerEnabled = inspect<boolean>(`analyzers.${analyzerName}.enabled`);
      const analyzerSeverity = inspect<Record<string, vscode.DiagnosticSeverity>>(`analyzers.${analyzerName}.severity`);
      
      if (analyzerEnabled !== undefined || analyzerSeverity !== undefined) {
        // Only what is set at this level, so that it does not reset values from lower levels.
        analyzers[analyzerName] = {
          ...(analyzerEnabled !== undefined && { enabled: analyzerEnabled }),
          severity: analyzerSeverity ?? {},
        } as AnalyzerConfig;
      }
    }
    if (Object.keys(analyzers).length > 0) {
      config.analyzers = analyzers as CodeGuardConfig['analyzers'];
    }

    config.ai = definedOnly({
      enabled: inspect<boolean>('ai.enabled'),
      provider: inspect<CodeGuardConfig['ai']['provider']>('ai.provider'),
      apiKey: inspect<string>('ai.apiKey'),
      model: inspect<string>('ai.model'),
      maxTokens: inspect<number>('ai.maxTokens'),
    }) as CodeGuardConfig['ai'];

    config.cache = definedOnly({
      enabled: inspect<boolean>('cache.enabled'),
      maxMemoryMB: inspect<number>('cache.maxMemoryMB'),
      maxDiskMB: inspect<number>('cache.maxDiskMB'),
      ttlSeconds: inspect<number>('cache.ttlSeconds'),
    }) as CodeGuardConfig['cache'];

    config.privacy = definedOnly({
      disableNetworkFeatures: inspect<boolean>('privacy.disableNetworkFeatures'),
      disableTelemetry: inspect<boolean>('privacy.disableTelemetry'),
    }) as CodeGuardConfig['privacy'];

    return config;
  }

  /**
   * Load configuration from .codeguardrc.json file in workspace root
   */
  private loadConfigFile(): Partial<CodeGuardConfig> | null {
    try {
      // Get workspace root folder
      const workspaceFolders = vscode.workspace.workspaceFolders;
      if (!workspaceFolders || workspaceFolders.length === 0) {
        return null;
      }

      const workspaceRoot = workspaceFolders[0].uri.fsPath;
      const configPath = path.join(workspaceRoot, '.codeguardrc.json');

      // Check if file exists
      if (!fs.existsSync(configPath)) {
        return null;
      }

      // Read and parse file
      const fileContent = fs.readFileSync(configPath, 'utf-8');
      const parsedConfig = JSON.parse(fileContent);

      // Validate and return
      return this.validateConfigFile(parsedConfig);
    } catch (error) {
      console.error('Error loading .codeguardrc.json:', error);
      vscode.window.showWarningMessage(
        'CodeGuard: Failed to load .codeguardrc.json. Using default configuration.'
      );
      return null;
    }
  }

  /**
   * Validate configuration file structure
   */
  private validateConfigFile(config: unknown): Partial<CodeGuardConfig> | null {
    if (!isObject(config)) {
      return null;
    }
    // Keep values whose type matches the default; anything else would break analysis later.
    return this.pickValid(config, DEFAULT_CONFIG as unknown as Record<string, unknown>) as Partial<CodeGuardConfig>;
  }

  private pickValid(values: Record<string, unknown>, defaults: Record<string, unknown>): Record<string, unknown> {
    const valid: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(values)) {
      if (key === 'severity' && isObject(value)) {
        valid[key] = value;
      } else if ((key === 'model' || key === 'apiKey') && 'provider' in defaults) {
        valid[key] = String(value);
      } else if (isObject(defaults[key])) {
        if (isObject(value)) {
          valid[key] = this.pickValid(value, defaults[key]);
        }
      } else if (key in defaults && typeof value === typeof defaults[key]) {
        valid[key] = value;
      }
    }
    return valid;
  }

  /**
   * Deep merge two configuration objects
   * Values from 'override' take precedence over 'base'
   */
  private mergeConfigs(base: CodeGuardConfig, override: Partial<CodeGuardConfig>): CodeGuardConfig {
    const result = { ...base };

    // Merge top-level properties
    if (override.enabled !== undefined) result.enabled = override.enabled;
    if (override.debounceMs !== undefined) result.debounceMs = override.debounceMs;
    if (override.maxAnalysisTimeMs !== undefined) result.maxAnalysisTimeMs = override.maxAnalysisTimeMs;

    // Merge analyzers
    if (override.analyzers) {
      result.analyzers = { ...base.analyzers };
      for (const key of Object.keys(override.analyzers) as Array<keyof typeof override.analyzers>) {
        if (override.analyzers[key]) {
          result.analyzers[key] = {
            ...base.analyzers[key],
            ...override.analyzers[key],
            severity: {
              ...base.analyzers[key].severity,
              ...(override.analyzers[key]?.severity || {}),
            },
          };
        }
      }
    }

    // Merge AI settings
    if (override.ai) {
      result.ai = {
        ...base.ai,
        ...override.ai,
      };
    }

    // Merge cache settings
    if (override.cache) {
      result.cache = {
        ...base.cache,
        ...override.cache,
      };
    }

    // Merge privacy settings
    if (override.privacy) {
      result.privacy = {
        ...base.privacy,
        ...override.privacy,
        // A project must not be able to undo the user's choice to stay offline.
        disableNetworkFeatures: base.privacy.disableNetworkFeatures ||
          (override.privacy.disableNetworkFeatures ?? false),
      };
    }

    return result;
  }

  /**
   * Set up file system watcher for .codeguardrc.json
   */
  private setupFileWatcher(): void {
    const workspaceFolders = vscode.workspace.workspaceFolders;
    if (!workspaceFolders || workspaceFolders.length === 0) {
      return;
    }

    // Watch for changes to .codeguardrc.json
    const pattern = new vscode.RelativePattern(workspaceFolders[0], '.codeguardrc.json');
    this.fileWatcher = vscode.workspace.createFileSystemWatcher(pattern);

    // Reload config when file changes
    this.fileWatcher.onDidChange(() => this.reloadConfig());
    this.fileWatcher.onDidCreate(() => this.reloadConfig());
    this.fileWatcher.onDidDelete(() => this.reloadConfig());
  }

  /**
   * Get the current configuration
   */
  public getConfig(): CodeGuardConfig {
    return this.config;
  }

  /**
   * Reload configuration from all sources
   */
  public reloadConfig(): void {
    this.config = this.loadConfig();
    this.notifyListeners();
  }

  /**
   * Watch for configuration changes
   * 
   * @param callback - Function to call when configuration changes
   * @returns Disposable to stop watching
   */
  public watchConfig(callback: (config: CodeGuardConfig) => void): vscode.Disposable {
    this.changeListeners.push(callback);

    // Register VSCode configuration change listener
    const vscodeDisposable = vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('codeguard')) {
        this.reloadConfig();
      }
    });

    // Return composite disposable
    return {
      dispose: () => {
        const index = this.changeListeners.indexOf(callback);
        if (index > -1) {
          this.changeListeners.splice(index, 1);
        }
        vscodeDisposable.dispose();
      }
    };
  }

  /**
   * Notify all listeners of configuration changes
   */
  private notifyListeners(): void {
    for (const listener of this.changeListeners) {
      try {
        listener(this.config);
      } catch (error) {
        console.error('Error in configuration change listener:', error);
      }
    }
  }

  /**
   * Update configuration (for testing purposes)
   * 
   * @param updates - Partial configuration to merge
   */
  public async updateConfig(updates: Partial<CodeGuardConfig>): Promise<void> {
    const vscodeConfig = vscode.workspace.getConfiguration('codeguard');

    // Update each changed property
    for (const [key, value] of Object.entries(updates)) {
      await vscodeConfig.update(key, value, vscode.ConfigurationTarget.Global);
    }

    this.reloadConfig();
  }

  /**
   * Dispose of resources
   */
  public dispose(): void {
    if (this.fileWatcher) {
      this.fileWatcher.dispose();
    }
    this.changeListeners = [];
  }
}
