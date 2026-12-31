import type { z } from 'zod';
import type { Db } from '@/db/client';
import type { OpenedLink } from '@/services/assistant-links';
import type { LinkArea } from './areas';
import { readArguments } from './changes';

export type ToolContext = { db: Db; link: OpenedLink };
export type ToolResult = {
  content: { type: 'text'; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: true;
};

/** The same information twice: `text` is for clients that do not read the other. */
export const answer = (
  text: string,
  structuredContent: Record<string, unknown>
): ToolResult => ({
  content: [{ type: 'text', text }],
  structuredContent,
});

/**
 * The desk could have typed a line break, or the clinic have an old record with one. No
 * stored text may begin a line of its own. Spaces stay as they are.
 */
export const onOneLine = (text: string) => text.replace(/(?! )[\s\p{Cc}]+/gu, ' ');

/** The text of an answer: one line for each entry, whatever the entry holds. */
export const inLines = (lines: string[]) => lines.map(onOneLine).join('\n');

/** Ends a tool with this text for the assistant, and undoes an open transaction. */
export class ToolRefusal extends Error {}

export type Tool = {
  /** The area it belongs to; the others are for every link. */
  area?: LinkArea;
  title: string;
  /** By the areas of the link where it does not do the same for every one. */
  description: string | ((areas: LinkArea[]) => string);
  annotations: Record<string, boolean>;
  schemaFor: (areas: LinkArea[]) => z.ZodType;
  run: (context: ToolContext, args: unknown) => Promise<ToolResult>;
};

/** Puts the schema and the work of a tool together, so that `run` has typed arguments. */
export function tool<Schema extends z.ZodType>({
  schema,
  refused = '',
  run,
  ...rest
}: Omit<Tool, 'schemaFor' | 'run'> & {
  schema: Schema;
  schemaFor?: Tool['schemaFor'];
  /** Ends the answer to arguments that cannot be read. */
  refused?: string;
  run: (context: ToolContext, args: z.output<Schema>) => Promise<ToolResult>;
}): Tool {
  return {
    schemaFor: () => schema,
    ...rest,
    async run(context, args) {
      const read = readArguments(schema, args);
      if ('data' in read) return run(context, read.data);
      throw new ToolRefusal([read.problems, refused].filter(Boolean).join('\n'));
    },
  };
}

export const READ_ONLY = { readOnlyHint: true, openWorldHint: false };
