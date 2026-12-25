/**
 * Unit Tests for ConfigurationManager
 * 
 * Tests configuration loading from multiple sources:
 * - Default configuration
 * - Configuration file parsing (.codeguardrc.json)
 * - Configuration merging priority
 * 
 * Requirements: 12.1, 12.2, 12.3, 12.4, 12.5
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ConfigurationManager } from './ConfigurationManager';
import * as vscode from 'vscode';

// Mock file system
const fs = vi.hoisted(() => ({ existsSync: vi.fn(), readFileSync: vi.fn() }));
vi.mock('fs', () => ({ ...fs, default: fs }));

// Mock VSCode API
vi.mock('vscode', () => {
  const mockConfiguration = {
    get: vi.fn((key: string, defaultValue?: unknown) => {
      const defaults: Record<string, unknown> = {
        'enabled': true,
        'debounceMs': 500,
        'maxAnalysisTimeMs': 5000,
        'analyzers.security.enabled': true,
        'analyzers.performance.enabled': true,
        'analyzers.secrets.enabled': true,
        'analyzers.codeSmells.enabled': true,
        'ai.enabled': false,
        'ai.provider': 'none',
        'ai.maxTokens': 1000,
        'cache.enabled': true,
        'cache.maxMemoryMB': 50,
        'cache.maxDiskMB': 500,
        'cache.ttlSeconds': 3600,
        'privacy.disableNetworkFeatures': false,
        'privacy.disableTelemetry': true,
      };
      return defaults[key] ?? defaultValue;
    }),
    update: vi.fn(),
    has: vi.fn(),
    inspect: vi.fn(() => ({
      globalValue: undefined,
      workspaceValue: undefined,
      defaultValue: undefined,
    })),
  };

  return {
    workspace: {
      getConfiguration: vi.fn(() => mockConfiguration),
      onDidChangeConfiguration: vi.fn(() => ({ dispose: vi.fn() })),
      workspaceFolders: undefined,
      createFileSystemWatcher: vi.fn(() => ({
        onDidChange: vi.fn(() => ({ dispose: vi.fn() })),
        onDidCreate: vi.fn(() => ({ dispose: vi.fn() })),
        onDidDelete: vi.fn(() => ({ dispose: vi.fn() })),
        dispose: vi.fn(),
      })),
    },
    ConfigurationTarget: {
      Global: 1,
      Workspace: 2,
      WorkspaceFolder: 3,
    },
    RelativePattern: vi.fn(),
    window: {
      showWarningMessage: vi.fn(),
    },
    Uri: {
      file: vi.fn((path: string) => ({ fsPath: path })),
    },
  };
});

describe('ConfigurationManager - Default Configuration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should load default configuration when no overrides exist', () => {
    const configManager = new ConfigurationManager();
    const config = configManager.getConfig();

    // Verify all default values are present
    expect(config).toBeDefined();
    expect(config.enabled).toBe(true);
    expect(config.debounceMs).toBe(500);
    expect(config.maxAnalysisTimeMs).toBe(5000);
  });

  it('should have all required top-level properties in default config', () => {
    const configManager = new ConfigurationManager();
    const config = configManager.getConfig();

    expect(config).toHaveProperty('enabled');
    expect(config).toHaveProperty('debounceMs');
    expect(config).toHaveProperty('maxAnalysisTimeMs');
    expect(config).toHaveProperty('analyzers');
    expect(config).toHaveProperty('ai');
    expect(config).toHaveProperty('cache');
    expect(config).toHaveProperty('privacy');
  });

  it('should have all analyzer configurations enabled by default', () => {
    const configManager = new ConfigurationManager();
    const config = configManager.getConfig();

    expect(config.analyzers.security.enabled).toBe(true);
    expect(config.analyzers.performance.enabled).toBe(true);
    expect(config.analyzers.secrets.enabled).toBe(true);
    expect(config.analyzers.codeSmells.enabled).toBe(true);
  });

  it('should have empty severity overrides by default', () => {
    const configManager = new ConfigurationManager();
    const config = configManager.getConfig();

    expect(config.analyzers.security.severity).toEqual({});
    expect(config.analyzers.performance.severity).toEqual({});
    expect(config.analyzers.secrets.severity).toEqual({});
    expect(config.analyzers.codeSmells.severity).toEqual({});
  });

  it('should have AI disabled by default', () => {
    const configManager = new ConfigurationManager();
    const config = configManager.getConfig();

    expect(config.ai.enabled).toBe(false);
    expect(config.ai.provider).toBe('none');
    expect(config.ai.maxTokens).toBe(1000);
    expect(config.ai.apiKey).toBeUndefined();
    expect(config.ai.model).toBeUndefined();
  });

  it('should have cache enabled with default limits', () => {
    const configManager = new ConfigurationManager();
    const config = configManager.getConfig();

    expect(config.cache.enabled).toBe(true);
    expect(config.cache.maxMemoryMB).toBe(50);
    expect(config.cache.maxDiskMB).toBe(500);
    expect(config.cache.ttlSeconds).toBe(3600);
  });

  it('should have privacy settings with telemetry disabled by default', () => {
    const configManager = new ConfigurationManager();
    const config = configManager.getConfig();

    expect(config.privacy.disableNetworkFeatures).toBe(false);
    expect(config.privacy.disableTelemetry).toBe(true);
  });
});

describe('ConfigurationManager - Configuration File Parsing', () => {

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('should parse valid .codeguardrc.json file', () => {
    const mockConfig = {
      enabled: false,
      debounceMs: 1000,
      analyzers: {
        security: {
          enabled: false,
        },
      },
    };

    // Mock workspace folder
    (vscode.workspace as any).workspaceFolders = [
      { uri: { fsPath: '/test/workspace' } },
    ];

    fs.existsSync.mockReturnValue(true);
    fs.readFileSync.mockReturnValue(JSON.stringify(mockConfig));

    const configManager = new ConfigurationManager();
    const config = configManager.getConfig();

    expect(config.enabled).toBe(false);
    expect(config.debounceMs).toBe(1000);
    expect(config.analyzers.security.enabled).toBe(false);
  });

  it('should handle missing .codeguardrc.json file gracefully', () => {
    (vscode.workspace as any).workspaceFolders = [
      { uri: { fsPath: '/test/workspace' } },
    ];

    fs.existsSync.mockReturnValue(false);

    const configManager = new ConfigurationManager();
    const config = configManager.getConfig();

    // Should fall back to defaults
    expect(config.enabled).toBe(true);
    expect(config.debounceMs).toBe(500);
  });

  it('should handle invalid JSON in .codeguardrc.json', () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    
    (vscode.workspace as any).workspaceFolders = [
      { uri: { fsPath: '/test/workspace' } },
    ];

    fs.existsSync.mockReturnValue(true);
    fs.readFileSync.mockReturnValue('{ invalid json }');

    const configManager = new ConfigurationManager();
    const config = configManager.getConfig();

    // Should fall back to defaults and show warning
    expect(config.enabled).toBe(true);
    expect(vscode.window.showWarningMessage).toHaveBeenCalled();
    expect(consoleErrorSpy).toHaveBeenCalled();

    consoleErrorSpy.mockRestore();
  });

  it('should handle file read errors gracefully', () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    
    (vscode.workspace as any).workspaceFolders = [
      { uri: { fsPath: '/test/workspace' } },
    ];

    fs.existsSync.mockReturnValue(true);
    fs.readFileSync.mockImplementation(() => {
      throw new Error('File read error');
    });

    const configManager = new ConfigurationManager();
    const config = configManager.getConfig();

    // Should fall back to defaults
    expect(config.enabled).toBe(true);
    expect(vscode.window.showWarningMessage).toHaveBeenCalled();
    expect(consoleErrorSpy).toHaveBeenCalled();

    consoleErrorSpy.mockRestore();
  });

  it('should parse partial configuration file', () => {
    const mockConfig = {
      debounceMs: 750,
      ai: {
        enabled: true,
        provider: 'openai',
      },
    };

    (vscode.workspace as any).workspaceFolders = [
      { uri: { fsPath: '/test/workspace' } },
    ];

    fs.existsSync.mockReturnValue(true);
    fs.readFileSync.mockReturnValue(JSON.stringify(mockConfig));

    const configManager = new ConfigurationManager();
    const config = configManager.getConfig();

    // Specified values should be overridden
    expect(config.debounceMs).toBe(750);
    expect(config.ai.enabled).toBe(true);
    expect(config.ai.provider).toBe('openai');

    // Unspecified values should use defaults
    expect(config.enabled).toBe(true);
    expect(config.maxAnalysisTimeMs).toBe(5000);
  });

  it('should handle no workspace folders', () => {
    (vscode.workspace as any).workspaceFolders = undefined;

    const configManager = new ConfigurationManager();
    const config = configManager.getConfig();

    // Should use defaults when no workspace
    expect(config.enabled).toBe(true);
    expect(config.debounceMs).toBe(500);
  });

  it('should parse nested analyzer severity overrides', () => {
    const mockConfig = {
      analyzers: {
        security: {
          severity: {
            'sql-injection': 1, // Warning
            'xss': 0, // Error
          },
        },
      },
    };

    (vscode.workspace as any).workspaceFolders = [
      { uri: { fsPath: '/test/workspace' } },
    ];

    fs.existsSync.mockReturnValue(true);
    fs.readFileSync.mockReturnValue(JSON.stringify(mockConfig));

    const configManager = new ConfigurationManager();
    const config = configManager.getConfig();

    expect(config.analyzers.security.severity['sql-injection']).toBe(1);
    expect(config.analyzers.security.severity['xss']).toBe(0);
  });
});

describe('ConfigurationManager - Configuration Merging Priority', () => {

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should prioritize .codeguardrc.json over VSCode settings', () => {
    const mockInspect = vi.fn((key: string) => {
      if (key === 'enabled') {
        return {
          globalValue: true,
          workspaceValue: true,
        };
      }
      if (key === 'debounceMs') {
        return {
          globalValue: 300,
          workspaceValue: 400,
        };
      }
      return { globalValue: undefined, workspaceValue: undefined };
    });

    const mockConfiguration = {
      get: vi.fn(),
      update: vi.fn(),
      has: vi.fn(),
      inspect: mockInspect,
    };

    (vscode.workspace.getConfiguration as any).mockReturnValue(mockConfiguration);
    (vscode.workspace as any).workspaceFolders = [
      { uri: { fsPath: '/test/workspace' } },
    ];

    // .codeguardrc.json has highest priority
    const fileConfig = {
      enabled: false,
      debounceMs: 1000,
    };

    fs.existsSync.mockReturnValue(true);
    fs.readFileSync.mockReturnValue(JSON.stringify(fileConfig));

    const configManager = new ConfigurationManager();
    const config = configManager.getConfig();

    // File config should override VSCode settings
    expect(config.enabled).toBe(false);
    expect(config.debounceMs).toBe(1000);
  });

  it('keeps user values that the workspace does not set, and never re-enables the network', () => {
    const user: Record<string, unknown> = { 'ai.enabled': true, 'ai.provider': 'openai', 'cache.enabled': false, 'privacy.disableNetworkFeatures': true };
    const project: Record<string, unknown> = { 'ai.model': 'm', 'cache.ttlSeconds': 5, 'privacy.disableNetworkFeatures': false };
    vi.mocked(vscode.workspace.getConfiguration).mockReturnValue({
      inspect: (key: string) => ({ globalValue: user[key], workspaceValue: project[key] })
    } as any);
    const config = new ConfigurationManager().getConfig();
    expect(config.ai).toEqual({ enabled: true, provider: 'openai', model: 'm', maxTokens: 1000 });
    expect(config.cache).toEqual({ enabled: false, maxMemoryMB: 50, maxDiskMB: 500, ttlSeconds: 5 });
    expect(config.privacy.disableNetworkFeatures).toBe(true);
  });

  it('should prioritize workspace settings over user settings', () => {
    const mockInspect = vi.fn((key: string) => {
      if (key === 'debounceMs') {
        return {
          globalValue: 300, // User setting
          workspaceValue: 700, // Workspace setting (higher priority)
        };
      }
      return { globalValue: undefined, workspaceValue: undefined };
    });

    const mockConfiguration = {
      get: vi.fn(),
      update: vi.fn(),
      has: vi.fn(),
      inspect: mockInspect,
    };

    (vscode.workspace.getConfiguration as any).mockReturnValue(mockConfiguration);
    (vscode.workspace as any).workspaceFolders = undefined; // No .codeguardrc.json

    const configManager = new ConfigurationManager();
    const config = configManager.getConfig();

    // Workspace setting should override user setting
    expect(config.debounceMs).toBe(700);
  });

  it('should prioritize user settings over defaults', () => {
    const mockInspect = vi.fn((key: string) => {
      if (key === 'debounceMs') {
        return {
          globalValue: 250, // User setting
          workspaceValue: undefined,
        };
      }
      return { globalValue: undefined, workspaceValue: undefined };
    });

    const mockConfiguration = {
      get: vi.fn(),
      update: vi.fn(),
      has: vi.fn(),
      inspect: mockInspect,
    };

    (vscode.workspace.getConfiguration as any).mockReturnValue(mockConfiguration);
    (vscode.workspace as any).workspaceFolders = undefined;

    const configManager = new ConfigurationManager();
    const config = configManager.getConfig();

    // User setting should override default (500)
    expect(config.debounceMs).toBe(250);
  });

  it('should merge nested analyzer configurations correctly', () => {
    const mockInspect = vi.fn((key: string) => {
      if (key === 'analyzers.security.enabled') {
        return {
          globalValue: false,
          workspaceValue: undefined,
        };
      }
      return { globalValue: undefined, workspaceValue: undefined };
    });

    const mockConfiguration = {
      get: vi.fn(),
      update: vi.fn(),
      has: vi.fn(),
      inspect: mockInspect,
    };

    (vscode.workspace.getConfiguration as any).mockReturnValue(mockConfiguration);
    (vscode.workspace as any).workspaceFolders = [
      { uri: { fsPath: '/test/workspace' } },
    ];

    const fileConfig = {
      analyzers: {
        security: {
          severity: {
            'sql-injection': 1,
          },
        },
        performance: {
          enabled: false,
        },
      },
    };

    fs.existsSync.mockReturnValue(true);
    fs.readFileSync.mockReturnValue(JSON.stringify(fileConfig));

    const configManager = new ConfigurationManager();
    const config = configManager.getConfig();

    // File config should override for security severity
    expect(config.analyzers.security.severity['sql-injection']).toBe(1);
    
    // File config should set performance.enabled
    expect(config.analyzers.performance.enabled).toBe(false);
    
    // Other analyzers should keep defaults
    expect(config.analyzers.secrets.enabled).toBe(true);
    expect(config.analyzers.codeSmells.enabled).toBe(true);
  });

  it('should merge all configuration sources in correct priority order', () => {
    const mockInspect = vi.fn((key: string) => {
      const settings: Record<string, any> = {
        'enabled': { globalValue: true, workspaceValue: false },
        'debounceMs': { globalValue: 300, workspaceValue: 600 },
        'maxAnalysisTimeMs': { globalValue: 4000, workspaceValue: undefined },
      };
      return settings[key] || { globalValue: undefined, workspaceValue: undefined };
    });

    const mockConfiguration = {
      get: vi.fn(),
      update: vi.fn(),
      has: vi.fn(),
      inspect: mockInspect,
    };

    (vscode.workspace.getConfiguration as any).mockReturnValue(mockConfiguration);
    (vscode.workspace as any).workspaceFolders = [
      { uri: { fsPath: '/test/workspace' } },
    ];

    const fileConfig = {
      debounceMs: 1500, // Highest priority
    };

    fs.existsSync.mockReturnValue(true);
    fs.readFileSync.mockReturnValue(JSON.stringify(fileConfig));

    const configManager = new ConfigurationManager();
    const config = configManager.getConfig();

    // Priority order verification:
    // 1. .codeguardrc.json (debounceMs = 1500)
    expect(config.debounceMs).toBe(1500);
    
    // 2. Workspace settings (enabled = false)
    expect(config.enabled).toBe(false);
    
    // 3. User settings (maxAnalysisTimeMs = 4000)
    expect(config.maxAnalysisTimeMs).toBe(4000);
  });

  it('should preserve unspecified nested properties during merge', () => {
    (vscode.workspace as any).workspaceFolders = [
      { uri: { fsPath: '/test/workspace' } },
    ];

    const fileConfig = {
      ai: {
        enabled: true,
        // provider not specified, should keep default
      },
    };

    fs.existsSync.mockReturnValue(true);
    fs.readFileSync.mockReturnValue(JSON.stringify(fileConfig));

    const configManager = new ConfigurationManager();
    const config = configManager.getConfig();

    expect(config.ai.enabled).toBe(true);
    expect(config.ai.provider).toBe('none'); // Default preserved
    expect(config.ai.maxTokens).toBe(1000); // Default preserved
  });
});

describe('ConfigurationManager - Configuration Watching', () => {
  beforeEach(() => {
    fs.existsSync.mockReturnValue(false);
    (vscode.workspace as any).workspaceFolders = undefined;
    vi.clearAllMocks();
    vi.mocked(vscode.workspace.getConfiguration).mockReturnValue({ inspect: () => undefined } as any);
  });

  it('should reload configuration when notified', () => {
    const configManager = new ConfigurationManager();
    const config1 = configManager.getConfig();
    
    configManager.reloadConfig();
    const config2 = configManager.getConfig();

    expect(config2).toBeDefined();
    expect(config2.enabled).toBe(config1.enabled);
  });

  it('should register configuration change watcher', () => {
    const configManager = new ConfigurationManager();
    const callback = vi.fn();

    const disposable = configManager.watchConfig(callback);
    expect(disposable).toBeDefined();
    expect(disposable.dispose).toBeDefined();
  });

  it('should notify listeners on configuration change', () => {
    const configManager = new ConfigurationManager();
    const callback = vi.fn();

    configManager.watchConfig(callback);
    configManager.reloadConfig();

    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith(expect.objectContaining({
      enabled: true,
      debounceMs: 500,
    }));
  });

  it('should handle errors in configuration change listeners', () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const configManager = new ConfigurationManager();
    const errorCallback = vi.fn(() => {
      throw new Error('Test error');
    });
    const successCallback = vi.fn();

    configManager.watchConfig(errorCallback);
    configManager.watchConfig(successCallback);
    configManager.reloadConfig();

    expect(errorCallback).toHaveBeenCalledTimes(1);
    expect(successCallback).toHaveBeenCalledTimes(1);
    expect(consoleErrorSpy).toHaveBeenCalled();
    
    consoleErrorSpy.mockRestore();
  });

  it('should dispose of watcher correctly', () => {
    const configManager = new ConfigurationManager();
    const callback = vi.fn();

    const disposable = configManager.watchConfig(callback);
    disposable.dispose();

    configManager.reloadConfig();

    // Callback should not be called after disposal
    expect(callback).not.toHaveBeenCalled();
  });
});
