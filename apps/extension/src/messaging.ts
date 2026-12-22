import { defineExtensionMessaging } from '@webext-core/messaging';
import type { ScrapeConfig, SelectorGroup } from '@pagesieve/core/schema';
import type { ExtractedGroup, PaginationStateStatus } from '@pagesieve/core/types';
import type { StatusLevel } from '@/types';

export interface SerializedLogRecord {
    level: string;
    category: readonly string[];
    message: readonly unknown[];
    properties: Record<string, unknown>;
    timestamp: number;
}

export interface ProtocolMap {
    // Background
    runMain(data: { config: ScrapeConfig; tabUrl: string | undefined }): void;
    stopMain(): { success: boolean };
    getTabUrl(): { url?: string; title?: string } | undefined;
    openFullPage(data?: { makeActive?: boolean }): void;
    testNavigate(data: {
        config: ScrapeConfig;
        tabUrl: string | undefined;
    }): { paginationStatus: PaginationStateStatus } | undefined;

    // Content script
    ping(): { connected: boolean };
    sidebarClosing(): { success: boolean };
    extractData(data: { selectors: SelectorGroup[] }): {
        result: ExtractedGroup[];
        success: boolean;
        error?: string;
    };
    waitForSelector(data: { selector: string; timeout: number }): {
        success: boolean;
        succeeded?: boolean;
        error?: string;
    };
    inspectorActivate(data: { pickerId: string; container?: string }): { isActive: boolean };
    inspectorDeactivate(): { isActive: boolean };
    inspectorHighlight(data: { pickerId: string; selector: string; container?: string }): {
        isActive: boolean;
        foundElements: number;
    };
    inspectorAccept(): { computedSelector: string | null };
    computePageHash(data: { selectors: SelectorGroup[] }): { pageHash: string };
    clickAndWaitForStable(data: {
        selector: string;
        stabilityDuration?: number;
        timeout?: number;
    }): { success: boolean; error?: string };

    // Sidebar / UI / Logger
    updateScrapeStatus(data: {
        status: StatusLevel;
        message?: string;
        progressIndex?: number;
        progressMax?: number;
        results: ExtractedGroup[];
    }): void;
    selectorElementSelected(data: {
        pickerId: string | null;
        selector: string | null;
        foundElements: number;
    }): void;
    addToLogStore(data: { record: SerializedLogRecord }): void;
    LOG_RAW(data: { record: SerializedLogRecord }): void;
}

export const { sendMessage, onMessage, removeAllListeners } =
    defineExtensionMessaging<ProtocolMap>();
