import { SvelteDate } from 'svelte/reactivity';
import type { SelectorGroup } from '@pagesieve/core/schema';
import {
    extractedData,
    runWithStatus,
    runWithStatusAsync,
    setStatus,
} from '@/ui/sidebar/stores/ui.svelte';
import { generateConfigId, normalizeUrl, validateSelectors } from '@pagesieve/core/util';
import {
    scrapeConfig,
    setScrapeConfig,
    commitPaginationToScrapeConfig,
    matchURLPattern,
} from '@/ui/sidebar/stores/scrapeConfig.svelte';
import { ScrapeConfig } from '@pagesieve/core/schema';
import { getConfig, saveToBrowser } from '@/ui/sidebar/services/storage';
import { promptConflict } from '@/ui/sidebar/services/conflict.svelte';
import { type ExtractedGroup, PaginationStateStatus } from '@pagesieve/core/types';
import { sendMessage } from '@/messaging';

const PING_TIMEOUT_MS = 3000;
const CONTENT_SCRIPT_NOT_CONNECTED_MSG =
    'Content script is not connected in the current tab. Reload the page and try again.';

/**
 * Validates that an active tab exists and its content script responds to a ping.
 * Sets an errored status and returns null if the content script is not connected.
 */
export async function requireConnectedTab(
    existingTab?: browser.tabs.Tab,
): Promise<(browser.tabs.Tab & { id: number }) | null> {
    const tab =
        existingTab ?? (await browser.tabs.query({ active: true, currentWindow: true }))[0];
    if (!tab?.id) {
        setStatus('errored', 'Failed to find active tab');
        return null;
    }

    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
        const res = await Promise.race([
            sendMessage('ping', undefined, tab.id),
            new Promise<never>((_, reject) => {
                timeoutId = setTimeout(
                    () => reject(new Error('Content script ping timed out')),
                    PING_TIMEOUT_MS,
                );
            }),
        ]);

        if (!res?.connected) {
            setStatus('errored', CONTENT_SCRIPT_NOT_CONNECTED_MSG);
            return null;
        }
        return tab as browser.tabs.Tab & { id: number };
    } catch {
        setStatus('errored', CONTENT_SCRIPT_NOT_CONNECTED_MSG);
        return null;
    } finally {
        if (timeoutId !== undefined) clearTimeout(timeoutId);
    }
}

/**
 * Extracts data from current tab using defined selector. Returns via
 * browser sendMessage
 */
export async function extractData(selectors: SelectorGroup[]): Promise<void> {
    try {
        const tab = await requireConnectedTab();
        if (!tab) return;

        setStatus('extracting', `Extracting data from ${tab.url}`);
        const response = await sendMessage(
            'extractData',
            {
                selectors: JSON.parse(JSON.stringify(selectors)),
            },
            tab.id,
        );

        if (response && response.result) {
            if (scrapeConfig.options.appendData) {
                response.result.forEach((newGroup: ExtractedGroup) => {
                    const existingGroup = extractedData.data.find((d) => d.id === newGroup.id);
                    if (existingGroup) {
                        existingGroup.results = existingGroup.results.concat(newGroup.results);
                    } else {
                        extractedData.data.push(newGroup);
                    }
                });
                // re-assign to trigger reactivity
                extractedData.data = [...extractedData.data];
            } else {
                extractedData.data = [...response.result];
            }
            return;
        } else {
            setStatus('errored', response.error);
            return;
        }
    } catch (error) {
        if (error instanceof Error) {
            setStatus('errored', `extraction failed with error ${error.message}`);
        }
        return;
    }
}

/**
 * Imports ScrapeConfig from a file into UI
 */
export function importConfig(event: Event) {
    const fileInput = event.target as HTMLInputElement;
    const file = fileInput.files?.[0];
    if (!file) return;

    runWithStatus(
        {
            status: 'importing',
            message: `importing ScrapeConfig from ${file.name}`,
            timestamp: new SvelteDate().toISOString(),
        },
        () => {
            let configData;
            const reader = new FileReader();
            reader.onload = () => {
                if (reader.result) {
                    configData = JSON.parse(reader.result as string);
                    const result = ScrapeConfig.safeParse(configData);
                    if (!result.success) {
                        console.error(result.error); // ZodError instance
                    } else {
                        setScrapeConfig(result.data);
                    }
                    console.dir(configData);
                }
            };
            reader.readAsText(file);
            fileInput.value = ''; // Reset for next use
        },
    );
}

/**
 * Export ScrapeConfig to JSON file for download by user
 */
export async function exportConfig(): Promise<string> {
    commitPaginationToScrapeConfig();
    const config = JSON.parse(JSON.stringify(scrapeConfig)) as ScrapeConfig;
    const filename = await generateConfigId(scrapeConfig.url, config.selectors);
    runWithStatus(
        {
            status: 'exporting',
            message: `exporting config with id ${filename}`,
            timestamp: new SvelteDate().toISOString(),
        },
        () => {
            const dataStr =
                'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(config));
            const downloadAnchorNode = document.createElement('a');
            downloadAnchorNode.setAttribute('href', dataStr);

            downloadAnchorNode.setAttribute('download', `${filename}.json`);
            document.body.appendChild(downloadAnchorNode);
            downloadAnchorNode.click();
            downloadAnchorNode.remove();
        },
    );
    return filename;
}

