import type { ExtractedGroup } from '@pagesieve/core/types';
import type { SelectorGroup } from '@pagesieve/core/schema';
import { DOMInspector } from '@/dominspector';
import { getLogger } from '@pagesieve/core/logger';
import { initExtensionLogger } from '@/logger';
import { executeExtraction } from '@pagesieve/core/extractor';
import { browserEngine } from '@/browserEngine';
import { onMessage } from '@/messaging';

declare global {
    interface Window {
        __pagesieveContentScriptLoaded?: boolean;
    }
}

export default defineContentScript({
    matches: ['<all_urls>'],
    registration: 'runtime',
    main: function () {
        if (window.__pagesieveContentScriptLoaded) {
            return;
        }
        window.__pagesieveContentScriptLoaded = true;

        initExtensionLogger();
        const logger = getLogger(['ext', 'content']);
        const inspector: DOMInspector | null = new DOMInspector();

        /**
         * Waits for the DOM to stop changing for a specified duration
         */
        async function waitForDOMStable(
            timeout: number = 5_000,
            stabilityDuration: number = 700,
        ): Promise<boolean> {
            return new Promise((resolve) => {
                let stabilityTimer: ReturnType<typeof setTimeout> | null = null;

                const timeoutTimer = setTimeout(() => {
                    observer.disconnect();
                    if (stabilityTimer) clearTimeout(stabilityTimer);
                    logger.debug('timeout timer elapsed');
                    resolve(false);
                }, timeout);

                const observer = new MutationObserver(() => {
                    if (stabilityTimer) {
                        clearTimeout(stabilityTimer);
                    }

                    stabilityTimer = setTimeout(() => {
                        observer.disconnect();
                        clearTimeout(timeoutTimer);
                        logger.debug('stability timer elapsed');
                        resolve(true);
                    }, stabilityDuration);
                });

                observer.observe(document.body, {
                    childList: true,
                    subtree: true,
                    characterData: true,
                });
            });
        }

        /**
         * Extracts data from DOM elements using provided selectors
         */
        async function extractDataFromPage(selectors: SelectorGroup[]): Promise<ExtractedGroup[]> {
            return executeExtraction(browserEngine, document, selectors);
        }

        function cleanup() {
            inspector?.deactivate();
        }

        onMessage('ping', () => {
            return { connected: true };
        });

        onMessage('sidebarClosing', () => {
            // console.log('unloading sidebar in content script');
            cleanup();
            return { success: true };
        });

        onMessage('extractData', async ({ data }) => {
            try {
                const result = await extractDataFromPage(data.selectors);
                return {
                    result,
                    success: true,
                };
            } catch (error) {
                return {
                    result: [],
                    success: false,
                    error: error instanceof Error ? error.message : 'Unknown error occurred',
                };
            }
        });

        onMessage('waitForSelector', ({ data }) => {
            const { selector, timeout } = data;
            const pollMs = 50;
            return new Promise((resolve) => {
                const start = performance.now();

                const tick = async () => {
                    const el = await browserEngine.querySelector(document, selector);
                    if (el && el.checkVisibility()) {
                        return resolve({ success: true, succeeded: true });
                    }

                    if (performance.now() - start > timeout) {
                        return resolve({
                            success: false,
                            error: `Timed out waiting for "${selector}"`,
                        });
                    }
                    setTimeout(tick, pollMs);
                };

                tick();
            });
        });

        onMessage('inspectorActivate', ({ data }) => {
            if (inspector.isActive && inspector.activePickerId !== data.pickerId) {
                inspector.deactivate();
            }
            inspector.activate(data.pickerId, data.container);
            return { isActive: inspector.isActive };
        });

        onMessage('inspectorDeactivate', () => {
            inspector.deactivate();
            return { isActive: inspector.isActive };
        });

        onMessage('inspectorHighlight', ({ data }) => {
            if (inspector.isActive && inspector.activePickerId !== data.pickerId) {
                inspector.deactivate();
            }
            inspector.activate(data.pickerId, data.container, false);
            const foundElements = inspector.showSelectorHighlight(data.selector);
            return { isActive: inspector.isActive, foundElements: foundElements };
        });

        onMessage('inspectorAccept', () => {
            const selector = inspector.guessSelector();
            inspector.deactivate();
            return { computedSelector: selector };
        });

        onMessage('computePageHash', async ({ data }) => {
            let text: string = '';

            for (const elem of data.selectors) {
                if (elem.container) {
                    const containers = await browserEngine.querySelectorAll(
                        document.body,
                        elem.container,
                    );
                    logger.debug('Found {count} container elements', {
                        count: containers.length,
                    });
                    if (containers.length > 0) {
                        text += containers.map((i) => (i as HTMLElement).innerText).join();
                    }
                }
            }

            if (text.trim() === '') {
                text = document.body.innerText.replace(/\s+/g, ' ').trim();
            }

            const buffer = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));

            const hash = [...new Uint8Array(buffer)]
                .map((b) => b.toString(16).padStart(2, '0'))
                .join('');
            return { pageHash: hash };
        });

        onMessage('clickAndWaitForStable', async ({ data }) => {
            const el = browserEngine.querySelector(document.body, data.selector);
            if (!el) {
                logger.error('Element not found for click: {selector}', {
                    selector: data.selector,
                });
                return {
                    success: false,
                    error: `Element with selector '${data.selector}' not found.`,
                };
            }
            logger.debug('setting up dom stability');

            const stabilityDuration = data.stabilityDuration ?? 700;

            const waitPromise = waitForDOMStable(data.timeout, stabilityDuration);

            (el as HTMLElement).click();

            logger.debug('Click initiated, now waiting for DOM to stabilize...');
            const stable = await waitPromise;

            if (!stable) {
                return {
                    success: false,
                    error: `DOM did not stabilize within ${data.timeout}ms after click.`,
                };
            }

            logger.debug('DOM is stable after click.');
            return { success: true };
        });
    },
});
