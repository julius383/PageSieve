<script lang="ts">
    import { onMount } from 'svelte';
    import ActionBar from '@/ui/sidebar/components/ActionBar.svelte';
    import SavedLibrary from '@/ui/sidebar/components/SavedLibrary.svelte';
    import ResultsViewer from '@/ui/sidebar/components/ResultsViewer.svelte';
    import ConfigPanel from '@/ui/sidebar/components/ConfigPanel.svelte';
    import FieldConstructor from '@/ui/sidebar/components/FieldConstructor.svelte';

    import StatusIndicator from '@/ui/sidebar/components/StatusIndicator.svelte';
    import LogViewer from '@/ui/sidebar/components/LogViewer.svelte';

    import * as Tooltip from '$lib/components/ui/tooltip/index.js';
    import { Separator } from '$lib/components/ui/separator';
    import * as Accordion from '$lib/components/ui/accordion/index.js';

    import { Button } from '$lib/components/ui/button';
    import * as Tabs from '$lib/components/ui/tabs';
    import { ChevronDown, ChevronUp } from '@lucide/svelte';
    import * as Resizable from '$lib/components/ui/resizable/index.js';

    import { extractedData } from '@/ui/sidebar/stores/ui.svelte';
    import ConfirmDialog from '@/ui/sidebar/components/ConfirmDialog.svelte';
    import ConflictDialog from '@/ui/sidebar/components/ConflictDialog.svelte';

    const { Root: TabsRoot, List: TabsList, Trigger: TabsTrigger, Content: TabsContent } = Tabs;

    let registeredScript: browser.contentScripts.RegisteredContentScript | null = null;
    onMount(() => {
        // connect to background script to signal when sidebar closed using disconnect
        const port = browser.runtime.connect({ name: 'sidebar' });
        async function setup() {
            // TODO: make this configurable in settings in case user only wants content script in activeTab
            if (import.meta.env.MANIFEST_VERSION === 2) {
                registeredScript = await browser.contentScripts.register({
                    matches: ['<all_urls>'],
                    js: [{ file: 'content-scripts/content.js' }],
                    runAt: 'document_idle',
                });
            } else {
                browser.scripting
                    .registerContentScripts([
                        {
                            id: 'pagesieve-script',
                            js: ['content-scripts/content.js'],
                            persistAcrossSessions: false,
                            matches: ['<all_urls>', 'http://*/*', 'https://*/*'],
                            runAt: 'document_idle',
                        },
                    ])
                    .then(() => console.log('registration complete'))
                    .catch((err) => console.warn('unexpected error', err));
            }

            // inject into current tab
            const [tab] = await browser.tabs.query({
                active: true,
                currentWindow: true,
            });

            if (tab?.id !== undefined) {
                if (import.meta.env.MANIFEST_VERSION === 2) {
                    await browser.tabs
                        .executeScript(tab.id, {
                            file: 'content-scripts/content.js',
                            runAt: 'document_idle',
                        })
                        .catch(() => {});
                } else {
                    await browser.scripting
                        .executeScript({
                            target: { tabId: tab.id },
                            files: ['/content-scripts/content.js'],
                        })
                        .catch(() => {});
                }
            }
        }
        setup();
        console.log('Done setting up content-script');

        return () => {
            void cleanup();
            port.disconnect();
        };
    });

    async function cleanup() {
        if (registeredScript) {
            await registeredScript.unregister();
            registeredScript = null;
        }

        if (import.meta.env.MANIFEST_VERSION === 3) {
            browser.scripting
                .unregisterContentScripts({ ids: ['pagesieve-script'] })
                .then(() => console.log('un-registration complete'));
        }
    }

    let logViewerAccordionValue = $state<string | undefined>(undefined);

    const totalResults = $derived(
        extractedData.data.reduce((sum, group) => sum + group.results.length, 0),
    );
</script>

<main class="p-2 flex flex-col gap-1 bg-background text-foreground h-screen">
    <Tooltip.Provider>
        <ConfirmDialog />
        <ConflictDialog />
        <div
            class="flex shrink-0 items-center justify-between border-b bg-background py-1.5 w-full gap-1"
        >
            <div class="flex items-center gap-1 shrink-0">
                <ActionBar />
            </div>
            <Separator orientation="vertical" class="mx-0.5 h-4" />
            <div class="flex items-center gap-1 min-w-0 shrink">
                <StatusIndicator />
                <Button
                    aria-label="Show logs"
                    variant="ghost"
                    size="icon"
                    class="shrink-0"
                    onclick={() =>
                        (logViewerAccordionValue =
                            logViewerAccordionValue === 'log-viewer-item'
                                ? undefined
                                : 'log-viewer-item')}
                >
                    {#if logViewerAccordionValue === 'log-viewer-item'}
                        <ChevronUp class="size-4" strokeWidth={2} color="#fff" />
                    {:else}
                        <ChevronDown class="size-4" strokeWidth={2} color="#fff" />
                    {/if}
                </Button>
            </div>
        </div>

        <!-- Moved Accordion.Root -->
        <Accordion.Root type="single" bind:value={logViewerAccordionValue}>
            <Accordion.Item value="log-viewer-item">
                <Accordion.Content>
                    <LogViewer />
                    <Separator orientation="horizontal" class="mx-2 h-4" />
                </Accordion.Content>
            </Accordion.Item>
        </Accordion.Root>
        <TabsRoot value="selectorDefs" class="flex-1 min-h-0 flex flex-col">
            <TabsList class="grid w-full grid-cols-3">
                <TabsTrigger data-testid="selectors-tab" value="selectorDefs">Selectors</TabsTrigger>
                <TabsTrigger data-testid="properties-tab" value="properties">Config</TabsTrigger>
                <TabsTrigger data-testid="library-tab" value="saved-configs">Library</TabsTrigger>
            </TabsList>
            <TabsContent value="selectorDefs" class="pt-4 flex-1 flex flex-col">
                <Resizable.PaneGroup direction="vertical" class="flex-1 overflow-auto">
                    <Resizable.Pane defaultSize={totalResults > 0 ? 40 : 60} class="flex flex-col">
                        <FieldConstructor />
                    </Resizable.Pane>
                    <Resizable.Handle withHandle />

                    <Resizable.Pane defaultSize={totalResults > 0 ? 60 : 40} class="flex flex-col">
                        <ResultsViewer openInNewTab={false} />
                    </Resizable.Pane>
                </Resizable.PaneGroup>
            </TabsContent>
            <TabsContent
                value="properties"
                class="pt-4 flex-1 min-h-0 flex flex-col overflow-hidden"
            >
                <ConfigPanel />
            </TabsContent>
            <TabsContent
                value="saved-configs"
                class="pt-4 flex-1 min-h-0 flex flex-col overflow-hidden"
            >
                <SavedLibrary />
            </TabsContent>
        </TabsRoot>
    </Tooltip.Provider>
</main>