/**
 * Saves ccnfig to browser local storage
 */
export async function saveConfig() {
    commitPaginationToScrapeConfig();
    const config = JSON.parse(JSON.stringify(scrapeConfig)) as ScrapeConfig;
    let targetId = scrapeConfig.id || (await generateConfigId(scrapeConfig.url, config.selectors));
    let overwrite = false;

    while (await getConfig(targetId)) {
        const resolution = await promptConflict({
            key: targetId,
            title: 'Config name conflict',
            description: `A configuration with the name "${targetId}" already exists.`,
            renameLabel: 'Rename',
            replaceLabel: 'Replace',
            cancelLabel: 'Cancel',
        });

        if (resolution.action === 'cancel') {
            return;
        }

        if (resolution.action === 'replace') {
            overwrite = true;
            break;
        }

        if (resolution.action === 'rename') {
            targetId = resolution.name;
        }
    }

    await runWithStatusAsync(
        {
            status: 'saving',
            message: `Saving config "${targetId}" for ${config.url}`,
            timestamp: new SvelteDate().toISOString(),
        },
        async () => {
            const result = await saveToBrowser(targetId, config, overwrite);
            if (!result) {
                setStatus('errored', `Failed to save config with id "${targetId}"`);
            } else {
                scrapeConfig.id = targetId;
            }
        },
    );
}

/**
 * Load config from browser storage into UI
 */
export function loadConfig(config: ScrapeConfig) {
    runWithStatus(
        {
            status: 'loading',
            message: `Loading config ${config.id} from browser storage`,
            timestamp: new SvelteDate().toISOString(),
        },
        () => {
            setScrapeConfig(config);
        },
    );
}

/**
 * Navigate to next page based on defined pagination config
 */
export async function navigateTo(config: ScrapeConfig) {
    // TODO: validate nav inputs before running
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) {
        setStatus('errored', 'Failed to find active tab');
        return;
    }

    const urlPatternNoMatch = !matchURLPattern(config.urlPattern, tab.url);

    let currentURL: string | undefined = tab.url;
    if (normalizeUrl(tab.url as string) !== normalizeUrl(config.url) && urlPatternNoMatch) {
        currentURL = undefined;
    }

    if (currentURL !== undefined || config.pagination.mode === 'next') {
        if (!(await requireConnectedTab(tab))) {
            return;
        }
    }

    return await runWithStatusAsync(
        {
            status: 'navigating',
            message: `Navigating to next page based on ${config.pagination.mode}`,
            timestamp: new SvelteDate().toISOString(),
        },
        async () => {
            const navRes = await sendMessage('testNavigate', {
                config: config,
                tabUrl: currentURL,
            });
            if (navRes?.paginationStatus === PaginationStateStatus.Failed) {
                setStatus(
                    'errored',
                    `failed to navigate to next page with ${config.pagination.mode}`,
                );
            }
            return navRes?.paginationStatus;
        },
    );
}

/**
 * 'main' function of extension
 */
export async function runConfig() {
    commitPaginationToScrapeConfig();
    const config = JSON.parse(JSON.stringify(scrapeConfig)) as ScrapeConfig;

    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) {
        setStatus('errored', 'Failed to find active tab');
        return;
    }

    const selectorValidations = Object.values(validateSelectors(config.selectors)).flat();

    if (!selectorValidations.reduce((acc, val) => acc && val.valid, true)) {
        const errors = selectorValidations
            .filter((val) => !val.valid)
            .map((val) => {
                const idWithName = (
                    val.id.startsWith('g_')
                        ? config.selectors.map(({ id, name }) => ({ id, name }))
                        : config.selectors
                              .map(({ fields }) => fields)
                              .flat()
                              .map(({ id, name }) => ({ id, name }))
                ).find(({ id }) => id == val.id);
                return `Error on ${val.id.startsWith('g_') ? 'group' : 'field'} "${idWithName?.name ?? val.id}":\n\n ${val.error}`;
            });
        setStatus('errored', errors.join('\n'));
        return;
    }

    if (!config.id) {
        // newly created ScrapeConfig
        if (tab.url === undefined) {
            setStatus('errored', 'Extraction not possible in current tab. Unable to get URL');
            return;
        }
        if (!(await requireConnectedTab(tab))) {
            return;
        }
        scrapeConfig.url = tab.url;
        scrapeConfig.id = await generateConfigId(scrapeConfig.url || '', config.selectors);

        // Trigger the background machine
        sendMessage('runMain', {
            config,
            // tabId: tab.id,
            tabUrl: tab.url,
        }).catch(() => {});
    } else {
        const urlPatternNoMatch = !matchURLPattern(config.urlPattern, tab.url);
        let currentURL: string | undefined = tab?.url;
        if (normalizeUrl(tab.url as string) !== normalizeUrl(config.url) && urlPatternNoMatch) {
            // TODO: open in new tab configurable in settings
            currentURL = undefined;
        }
        if (currentURL !== undefined && !(await requireConnectedTab(tab))) {
            return;
        }
        scrapeConfig.id = await generateConfigId(scrapeConfig.url || '', config.selectors);

        sendMessage('runMain', {
            config,
            // tabId: tab.id,
            tabUrl: currentURL,
        }).catch(() => {});
    }
}

export async function stopRun() {
    // Trigger the background machine
    sendMessage('stopMain', undefined).catch(() => {});
}
