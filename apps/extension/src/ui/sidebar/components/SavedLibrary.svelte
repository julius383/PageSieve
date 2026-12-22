<script lang="ts">
    import { onMount } from 'svelte';
    import { SvelteDate } from 'svelte/reactivity';

    import Inspect from 'svelte-inspect-value';

    import * as DropdownMenu from '$lib/components/ui/dropdown-menu/index.js';
    import * as InputGroup from '$lib/components/ui/input-group/index.js';
    import * as Collapsible from '$lib/components/ui/collapsible/index.js';
    import * as Card from '$lib/components/ui/card/index.js';
    import * as Tooltip from '$lib/components/ui/tooltip/index.js';
    import { buttonVariants } from '$lib/components/ui/button/index.js';
    import { ScrollArea } from '$lib/components/ui/scroll-area/index.js';

    import { default as dayjs } from 'dayjs';
    // import advancedFormat from 'dayjs/plugin/advancedFormat.js';
    // dayjs.extend(advancedFormat);

    import EditableInput from '@/ui/sidebar/components/EditableInput.svelte';

    import {
        Search,
        Pencil,
        Trash,
        ChevronsUpDownIcon,
        ArrowUpToLine,
        ArrowDownWideNarrow,
        Check,
    } from '@lucide/svelte';
    // import Button from '$lib/components/ui/button/button.svelte';
    import { Button } from '$lib/components/ui/button/index.js';

    import { allConfigs, refreshConfigs } from '@/ui/sidebar/stores/ui.svelte';
    import { loadConfig } from '@/ui/sidebar/actions';
    import { renameConfig, removeConfig } from '@/ui/sidebar/services/storage';

    import { confirm } from '@/ui/sidebar/services/confirm.svelte';
    import type { ScrapeConfig } from '@pagesieve/core/schema';

    onMount(() => {
        refreshConfigs();
        allConfigs.configs.sort(getSortFunction('Date Created', false));
    });

    let editingId = $state<string | null>(null);
    let newIdValue = $state('');

    let searchQuery = $state('');

    let sortModes = ['Date Created', 'Date Updated', 'ID', 'URL'];
    let sortBy = $state({ mode: sortModes[0], reverse: false });
    function getSortFunction(mode: string, reverse: boolean) {
        switch (mode) {
            case 'Date Created':
                return (a: ScrapeConfig, b: ScrapeConfig): number => {
                    if (reverse) {
                        return (
                            new SvelteDate(a.createdAt).getTime() -
                            new SvelteDate(b.createdAt).getTime()
                        );
                    } else {
                        return (
                            new SvelteDate(b.createdAt).getTime() -
                            new SvelteDate(a.createdAt).getTime()
                        );
                    }
                };
            case 'Date Updated':
                return (a: ScrapeConfig, b: ScrapeConfig): number => {
                    if (reverse) {
                        return (
                            new SvelteDate(a.updatedAt).getTime() -
                            new SvelteDate(b.updatedAt).getTime()
                        );
                    } else {
                        return (
                            new SvelteDate(b.updatedAt).getTime() -
                            new SvelteDate(a.updatedAt).getTime()
                        );
                    }
                };
            case 'ID':
                return (a: ScrapeConfig, b: ScrapeConfig): number => {
                    if (reverse) {
                        return -a.id.localeCompare(b.id);
                    } else {
                        return a.id.localeCompare(b.id);
                    }
                };
            case 'URL':
                return (a: ScrapeConfig, b: ScrapeConfig): number => {
                    if (reverse) {
                        return -a.url.localeCompare(b.url);
                    } else {
                        return a.url.localeCompare(b.url);
                    }
                };
            default:
                break;
        }
    }
    $effect(() => {
        allConfigs.configs.sort(getSortFunction(sortBy.mode, sortBy.reverse));
    });
    let filteredConfigs = $derived(
        allConfigs.configs.filter((item) => {
            const query = searchQuery.toLowerCase();
            const idMatches = item.id.toLowerCase().includes(query);
            const urlMatches = item.url?.toLowerCase().includes(query) ?? false;
            return idMatches || urlMatches;
        }),
    );

    function startEditing(item: { id: string }) {
        editingId = item.id;
        newIdValue = item.id;
    }

    function cancelEditing() {
        editingId = null;
        newIdValue = '';
    }

    async function saveRename(oldId: string) {
        if (newIdValue && oldId !== newIdValue) {
            await renameConfig(oldId, newIdValue);
            await refreshConfigs();
        }
        cancelEditing();
    }

    async function handleDelete(id: string): Promise<void> {
        if (
            await confirm({
                title: 'Delete config?',
                description: `This action cannot be undone. This will permanently delete config with id "${id}".`,
                confirmLabel: 'Delete',
                variant: 'destructive',
            })
        ) {
            await removeConfig(id);
            await refreshConfigs();
        }
    }
</script>

