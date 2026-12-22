<script lang="ts">
    import { SvelteSet } from 'svelte/reactivity';
    import FieldGroup from '@/ui/sidebar/components/FieldGroup.svelte';
    import ElementPicker from '@/ui/sidebar/components/ElementPicker.svelte';
    import { Button } from '$lib/components/ui/button';
    import * as ButtonGroup from '$lib/components/ui/button-group/index.js';
    import { ChevronDown, ChevronUp, X, Pencil, Box, Blocks } from '@lucide/svelte';
    import * as Tooltip from '$lib/components/ui/tooltip/index.js';
    import { ScrollArea } from '$lib/components/ui/scroll-area/index.js';

    import {
        addField,
        removeGroup,
        renameGroup,
        scrapeConfig,
        addGroup,
    } from '@/ui/sidebar/stores/scrapeConfig.svelte';
    import EditableInput from '@/ui/sidebar/components/EditableInput.svelte';
    import * as Accordion from '$lib/components/ui/accordion/index.js';
    import { confirm } from '@/ui/sidebar/services/confirm.svelte';

    // let group = scrapeConfig.selectors[0];
    let showLabels = $derived(scrapeConfig.selectors.length > 1);

    let openGroups = $state<string[]>([]);
    const seenGroupIds = new SvelteSet<string>();

    $effect(() => {
        const currentGroupIds = scrapeConfig.selectors.map((g) => g.id.toString());
        const currentIdSet = new Set(currentGroupIds);

        for (const id of seenGroupIds) {
            if (!currentIdSet.has(id)) {
                seenGroupIds.delete(id);
            }
        }

        const newGroupIds = currentGroupIds.filter((id) => !seenGroupIds.has(id));

        if (newGroupIds.length > 0) {
            for (const id of newGroupIds) {
                seenGroupIds.add(id);
            }
            openGroups = Array.from(new Set([...openGroups, ...newGroupIds]));
        }
    });

    let editingGroupId = $state<string | null>(null);
    let editValue = $state('');

    function startEditing(group: { id: string; name: string }) {
        editingGroupId = group.id;
        editValue = group.name;
    }

    function saveName() {
        if (editingGroupId !== null) {
            renameGroup(editingGroupId, editValue);
        }
        cancelEditing();
    }

    function cancelEditing() {
        editingGroupId = null;
        editValue = '';
    }

    function toggleGroup(id: string) {
        if (openGroups.includes(id)) {
            openGroups = openGroups.filter((g) => g !== id);
        } else {
            openGroups = [...openGroups, id];
        }
    }

    async function handleDeleteGroup(id: string) {
        if (
            await confirm({
                title: 'Delete group?',
                description: `This will permanently delete Group ${id} and all its fields. This action cannot be undone.`,
                confirmLabel: 'Delete',
                variant: 'destructive',
            })
        ) {
            removeGroup(id);
        }
    }
</script>

