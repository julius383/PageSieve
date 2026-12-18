import { SvelteDate } from 'svelte/reactivity';
import type { ExtractedGroup } from '@pagesieve/core/types';
import type { ExtensionStatus, StatusLevel } from '@/types';
import type { ScrapeConfig } from '@pagesieve/core/schema';
import { onMessage } from '@/messaging';
import {
    getAllConfigs,
    getAllSnapshots,
    type Snapshot,
    removeSnapshot,
} from '@/ui/sidebar/services/storage';
import { scrapeConfig } from './scrapeConfig.svelte';

export const extractedData = $state<{ data: ExtractedGroup[] }>({
    data: [{ id: '', results: [] }],
});

// Library of saved configs
export const allSnapshots = $state<{ snapshots: Snapshot[] }>({ snapshots: [] });
export async function refreshSnapshots() {
    allSnapshots.snapshots = await getAllSnapshots();
}

export const extensionStatus = $state<ExtensionStatus>({
    status: 'idle',
    message: 'ready',
    timestamp: new SvelteDate().toISOString(),
    // progress: { progressIndex: 1, progressMax: 0 },
});

export function runWithStatus<T>(status: ExtensionStatus, fn: () => T) {
    const prev = $state.snapshot(extensionStatus);
    setStatus(status.status, status.message);
    try {
        fn();
    } catch (error) {
        if (error instanceof Error) {
            setStatus('errored', error.message);
        }
    } finally {
        // restore only if no error replaced it
        if (extensionStatus.status !== 'errored') {
            setTimeout(() => {
                Object.assign(extensionStatus, prev);
            }, 1000);
        }
    }
}

export async function runWithStatusAsync<T>(status: ExtensionStatus, fn: () => Promise<T>) {
    const prev = $state.snapshot(extensionStatus);
    setStatus(status.status, status.message);
    try {
        return await fn();
    } catch (error) {
        if (error instanceof Error) {
            setStatus('errored', error.message);
        }
    } finally {
        // restore only if no error replaced it
        if (extensionStatus.status !== 'errored') {
            setTimeout(() => {
                setStatus(prev.status, prev.message);
            }, 1000);
        }
    }
}

export function setStatus(
    status: StatusLevel,
    message?: string,
    progress?: { progressIndex: number; progressMax: number },
) {
    Object.assign(extensionStatus, {
        status,
        message: message ? message : status,
        timestamp: new SvelteDate().toISOString(),
        // ...(progress ?? {}),
    });
    if (progress != null) {
        extensionStatus.progress = progress;
    }
}

export function getStatus(): StatusLevel {
    return extensionStatus.status;
}

export function resetExtractedData() {
    extractedData.data = [{ id: '', results: [] }];
}

export function setExtractedData(data: ExtractedGroup[]) {
    extractedData.data = data;
}

// Single shared listener for element picker events (messaging allows one listener per context)
type ElementSelectedCallback = (data: { selector: string | null; foundElements: number }) => void;
const elementPickerCallbacks = new Map<string, ElementSelectedCallback>();
let removeElementPickerListener: (() => void) | null = null;

export function registerElementPickerListener(
    pickerId: string,
    callback: ElementSelectedCallback,
): () => void {
    elementPickerCallbacks.set(pickerId, callback);
    if (!removeElementPickerListener) {
        removeElementPickerListener = onMessage('selectorElementSelected', ({ data }) => {
            if (!data.pickerId) return;
            const cb = elementPickerCallbacks.get(data.pickerId);
            cb?.({ selector: data.selector, foundElements: data.foundElements });
        });
    }
    return () => {
        elementPickerCallbacks.delete(pickerId);
        if (elementPickerCallbacks.size === 0 && removeElementPickerListener) {
            removeElementPickerListener();
            removeElementPickerListener = null;
        }
    };
}

// Listener for messages from background script to status
onMessage('updateScrapeStatus', async ({ data }) => {
    const { status, message, progressIndex, progressMax, results } = data;
    if (results.length > 0) {
        extractedData.data = [...results];
    }
    const progress =
        progressIndex != null && progressMax != null
            ? { progressIndex, progressMax }
            : undefined;
    setStatus(status, message, progress);
    if (status == 'completed') {
        // cleanup succeeded snapshot
        // TODO: think about making this optional through a setting value
        await removeSnapshot(scrapeConfig.id);
    }
});

// Library of saved configs
export const allConfigs = $state<{ configs: ScrapeConfig[] }>({ configs: [] });
export async function refreshConfigs() {
    const configs = await getAllConfigs();
    allConfigs.configs = configs;
}
