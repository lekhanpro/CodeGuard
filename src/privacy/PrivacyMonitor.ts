/**
 * Privacy Monitor for CodeGuard
 * 
 * Monitors and controls network requests to ensure privacy compliance.
 * Validates that:
 * - All static analysis is local (no network calls)
 * - Network features can be disabled
 * - No code is transmitted to telemetry services
 * 
 * Requirements: 8.1, 8.2, 8.4, 8.5
 */

import * as vscode from 'vscode';

export interface NetworkRequest {
  url: string;
  method: string;
  timestamp: number;
  purpose: 'ai-fix' | 'ai-explain' | 'telemetry' | 'other';
  containsCode: boolean;
}

export interface PrivacyViolation {
  type: 'unauthorized-network' | 'code-in-telemetry' | 'network-when-disabled';
  request: NetworkRequest;
  message: string;
}

/**
 * Privacy Monitor class
 * Tracks and validates all network requests for privacy compliance
 */
export class PrivacyMonitor {
  private static instance: PrivacyMonitor;
  private networkRequests: NetworkRequest[] = [];
  private violations: PrivacyViolation[] = [];
  private networkEnabled: boolean = true;
  private telemetryEnabled: boolean = false;

  private constructor() {
    // Private constructor for singleton
  }

  /**
   * Get singleton instance
   */
  public static getInstance(): PrivacyMonitor {
    if (!PrivacyMonitor.instance) {
      PrivacyMonitor.instance = new PrivacyMonitor();
    }
    return PrivacyMonitor.instance;
  }

  /**
   * Update privacy settings from configuration
   */
  public updateSettings(disableNetworkFeatures: boolean, disableTelemetry: boolean): void {
    this.networkEnabled = !disableNetworkFeatures;
    this.telemetryEnabled = !disableTelemetry;
  }

  /**
   * Check if network requests are allowed
   */
  public isNetworkAllowed(): boolean {
    return this.networkEnabled;
  }

  /**
   * Check if telemetry is allowed
   */
  public isTelemetryAllowed(): boolean {
    return this.telemetryEnabled;
  }

  /**
   * Validate a network request before it's made
   * 
   * @param url - Request URL
   * @param method - HTTP method
   * @param purpose - Purpose of the request
   * @param containsCode - Whether the request contains user code
   * @returns True if request is allowed, false otherwise
   */
  public validateRequest(
    url: string,
    method: string,
    purpose: NetworkRequest['purpose'],
    containsCode: boolean
  ): boolean {
    // Check if network is disabled
    if (!this.networkEnabled) {
      this.recordViolation({
        type: 'network-when-disabled',
        request: {
          url,
          method,
          timestamp: Date.now(),
          purpose,
          containsCode
        },
        message: 'Network request attempted while network features are disabled'
      });
      return false;
    }

    // Check if telemetry contains code (never allowed)
    if (purpose === 'telemetry' && containsCode) {
      this.recordViolation({
        type: 'code-in-telemetry',
        request: {
          url,
          method,
          timestamp: Date.now(),
          purpose,
          containsCode
        },
        message: 'Attempted to send code content to telemetry service'
      });
      return false;
    }

    // Check if telemetry is disabled
    if (purpose === 'telemetry' && !this.telemetryEnabled) {
      // This is not a violation, just blocked by settings
      return false;
    }

    // Request is allowed
    return true;
  }

  /**
   * Record a network request
   * 
   * @param url - Request URL
   * @param method - HTTP method
   * @param purpose - Purpose of the request
   * @param containsCode - Whether the request contains user code
   */
  public recordRequest(
    url: string,
    method: string,
    purpose: NetworkRequest['purpose'],
    containsCode: boolean
  ): void {
    const request: NetworkRequest = {
      url,
      method,
      timestamp: Date.now(),
      purpose,
      containsCode
    };

    this.networkRequests.push(request);

    // Keep only last 100 requests to avoid memory issues
    if (this.networkRequests.length > 100) {
      this.networkRequests.shift();
    }
  }

  /**
   * Record a privacy violation
   */
  private recordViolation(violation: PrivacyViolation): void {
    this.violations.push(violation);
    
    // Log violation
    console.error('Privacy violation detected:', violation);
    
    // Show warning to user
    vscode.window.showWarningMessage(
      `CodeGuard Privacy: ${violation.message}`,
      'View Details'
    ).then(action => {
      if (action === 'View Details') {
        this.showViolationDetails(violation);
      }
    });
  }

  /**
   * Show violation details to user
   */
  private showViolationDetails(violation: PrivacyViolation): void {
    const details = `
Privacy Violation Detected

Type: ${violation.type}
URL: ${violation.request.url}
Method: ${violation.request.method}
Purpose: ${violation.request.purpose}
Contains Code: ${violation.request.containsCode}
Time: ${new Date(violation.request.timestamp).toISOString()}

Message: ${violation.message}

This request was blocked to protect your privacy.
    `.trim();

    vscode.window.showInformationMessage(details);
  }

  /**
   * Get all recorded network requests
   */
  public getNetworkRequests(): NetworkRequest[] {
    return [...this.networkRequests];
  }

  /**
   * Get all privacy violations
   */
  public getViolations(): PrivacyViolation[] {
    return [...this.violations];
  }

  /**
   * Get network request statistics
   */
  public getStatistics(): {
    totalRequests: number;
    aiRequests: number;
    telemetryRequests: number;
    requestsWithCode: number;
    violations: number;
  } {
    return {
      totalRequests: this.networkRequests.length,
      aiRequests: this.networkRequests.filter(r => r.purpose === 'ai-fix' || r.purpose === 'ai-explain').length,
      telemetryRequests: this.networkRequests.filter(r => r.purpose === 'telemetry').length,
      requestsWithCode: this.networkRequests.filter(r => r.containsCode).length,
      violations: this.violations.length
    };
  }

  /**
   * Clear all recorded data (for testing)
   */
  public clear(): void {
    this.networkRequests = [];
    this.violations = [];
  }

  /**
   * Verify that static analysis is local (no network calls)
   * This should be called after analysis to ensure no network requests were made
   * 
   * @param beforeCount - Number of network requests before analysis
   * @returns True if no network requests were made during analysis
   */
  public verifyLocalAnalysis(beforeCount: number): boolean {
    const newRequests = this.networkRequests.slice(beforeCount);
    
    // Check if any new requests were made
    if (newRequests.length > 0) {
      // Check if any were for analysis purposes (should never happen)
      const analysisRequests = newRequests.filter(r => 
        r.purpose !== 'ai-fix' && r.purpose !== 'ai-explain' && r.purpose !== 'telemetry'
      );
      
      if (analysisRequests.length > 0) {
        console.error('Network requests detected during static analysis:', analysisRequests);
        return false;
      }
    }
    
    return true;
  }
}
