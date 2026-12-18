import * as z from 'zod';

z.config({ jitless: true });

const StatusLevel = z.enum([
    'idle',

    'inspecting',

    'running',
    'extracting',
    'waiting',
    'waitingFor',
    'navigating',
    'completed',

    'errored',
    'retrying',

    'importing',
    'exporting',
    'saving',
    'loading',
]);

const ExtensionStatus = z.object({
    status: StatusLevel,
    message: z.string(),
    timestamp: z.iso.datetime(),
    progress: z
        .object({
            progressIndex: z.number().positive(),
            progressMax: z.number().positive(),
        })
        .optional(),
});

export type ExtensionStatus = z.infer<typeof ExtensionStatus>;
export type StatusLevel = z.infer<typeof StatusLevel>;
