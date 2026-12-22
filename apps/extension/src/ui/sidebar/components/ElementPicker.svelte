<script lang="ts">
    import { onMount, onDestroy } from 'svelte';

    import { Input } from '$lib/components/ui/input';
    import * as Field from '$lib/components/ui/field/index.js';
    import { Button } from '$lib/components/ui/button';
    import { Toggle } from '$lib/components/ui/toggle/index.js';
    import { Pipette, Check, X, Highlighter } from '@lucide/svelte';

    import * as Tooltip from '$lib/components/ui/tooltip/index.js';

    import { setStatus, registerElementPickerListener } from '@/ui/sidebar/stores/ui.svelte';
    import { requireConnectedTab } from '@/ui/sidebar/actions';
    import { sendMessage } from '@/messaging';
    import { isValidSelector } from '@pagesieve/core/util';

    let {
        label = 'Selector',
        header_style = 'font-medium text-sm leading-none',
        container = undefined,
        cssSelector = $bindable(),
        pickingElement = $bindable(false),
    } = $props();

    let pickerId: string;
    let foundElements: number = $state(0);
    let previousSelector: string = '';
    let highlightingElement = $state(false);

    let debouncedSelector = $state('');
    $effect(() => {
        const value = cssSelector;
        const timeout = setTimeout(() => {
            debouncedSelector = value;
        }, 300);
        return () => clearTimeout(timeout);
    });
    let validation = $derived(isValidSelector(debouncedSelector));
    let isInvalid = $derived(debouncedSelector?.trim() && !validation.valid);

    let unregisterListener: (() => void) | null = null;

    onMount(() => {
        pickerId = crypto.randomUUID();
        unregisterListener = registerElementPickerListener(
            pickerId,
            ({ selector, foundElements: count }) => {
                cssSelector = selector;
                foundElements = count;
            },
        );
    });

    onDestroy(() => {
        unregisterListener?.();
    });

    async function handleInspect() {
        const tab = await requireConnectedTab();
        if (!tab) return;

        const response = await sendMessage(
            'inspectorActivate',
            {
                pickerId: pickerId,
                container: container,
            },
            tab.id,
        );
        if (response.isActive) {
            pickingElement = true;
            previousSelector = cssSelector;
            setStatus('inspecting', 'click html element to get CSS selector');
        }
    }

    async function handleHighlight() {
        const tab = await requireConnectedTab();
        if (!tab) {
            if (highlightingElement) {
                pickingElement = false;
                foundElements = 0;
                highlightingElement = false;
            }
            return;
        }

        if (highlightingElement) {
            const response = await sendMessage('inspectorDeactivate', undefined, tab.id);

            if (!response.isActive) {
                pickingElement = false;
                foundElements = 0;
                highlightingElement = false;
                setStatus('idle', 'Ready');
            }
            return;
        } else {
            const response = await sendMessage(
                'inspectorHighlight',
                {
                    selector: cssSelector,
                    pickerId: pickerId,
                    container: container,
                },
                tab.id,
            );
            if (response.isActive) {
                pickingElement = true;
                highlightingElement = true;
                foundElements = response.foundElements;
                setStatus(
                    'inspecting',
                    `highlighting ${response.foundElements} element ${cssSelector} ${container ? 'in' + container : ''}`,
                );
            }
        }
    }

    async function acceptSelection() {
        const tab = await requireConnectedTab();
        if (!tab) return;

        const response = await sendMessage('inspectorAccept', undefined, tab.id);

        if (response.computedSelector) {
            cssSelector = response.computedSelector;
            pickingElement = false;
            foundElements = 0;
            setStatus('idle', 'Ready');
        }
        return;
    }

    async function cancelSelection() {
        const tab = await requireConnectedTab();
        if (!tab) {
            pickingElement = false;
            foundElements = 0;
            cssSelector = previousSelector;
            return;
        }

        const response = await sendMessage('inspectorDeactivate', undefined, tab.id);

        if (!response.isActive) {
            pickingElement = false;
            foundElements = 0;
            cssSelector = previousSelector;
            setStatus('idle', 'Ready');
        }
        return;
    }
</script>

<div class="grid w-full items-center gap-1.5">
    <Field.Field data-invalid={isInvalid || undefined}>
        {#if label}
            <Field.Label for="css-selector" class={header_style}>{label}</Field.Label>
        {/if}
        <div class="flex items-end gap-x-1 flex-start">
            <Input
                id="css-selector"
                class="font-mono"
                bind:value={cssSelector}
                placeholder="e.g. h1.title, //h2"
                aria-invalid={isInvalid}
            />
            {#if pickingElement && !highlightingElement}
                <Tooltip.Root>
                    <Tooltip.Trigger>
                        <Button aria-label="Accept selection" onclick={acceptSelection} variant="outline" size="icon">
                            <Check />
                        </Button>
                    </Tooltip.Trigger>
                    <Tooltip.Content>Accept selection</Tooltip.Content>
                </Tooltip.Root>

                <Tooltip.Root>
                    <Tooltip.Trigger>
                        <Button aria-label="Cancel selection" onclick={cancelSelection} variant="destructive" size="icon">
                            <X />
                        </Button>
                    </Tooltip.Trigger>
                    <Tooltip.Content>Accept selection</Tooltip.Content>
                </Tooltip.Root>
            {:else}
                <Tooltip.Root>
                    <Tooltip.Trigger>
                        <Button
                            aria-label="Inspect page"
                            onclick={handleInspect}
                            variant="outline"
                            size="icon"
                            disabled={highlightingElement}
                        >
                            <Pipette color="#fff" />
                        </Button>
                    </Tooltip.Trigger>
                    <Tooltip.Content>
                        <p>Start Element Picker</p>
                    </Tooltip.Content>
                </Tooltip.Root>
            {/if}

            <Tooltip.Root>
                <Tooltip.Trigger>
                    <Toggle
                        aria-label="Highlight selector"
                        onclick={handleHighlight}
                        variant="outline"
                        disabled={cssSelector == null || cssSelector === ''}
                        class="data-[state=on]:bg-transparent data-[state=on]:*:[svg]:fill-yellow-500 data-[state=on]:*:[svg]:stroke-yellow-500"
                    >
                        <Highlighter color="#fff" />
                    </Toggle>
                </Tooltip.Trigger>
                <Tooltip.Content>
                    {#if highlightingElement}
                        <p>Click to stop highlighting</p>
                    {:else}
                        <p>Highlight selector elements</p>
                    {/if}
                </Tooltip.Content>
            </Tooltip.Root>
        </div>
        <Field.Description>
            {#if foundElements > 0 && pickingElement}
                <span class="text-xs text-[#d3d3d3] italic"
                    >Matches <span class="font-bold">{foundElements}</span> elements</span
                >
            {/if}
            {#if isInvalid}
                <span class="text-xs italic">{validation?.error ?? ''}</span>
            {/if}
        </Field.Description>
    </Field.Field>
</div>