<div class="flex flex-col h-full gap-2">
    <div class="flex shrink-0">
        <InputGroup.Root>
            <InputGroup.Input placeholder="Type to search..." bind:value={searchQuery} />
            <InputGroup.Addon align="inline-start">
                <Search />
            </InputGroup.Addon>
            <InputGroup.Addon align="inline-end">
                <InputGroup.Button variant="secondary" onclick={() => (searchQuery = '')}
                    >Clear</InputGroup.Button
                >
            </InputGroup.Addon>
        </InputGroup.Root>

        <DropdownMenu.Root>
            <DropdownMenu.Trigger>
                <Button aria-label="Sort configs" size="icon" class="ml-2">
                    <ArrowDownWideNarrow />
                </Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content class="w-60">
                {#each sortModes as item (item)}
                    <DropdownMenu.Group>
                        <DropdownMenu.Item
                            onSelect={() => {
                                sortBy.mode = item;
                                sortBy.reverse = false;
                            }}
                        >
                            {item} ({#if item.startsWith('Date')}
                                newest on top
                            {:else}
                                A on top{/if})
                            {#if sortBy.mode == item && sortBy.reverse == false}
                                <Check class="accent-secondary-foreground" />
                            {/if}
                        </DropdownMenu.Item>
                        <DropdownMenu.Item
                            onSelect={() => {
                                sortBy.mode = item;
                                sortBy.reverse = true;
                            }}
                        >
                            {item} ({#if item.startsWith('Date')}
                                oldest on top
                            {:else}
                                Z on top{/if})
                            {#if sortBy.mode == item && sortBy.reverse == true}
                                <Check class="accent-accent" />
                            {/if}
                        </DropdownMenu.Item>
                    </DropdownMenu.Group>
                    <DropdownMenu.Separator />
                {/each}
                <DropdownMenu.Item disabled>Apply sorting to configs</DropdownMenu.Item>
            </DropdownMenu.Content>
        </DropdownMenu.Root>
    </div>

    <hr class="shrink-0" />
    <ScrollArea class="flex-1 min-h-0 pr-2">
        <div class="space-y-2 pb-2">
            {#each filteredConfigs as item (item.id)}
                <div class="p-1 rounded-md w-full">
                    <Card.Root>
                        <Card.Header>
                            <Card.Title class="text-wrap break-all">
                                <EditableInput
                                    editing={editingId === item.id}
                                    displayValue={item.id}
                                    bind:editValue={newIdValue}
                                    onSave={() => saveRename(item.id)}
                                    onCancel={cancelEditing}
                                />
                            </Card.Title>
                            <Card.Description
                                >Saved on {dayjs(item.updatedAt).format(
                                    'DD MMM YYYY',
                                )}</Card.Description
                            >
                            <Card.Action>
                                {#if editingId !== item.id}
                                    <div class="flex items-end gap-x-1 flex-start">
                                        <Tooltip.Root>
                                            <Tooltip.Trigger>
                                                <Button
                                                    aria-label="Edit config name"
                                                    onclick={() => startEditing(item)}
                                                    variant="outline"
                                                    size="icon"
                                                >
                                                    <Pencil />
                                                </Button>
                                            </Tooltip.Trigger>
                                            <Tooltip.Content>
                                                <p>Rename config</p>
                                            </Tooltip.Content>
                                        </Tooltip.Root>

                                        <Button
                                            aria-label="Delete config"
                                            onclick={() => handleDelete(item.id)}
                                            variant="destructive"
                                            size="icon"
                                        >
                                            <Trash />
                                        </Button>
                                    </div>
                                {/if}
                            </Card.Action>
                        </Card.Header>
                        <Card.Content>
                            <Collapsible.Root>
                                <div class="flex items-center justify-between space-x-4">
                                    <h4 class="text-sm">Show Configuration</h4>
                                    <Collapsible.Trigger
                                        class={buttonVariants({
                                            variant: 'ghost',
                                            size: 'sm',
                                            class: 'w-9 p-0',
                                        })}
                                    >
                                        <ChevronsUpDownIcon />
                                        <span class="sr-only">Toggle</span>
                                    </Collapsible.Trigger>
                                </div>
                                <Collapsible.Content>
                                    <div
                                        class="p-2 rounded-md flex-1 min-h-0 min-w-0 w-full inspect-scroll-container overflow-x-scroll"
                                    >
                                        <Inspect
                                            value={item}
                                            expandLevel={2}
                                            theme="dark"
                                            borderless={true}
                                            --inspect-font="var(--font-mono)"
                                            --inspect-font-size="14px"
                                        />
                                    </div>
                                </Collapsible.Content>
                            </Collapsible.Root>
                        </Card.Content>
                        <Card.Footer>
                            <Button class="w-full" onclick={() => loadConfig(item)}>
                                <ArrowUpToLine />
                                Load Config
                            </Button>
                        </Card.Footer>
                    </Card.Root>
                </div>
            {/each}
        </div>
    </ScrollArea>
</div>

<style>
    .inspect-scroll-container :global(.svelte-inspect-value) {
        --inspect-width: max-content;
        --inspect-min-width: 100%;
        --inspect-max-width: none;
        container-type: normal;
        overflow: visible;
    }

    .inspect-scroll-container :global(.svelte-inspect-value .body) {
        overflow: visible;
    }

    .inspect-scroll-container :global(.svelte-inspect-value .line) {
        width: max-content;
        min-width: 100%;
        max-width: none;
    }

    .inspect-scroll-container :global(.svelte-inspect-value .value),
    .inspect-scroll-container :global(.svelte-inspect-value .stringvalue) {
        overflow: visible;
        text-overflow: unset;
        max-width: none;
    }

    .inspect-scroll-container :global(.svelte-inspect-value .indent) {
        overflow: visible;
        max-height: none;
    }

    .inspect-scroll-container :global(.svelte-inspect-value .tools) {
        position: sticky;
        top: auto;
        bottom: auto;
        right: 0;
        margin-left: auto;
        flex-shrink: 0;
    }
</style>