{#if scrapeConfig.selectors !== undefined}
    <ScrollArea class="h-full">
        <section id="field-constructor" class="pt-0.5 pr-2" data-testid="field-constructor">
            <Accordion.Root type="multiple" bind:value={openGroups}>
                {#each scrapeConfig.selectors as group (group.id)}
                    <div class="border rounded-lg overflow-hidden mb-4">
                        {#if showLabels}
                            <div
                                class="flex items-center justify-between px-2 py-1.5 bg-muted/40 cursor-pointer select-none hover:bg-muted/60 transition-colors {openGroups.includes(
                                    group.id,
                                )
                                    ? 'border-b'
                                    : ''}"
                                onclick={() => toggleGroup(group.id)}
                                role="button"
                                tabindex="0"
                                onkeydown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        toggleGroup(group.id);
                                    }
                                }}
                            >
                                <div class="flex items-center gap-1.5 min-w-0">
                                    <Tooltip.Root>
                                        <Tooltip.Trigger>
                                            <Button
                                                aria-label="Toggle group collapse"
                                                size="icon"
                                                variant="ghost"
                                                class="size-6 p-0 hover:bg-white/10 shrink-0"
                                                onclick={(e) => {
                                                    e.stopPropagation();
                                                    toggleGroup(group.id);
                                                }}
                                            >
                                                {#if openGroups.includes(group.id)}
                                                    <ChevronUp
                                                        class="size-4 transition-transform"
                                                    />
                                                {:else}
                                                    <ChevronDown
                                                        class="size-4 transition-transform"
                                                    />
                                                {/if}
                                            </Button>
                                        </Tooltip.Trigger>
                                        <Tooltip.Content>Toggle group</Tooltip.Content>
                                    </Tooltip.Root>

                                    <div
                                        class="text-xs font-medium text-foreground flex items-center h-6 min-w-0"
                                        onclick={(e) => e.stopPropagation()}
                                        onkeydown={(e) => e.stopPropagation()}
                                        role="presentation"
                                    >
                                        <EditableInput
                                            editing={editingGroupId === group.id}
                                            bind:editValue
                                            displayValue={group.name}
                                            onSave={saveName}
                                            onCancel={cancelEditing}
                                            iconSize="icon-sm"
                                        />
                                    </div>

                                    {#if editingGroupId !== group.id}
                                        <span
                                            class="text-[11px] text-muted-foreground select-none shrink-0"
                                        >
                                            ({group.fields.length}
                                            {group.fields.length === 1 ? 'field' : 'fields'})
                                        </span>
                                    {/if}
                                </div>

                                <div
                                    class="flex items-center gap-1 shrink-0"
                                    onclick={(e) => e.stopPropagation()}
                                    role="presentation"
                                >
                                    {#if editingGroupId !== group.id}
                                        <Tooltip.Root>
                                            <Tooltip.Trigger>
                                                <Button
                                                    aria-label="Edit group name"
                                                    size="icon"
                                                    variant="ghost"
                                                    class="size-6 p-0 hover:text-foreground hover:bg-white/10"
                                                    onclick={() => startEditing(group)}
                                                >
                                                    <Pencil class="size-3.5" />
                                                </Button>
                                            </Tooltip.Trigger>
                                            <Tooltip.Content>Rename group</Tooltip.Content>
                                        </Tooltip.Root>

                                        <Tooltip.Root>
                                            <Tooltip.Trigger>
                                                <Button
                                                    aria-label="Delete group"
                                                    size="icon"
                                                    variant="ghost"
                                                    class="size-6 p-0 hover:text-destructive hover:bg-destructive/10"
                                                    onclick={() => handleDeleteGroup(group.id)}
                                                >
                                                    <X class="size-3.5" />
                                                </Button>
                                            </Tooltip.Trigger>
                                            <Tooltip.Content>Delete group</Tooltip.Content>
                                        </Tooltip.Root>
                                    {/if}
                                </div>
                            </div>
                        {/if}
                        <Accordion.Item value={group.id} class="border-none">
                            <Accordion.Content class="p-4">
                                <div class="bg-secondary space-y-4 mb-6">
                                    <ElementPicker
                                        label="Container Selector"
                                        header_style="font-bold text-md leading-none"
                                        bind:cssSelector={group.container}
                                    />
                                </div>
                                <div class="pl-2 space-y-4 flex-1 overflow-y-auto">
                                    {#each group.fields as field (field.id)}
                                        <FieldGroup
                                            id={field.id}
                                            container={group.container}
                                            bind:fieldName={field.name}
                                            bind:cssSelector={field.selector}
                                            bind:type={field.type}
                                            bind:extract={field.extract}
                                            bind:attribute={field.attribute}
                                            bind:property={field.property}
                                            bind:fields={field.fields}
                                        />
                                    {/each}
                                </div>
                                <ButtonGroup.Root class="mt-2 w-full">
                                    <ButtonGroup.Root class="grow">
                                        <Button aria-label="Add field" onclick={() => addField(group.id)} class="grow">
                                            <Box /> Add Field
                                        </Button>
                                    </ButtonGroup.Root>
                                    <ButtonGroup.Root class="grow">
                                        <Button aria-label="Add group" onclick={addGroup} class="grow">
                                            <Blocks /> Add Group
                                        </Button>
                                    </ButtonGroup.Root>
                                </ButtonGroup.Root>
                            </Accordion.Content>
                        </Accordion.Item>
                    </div>
                {/each}
            </Accordion.Root>
        </section>
    </ScrollArea>
{:else}
    <div>
        <span>Error with Field Group</span>
    </div>
{/if}
