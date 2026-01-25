/**
 * Unit tests for PrivacyMonitor
 * 
 * Tests privacy controls including:
 * - Network request monitoring
 * - Privacy violation detection
 * - Network disable enforcement
 * - Telemetry opt-out
 * - Code transmission prevention
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { PrivacyMonitor } from './PrivacyMonitor';

describe('PrivacyMonitor', () => {
  let monitor: PrivacyMonitor;

  beforeEach(() => {
    monitor = PrivacyMonitor.getInstance();
    monitor.clear();
  });

  describe('Network Request Validation', () => {
    it('should allow network requests when network is enabled', () => {
      monitor.updateSettings(false, true); // Network enabled, telemetry disabled
      
      const allowed = monitor.validateRequest(
        'https://api.openai.com/v1/chat/completions',
        'POST',
        'ai-fix',
        true
      );
      
      expect(allowed).toBe(true);
    });

    it('should block network requests when network is disabled', () => {
      monitor.updateSettings(true, true); // Network disabled, telemetry disabled
      
      const allowed = monitor.validateRequest(
        'https://api.openai.com/v1/chat/completions',
        'POST',
        'ai-fix',
        true
      );
      
      expect(allowed).toBe(false);
      expect(monitor.getViolations()).toHaveLength(1);
      expect(monitor.getViolations()[0].type).toBe('network-when-disabled');
    });

    it('should block telemetry requests when telemetry is disabled', () => {
      monitor.updateSettings(false, true); // Network enabled, telemetry disabled
      
      const allowed = monitor.validateRequest(
        'https://telemetry.example.com/events',
        'POST',
        'telemetry',
        false
      );
      
      expect(allowed).toBe(false);
    });

    it('should allow telemetry requests when telemetry is enabled', () => {
      monitor.updateSettings(false, false); // Network enabled, telemetry enabled
      
      const allowed = monitor.validateRequest(
        'https://telemetry.example.com/events',
        'POST',
        'telemetry',
        false
      );
      
      expect(allowed).toBe(true);
    });

    it('should never allow code in telemetry requests', () => {
      monitor.updateSettings(false, false); // Network enabled, telemetry enabled
      
      const allowed = monitor.validateRequest(
        'https://telemetry.example.com/events',
        'POST',
        'telemetry',
        true // Contains code
      );
      
      expect(allowed).toBe(false);
      expect(monitor.getViolations()).toHaveLength(1);
      expect(monitor.getViolations()[0].type).toBe('code-in-telemetry');
    });
  });

  describe('Network Request Recording', () => {
    it('should record network requests', () => {
      monitor.recordRequest(
        'https://api.openai.com/v1/chat/completions',
        'POST',
        'ai-fix',
        true
      );
      
      const requests = monitor.getNetworkRequests();
      expect(requests).toHaveLength(1);
      expect(requests[0].url).toBe('https://api.openai.com/v1/chat/completions');
      expect(requests[0].method).toBe('POST');
      expect(requests[0].purpose).toBe('ai-fix');
      expect(requests[0].containsCode).toBe(true);
    });

    it('should limit stored requests to 100', () => {
      for (let i = 0; i < 150; i++) {
        monitor.recordRequest(
          `https://api.example.com/request${i}`,
          'POST',
          'ai-fix',
          false
        );
      }
      
      const requests = monitor.getNetworkRequests();
      expect(requests).toHaveLength(100);
    });
  });

  describe('Statistics', () => {
    it('should track request statistics', () => {
      monitor.recordRequest('https://api.openai.com/v1/chat', 'POST', 'ai-fix', true);
      monitor.recordRequest('https://api.openai.com/v1/chat', 'POST', 'ai-explain', true);
      monitor.recordRequest('https://telemetry.example.com/events', 'POST', 'telemetry', false);
      monitor.recordRequest('https://example.com/other', 'GET', 'other', false);
      
      const stats = monitor.getStatistics();
      expect(stats.totalRequests).toBe(4);
      expect(stats.aiRequests).toBe(2);
      expect(stats.telemetryRequests).toBe(1);
      expect(stats.requestsWithCode).toBe(2);
    });

    it('should track violations', () => {
      monitor.updateSettings(true, true); // Disable network
      
      monitor.validateRequest('https://api.example.com', 'POST', 'ai-fix', false);
      monitor.validateRequest('https://api.example.com', 'POST', 'ai-fix', false);
      
      const stats = monitor.getStatistics();
      expect(stats.violations).toBe(2);
    });
  });

  describe('Local Analysis Verification', () => {
    it('should verify no network requests during analysis', () => {
      const beforeCount = monitor.getNetworkRequests().length;
      
      // Simulate analysis with no network requests
      const isLocal = monitor.verifyLocalAnalysis(beforeCount);
      
      expect(isLocal).toBe(true);
    });

    it('should detect network requests during analysis', () => {
      const beforeCount = monitor.getNetworkRequests().length;
      
      // Simulate a network request during analysis
      monitor.recordRequest('https://api.example.com', 'POST', 'other', false);
      
      const isLocal = monitor.verifyLocalAnalysis(beforeCount);
      
      expect(isLocal).toBe(false);
    });

    it('should allow AI requests during analysis (not part of static analysis)', () => {
      const beforeCount = monitor.getNetworkRequests().length;
      
      // AI requests are separate from static analysis
      monitor.recordRequest('https://api.openai.com', 'POST', 'ai-fix', true);
      
      const isLocal = monitor.verifyLocalAnalysis(beforeCount);
      
      // Should still be true because AI requests are not part of static analysis
      expect(isLocal).toBe(true);
    });
  });

  describe('Privacy Settings', () => {
    it('should update network enabled status', () => {
      monitor.updateSettings(false, true);
      expect(monitor.isNetworkAllowed()).toBe(true);
      
      monitor.updateSettings(true, true);
      expect(monitor.isNetworkAllowed()).toBe(false);
    });

    it('should update telemetry enabled status', () => {
      monitor.updateSettings(false, true);
      expect(monitor.isTelemetryAllowed()).toBe(false);
      
      monitor.updateSettings(false, false);
      expect(monitor.isTelemetryAllowed()).toBe(true);
    });
  });

  describe('Clear', () => {
    it('should clear all recorded data', () => {
      monitor.recordRequest('https://api.example.com', 'POST', 'ai-fix', false);
      monitor.updateSettings(true, true);
      monitor.validateRequest('https://api.example.com', 'POST', 'ai-fix', false);
      
      expect(monitor.getNetworkRequests()).toHaveLength(1);
      expect(monitor.getViolations()).toHaveLength(1);
      
      monitor.clear();
      
      expect(monitor.getNetworkRequests()).toHaveLength(0);
      expect(monitor.getViolations()).toHaveLength(0);
    });
  });
});
