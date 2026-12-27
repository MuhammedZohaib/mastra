import { describe, expect, it } from 'vitest';
import { z } from 'zod/v4';
import { createEventedWorkflow, createWorkflow } from './create';
import { createStep } from './workflow';

const itemSchema = z.object({ item: z.number() });
const outputSchema = z.object({ from: z.string() });

const makeStep = (id: string, name: string) =>
  createStep({
    id,
    inputSchema: itemSchema,
    outputSchema,
    execute: async () => ({ from: name }),
  });

describe('Workflow .parallel() duplicate step id validation (#34610)', () => {
  it('rejects two distinct steps with the same id in .parallel()', () => {
    const left = makeStep('work', 'left');
    const right = makeStep('work', 'right');

    expect(() =>
      createWorkflow({
        id: 'parallel-duplicate-id',
        inputSchema: itemSchema,
        outputSchema: z.any(),
      }).parallel([left, right]),
    ).toThrow(/parallel-duplicate-id.*duplicate step id "work"/);
  });

  it('rejects the same step instance passed twice to .parallel()', () => {
    const shared = makeStep('shared', 'shared');

    expect(() =>
      createWorkflow({
        id: 'parallel-shared-instance',
        inputSchema: itemSchema,
        outputSchema: z.any(),
      }).parallel([shared, shared]),
    ).toThrow(/parallel-shared-instance.*duplicate step id "shared"/);
  });

  it('rejects duplicate step ids in .parallel() for evented workflows', () => {
    const left = makeStep('gate', 'left');
    const right = makeStep('gate', 'right');

    expect(() =>
      createEventedWorkflow({
        id: 'evented-parallel-duplicate',
        inputSchema: itemSchema,
        outputSchema: z.any(),
      }).parallel([left, right]),
    ).toThrow(/evented-parallel-duplicate.*duplicate step id "gate"/);
  });

  it('rejects duplicate parallel step ids at commit() when pushed via __pushStepFlowEntry', () => {
    const left = makeStep('work', 'left');
    const right = makeStep('work', 'right');

    const wf = createWorkflow({
      id: 'pushed-parallel-duplicate',
      inputSchema: itemSchema,
      outputSchema: z.any(),
    });

    wf.__pushStepFlowEntry(
      {
        type: 'parallel',
        steps: [
          { type: 'step', step: left },
          { type: 'step', step: right },
        ],
      },
      {
        type: 'parallel',
        steps: [
          { type: 'step', step: { id: left.id } },
          { type: 'step', step: { id: right.id } },
        ],
      },
    );

    expect(() => wf.commit()).toThrow(/pushed-parallel-duplicate.*duplicate step id "work"/);
  });

  it('allows distinct step ids in .parallel() and preserves both branch results', async () => {
    const left = makeStep('work-left', 'left');
    const right = makeStep('work-right', 'right');

    const wf = createWorkflow({
      id: 'parallel-distinct-ids',
      inputSchema: itemSchema,
      outputSchema: z.object({
        'work-left': outputSchema,
        'work-right': outputSchema,
      }),
    })
      .parallel([left, right])
      .commit();

    const run = await wf.createRun();
    const result = await run.start({ inputData: { item: 1 } });

    expect(result.status).toBe('success');
    if (result.status === 'success') {
      expect(result.result).toEqual({
        'work-left': { from: 'left' },
        'work-right': { from: 'right' },
      });
    }
  });

  it('still allows reusing a step id across sequential entries and separate .parallel() blocks', () => {
    const reused = createStep({
      id: 'reused',
      inputSchema: z.any(),
      outputSchema: z.any(),
      execute: async ({ inputData }) => inputData,
    });
    const other = createStep({
      id: 'other',
      inputSchema: z.any(),
      outputSchema: z.any(),
      execute: async ({ inputData }) => inputData,
    });

    const wf = createWorkflow({
      id: 'sequential-reuse-allowed',
      inputSchema: itemSchema,
      outputSchema: z.any(),
    })
      .then(reused)
      .parallel([reused, other])
      .then(reused)
      .commit();

    expect(wf.committed).toBe(true);
  });
});
